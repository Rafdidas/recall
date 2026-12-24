// 개발용 빌드(build:check)를 예시 메모로 켜서 화면을 조작하고, 끝나면 개발용 DB를 되돌린다.
// 사용법: node tools/app-check/run.cjs <스크립트.js>
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const EXE = path.resolve(__dirname, '../../src-tauri/target/release/recall.exe');
const DATA = path.join(process.env.APPDATA, 'com.recall.desktop.dev');
const KEEP = path.join(DATA, 'app-check-backup');
const SHOTS = path.join(os.tmpdir(), 'recall-app-check');
const PORT = 9333;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function stop(message) {
  console.error(message);
  process.exit(1);
}

function devAppRunning() {
  const out = execFileSync('powershell', ['-NoProfile', '-Command',
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-Process recall -ErrorAction SilentlyContinue).Path"],
  { encoding: 'utf8' });
  return out.split(/\r?\n/).some((line) => line.trim().toLowerCase() === EXE.toLowerCase());
}

const dbFiles = (dir) => fs.readdirSync(dir).filter((name) => /^recall\.db(-wal|-shm)?$/.test(name));

function keepDatabase() {
  fs.mkdirSync(DATA, { recursive: true });
  if (fs.existsSync(KEEP)) stop(`지난 시험의 백업이 남아 있습니다. 내용을 보고 직접 되돌리세요: ${KEEP}`);
  fs.mkdirSync(KEEP);
  for (const name of dbFiles(DATA)) fs.renameSync(path.join(DATA, name), path.join(KEEP, name));
}

function restoreDatabase() {
  for (const name of dbFiles(DATA)) fs.rmSync(path.join(DATA, name));
  for (const name of dbFiles(KEEP)) fs.renameSync(path.join(KEEP, name), path.join(DATA, name));
  fs.rmdirSync(KEEP);
}

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = pages.find((item) => item.type === 'page' && item.url.includes('tauri.localhost'));
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* 아직 켜지는 중이다. */ }
    await sleep(250);
  }
  throw new Error('앱 화면에 연결하지 못했습니다');
}

async function check(script, PID) {
  const socket = new WebSocket(await connect());
  await new Promise((resolve) => { socket.onopen = resolve; });
  let last = 0;
  const waiting = new Map();
  const logs = [];
  socket.onmessage = (message) => {
    const data = JSON.parse(message.data);
    if (data.id) { waiting.get(data.id)(data); waiting.delete(data.id); }
    else if (data.method === 'Runtime.consoleAPICalled') {
      logs.push(`${data.params.type}: ${data.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 200)}`);
    } else if (data.method === 'Runtime.exceptionThrown') {
      logs.push(`EXC ${(data.params.exceptionDetails.exception?.description ?? '').slice(0, 300)}`);
    } else if (data.method === 'Log.entryAdded') logs.push(`LOG ${data.params.entry.text.slice(0, 250)}`);
  };
  /** 브라우저 디버그 명령(CDP)을 보낸다. */
  const send = (method, params = {}) => new Promise((resolve) => {
    const id = ++last;
    waiting.set(id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  /** 화면 안에서 코드를 실행한다. I('명령', 입력)으로 Rust 명령을 부를 수 있다. */
  const ev = async (code) => {
    const { result } = await send('Runtime.evaluate', {
      expression: `(async()=>{const I=(k,i)=>window.__TAURI_INTERNALS__.invoke(k,i===undefined?{}:{input:i});${code}})()`,
      awaitPromise: true, returnByValue: true,
    });
    return result.exceptionDetails ? `EXC ${result.exceptionDetails.exception?.description}` : result.result.value;
  };
  /** 화면을 찍어 임시 폴더에 저장한다. */
  const shot = async (name) => {
    fs.mkdirSync(SHOTS, { recursive: true });
    const { result } = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(result.data, 'base64'));
  };
  const info = await ev("return (await I('get_app_info')).dataFilePath");
  if (path.dirname(info).toLowerCase() !== DATA.toLowerCase()) throw new Error('개발용 DB가 아닙니다. 중단합니다');
  const read = (name) => fs.readFileSync(name, 'utf8');
  const demo = read(path.join(__dirname, 'demo.js'));
  const helpers = read(path.join(__dirname, 'helpers.js'));
  await eval(`(async()=>{${helpers}\n${demo}\n${read(script)}\n})()`);
  console.log('콘솔', JSON.stringify(logs));
  socket.close();
}

async function main() {
  const script = process.argv[2];
  if (!script || !fs.existsSync(script)) stop('사용법: node tools/app-check/run.cjs <스크립트.js>');
  if (!fs.existsSync(EXE)) stop('먼저 npm run build:check -- --no-bundle 로 빌드하세요');
  // 실제 식별자로 빌드한 파일은 진짜 메모를 연다. 켜기 전에 파일 안의 식별자로 막는다.
  if (!fs.readFileSync(EXE).includes('com.recall.desktop.dev')) stop('개발용 빌드가 아닙니다. build:check로 다시 빌드하세요');
  if (devAppRunning()) stop('개발용 Recall이 켜져 있습니다. 먼저 닫아 주세요');
  keepDatabase();
  let app;
  try {
    app = spawn(EXE, [], { stdio: 'ignore',
      env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` } });
    await check(path.resolve(script), String(app.pid));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    // 이 스크립트가 켠 창만 닫는다. 저장 확인이 떠서 안 닫히면 끝낸다(예시 자료라 잃어도 된다).
    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
      path.join(__dirname, 'window.ps1'), 'close', String(app.pid)]);
    for (let i = 0; i < 40 && app.exitCode === null; i++) await sleep(100);
    if (app.exitCode === null) app.kill();
    await sleep(1000);
    restoreDatabase();
    console.log('개발용 DB를 되돌렸습니다. 화면 사진:', SHOTS);
  }
}

void main();

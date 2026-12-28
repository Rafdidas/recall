// 앱을 여러 번 켜고 끄거나, 창 크기·한글 조합·마우스까지 시험할 때 쓴다. 끝나면 개발용 DB를 되돌린다.
// 사용법: node tools/app-check/session.cjs <시나리오.cjs> [처음에 넣을 recall.db]
// 시나리오: module.exports = async ({ launch, DATA, SHOTS, fs, path, sleep }) => { const app = await launch(); ... await app.close(); };
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const EXE = path.resolve(__dirname, '../../src-tauri/target/release/recall.exe');
const DATA = path.join(process.env.APPDATA, 'com.recall.desktop.dev');
const KEEP = path.join(DATA, 'app-check-backup');
const BACKUPS = path.join(DATA, 'backups');
const SHOTS = path.join(os.tmpdir(), 'recall-app-check');
const PORT = 9333;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function stop(message) {
  console.error(message);
  process.exit(1);
}

function devAppRunning() {
  const out = execFileSync('powershell', ['-NoProfile', '-Command',
    '[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-Process recall -ErrorAction SilentlyContinue).Path'],
  { encoding: 'utf8' });
  return out.split(/\r?\n/).some((line) => line.trim().toLowerCase() === EXE.toLowerCase());
}

const dbFiles = (dir) => fs.readdirSync(dir).filter((name) => /^recall\.db(-wal|-shm)?$/.test(name));

function keepDatabase() {
  fs.mkdirSync(KEEP, { recursive: true });
  for (const name of dbFiles(DATA)) fs.renameSync(path.join(DATA, name), path.join(KEEP, name));
}

function restoreDatabase() {
  for (const name of dbFiles(DATA)) fs.rmSync(path.join(DATA, name));
  for (const name of dbFiles(KEEP)) fs.renameSync(path.join(KEEP, name), path.join(DATA, name));
  fs.rmdirSync(KEEP);
  // 시험 중에 생긴 자동 백업. 시작할 때 이 폴더가 없었던 것을 확인했다.
  if (fs.existsSync(BACKUPS)) {
    for (const name of fs.readdirSync(BACKUPS)) fs.rmSync(path.join(BACKUPS, name));
    fs.rmdirSync(BACKUPS);
  }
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

let current = null;

async function launch() {
  const process_ = spawn(EXE, [], { stdio: 'ignore',
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` } });
  current = process_;
  const socket = new WebSocket(await connect());
  await new Promise((resolve) => { socket.onopen = resolve; });
  let last = 0;
  const waiting = new Map();
  socket.onmessage = (message) => {
    const data = JSON.parse(message.data);
    if (waiting.has(data.id)) { waiting.get(data.id)(data); waiting.delete(data.id); }
  };
  /** 브라우저 디버그 명령(CDP)을 보낸다. */
  const send = (method, params = {}) => new Promise((resolve) => {
    const id = ++last;
    waiting.set(id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
  /** 화면 안에서 코드를 실행한다. I('명령', 입력)으로 Rust 명령을 부를 수 있다. */
  const ev = async (code) => {
    const { result } = await send('Runtime.evaluate', {
      expression: `(async()=>{const I=(k,i)=>window.__TAURI_INTERNALS__.invoke(k,i===undefined?{}:{input:i});${code}})()`,
      awaitPromise: true, returnByValue: true,
    });
    return result.exceptionDetails ? `EXC ${result.exceptionDetails.exception?.description}` : result.result.value;
  };
  const info = await ev("for(let i=0;i<100&&!window.__TAURI_INTERNALS__;i++)await new Promise(r=>setTimeout(r,20));return (await I('get_app_info')).dataFilePath");
  if (path.dirname(String(info)).toLowerCase() !== DATA.toLowerCase()) throw new Error('개발용 DB가 아닙니다. 중단합니다');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const gone = async () => {
    for (let i = 0; i < 80 && process_.exitCode === null && process_.signalCode === null; i++) await sleep(50);
    await sleep(700);
  };
  /** 요소를 마우스로 누른다. find는 화면에서 요소를 돌려주는 식이다. */
  const click = async (find, count = 1) => {
    const at = await ev(`const e=${find};if(!e)return null;e.scrollIntoView({block:'nearest'});await new Promise(r=>setTimeout(r,80));const r=e.getClientRects()[0];return [r.x+Math.min(r.width/2,40),r.y+r.height/2]`);
    if (!Array.isArray(at)) { console.log('찾지 못함:', find.slice(0, 100)); return; }
    const mouse = (type, clickCount) => send('Input.dispatchMouseEvent',
      { type, x: at[0], y: at[1], button: type === 'mouseMoved' ? 'none' : 'left', clickCount });
    await mouse('mouseMoved', 0);
    for (let i = 1; i <= count; i++) { await mouse('mousePressed', i); await mouse('mouseReleased', i); }
  };
  /** 키를 누른다. modifiers: Alt 1, Ctrl 2, Shift 8 */
  const key = async (name, code, modifiers = 0) => {
    const base = { key: name, code: name, windowsVirtualKeyCode: code, modifiers };
    await send('Input.dispatchKeyEvent', name === 'Enter' ? { ...base, type: 'keyDown', text: '\r' } : { ...base, type: 'rawKeyDown' });
    await send('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
  };
  return {
    process: process_, send, ev, click, key,
    type: async (text) => { for (const each of text) await send('Input.dispatchKeyEvent', { type: 'char', text: each, unmodifiedText: each }); },
    /** 한글 조합 중인 글자를 흉내 낸다. 끝낼 때는 commit을 부른다. 실제 입력기와 똑같지는 않다. */
    compose: (text) => send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }),
    commit: (text) => send('Input.insertText', { text }),
    resize: (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1.5, mobile: false }),
    theme: (value) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] }),
    shot: async (name) => {
      fs.mkdirSync(SHOTS, { recursive: true });
      const { result } = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(result.data, 'base64'));
    },
    /** 강제 종료 */
    kill: async () => { process_.kill(); await gone(); },
    /** 창 닫기 버튼처럼 닫는다. */
    close: async () => {
      socket.close();
      execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'window.ps1'), 'close', String(process_.pid)]);
      await gone();
      if (process_.exitCode === null) process_.kill();
    },
  };
}

(async () => {
  const [scenario, seed] = process.argv.slice(2);
  if (!scenario) stop('사용법: node tools/app-check/session.cjs <시나리오.cjs> [처음에 넣을 recall.db]');
  if (!fs.existsSync(EXE) || !fs.readFileSync(EXE).includes('com.recall.desktop.dev')) stop('개발용 빌드가 아닙니다. npm run build:check -- --no-bundle 을 먼저 실행하세요');
  if (devAppRunning()) stop('개발용 Recall이 켜져 있습니다. 닫고 다시 실행하세요');
  if (fs.existsSync(KEEP)) stop(`지난 시험의 백업이 남아 있습니다. 내용을 보고 직접 되돌리세요: ${KEEP}`);
  if (fs.existsSync(BACKUPS)) stop(`자동 백업 폴더가 이미 있습니다. 내용을 보고 다른 곳으로 옮긴 뒤 실행하세요: ${BACKUPS}`);
  keepDatabase();
  try {
    if (seed) fs.copyFileSync(seed, path.join(DATA, 'recall.db'));
    await require(path.resolve(scenario))({ launch, DATA, SHOTS, fs, path, sleep });
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    if (current && current.exitCode === null) current.kill();
    await sleep(1000);
    restoreDatabase();
    console.log('개발용 DB를 되돌렸습니다');
    process.exit();
  }
})();

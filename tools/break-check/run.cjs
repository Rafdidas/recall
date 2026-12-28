// 규칙의 코드를 하나씩 일부러 깨서 테스트가 실패하는지 본다. 하나를 볼 때마다 원래대로 되돌린다.
// 사용법: 저장소 폴더에서 node tools/break-check/run.cjs <목록.cjs>
// 목록: module.exports = { command: 'npx vitest run src/lib', cases: [{ name, file, find, replace }] };
// 도중에 강제로 끝내면 깨진 코드가 남을 수 있다. 끝난 뒤 git diff로 확인한다.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const { command, cases } = require(path.resolve(process.argv[2]));
const run = () => spawnSync(command, { shell: true, encoding: 'utf8' }).status === 0;
if (!run()) {
  console.error('깨기 전부터 테스트가 실패합니다');
  process.exit(1);
}
for (const { name, file, find, replace } of cases) {
  const original = fs.readFileSync(file, 'utf8');
  const lines = (text) => (original.includes('\r\n') ? text.replace(/\r?\n/g, '\r\n') : text);
  if (!original.includes(lines(find))) {
    console.log('못 찾음  ', name);
    continue;
  }
  try {
    fs.writeFileSync(file, original.replace(lines(find), () => lines(replace)));
    console.log(run() ? '안 잡힘  ' : '잡힘    ', name);
  } finally {
    fs.writeFileSync(file, original);
  }
}

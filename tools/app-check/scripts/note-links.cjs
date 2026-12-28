// 메모 링크: 자동 완성(한글 조합 흉내 포함), 저장, 링크로 이동, 뒤로 가기. session.cjs로 실행한다.
module.exports = async ({ launch, sleep }) => {
  const app = await launch();
  await app.ev(`const add=(title,body)=>I('create_note',{title,body,categoryId:null,newSecrets:[]});
    await add('예시 개발 서버','서버 본문');await add('예시|표','x');await add('작업','첫 줄');location.reload()`);
  await sleep(1500);
  await app.resize(960, 700);
  const detail = `document.querySelector('section[aria-label="메모 상세"]')`;
  const row = (title) => `[...document.querySelectorAll('[aria-label="메모 목록"] [data-note-id]')].find(x=>x.innerText.split('\\n')[0]==='${title}')`;
  const state = async (name) => console.log(name, JSON.stringify(await app.ev(`return {
    제목:${detail}.querySelector('h1')?.innerText??null,
    줄:[...document.querySelectorAll('.cm-line')].map(x=>x.innerText.trim()).slice(-2),
    목록:[...document.querySelectorAll('.cm-tooltip-autocomplete li')].map(x=>x.innerText)}`)));

  await app.click(`[...document.querySelectorAll('nav button')].find(x=>x.textContent.startsWith('미분류'))`);
  await sleep(400);
  await app.click(row('작업'));
  await sleep(400);
  await app.click(`${detail}.querySelector('[aria-label="편집"]')`);
  await sleep(400);
  await app.key('End', 35, 2);
  await app.key('Enter', 13);
  await app.type('[[');
  await sleep(300);
  await state('[[ 입력');
  await app.compose('예');
  await sleep(300);
  await state('조합 중');
  await app.shot('note-links');
  await app.commit('예');
  await app.type('시 개발');
  await sleep(300);
  await app.key('Enter', 13);
  await sleep(200);
  await state('고른 뒤');
  await app.key('s', 83, 2);
  await sleep(700);
  await app.click(`document.querySelector('.note-link')`);
  await sleep(500);
  await state('링크로 이동');
  await app.key('ArrowLeft', 37, 1);
  await sleep(500);
  await state('Alt+←');
  await app.close();
};

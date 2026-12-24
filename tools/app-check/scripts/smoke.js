// 기본 확인: 목록 이동, 열기, 삭제와 실행 취소, 검색, 설정
await tree('개발'); await key('ArrowRight', 'ArrowRight', 39); await tree('참고'); await sleep(300);
await note('참고 메모 40'); await s5('메모 열기'); await dn(); await ent(); await s5('↓ Enter');
await dbt('휴지통으로'); await s4('삭제'); await undo(0); await s4('실행 취소');
await ck(); await type('메모'); await sleep(400); await s3('검색'); await esc();
await set(); await s5('설정'); await shot('settings'); await esc();

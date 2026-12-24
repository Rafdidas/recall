// 시험마다 새로 넣는 예시 자료. 모두 지어낸 것이다.
await ev(`
  const C=(name,parentId=null)=>I('create_category',{name,parentId});
  const N=(title,body,categoryId=null)=>I('create_note',{title,body,categoryId});
  const dev=await C('개발');const cmd=await C('명령어',dev.id);const ref=await C('참고 자료',dev.id);await C('일상');
  const first=await N('예시 구동 명령어','로컬에서 띄우는 명령어 모음.\\n\\n\`\`\`bash\\ncd /app/web && ./start.sh\\n\`\`\`',cmd.id);
  await I('set_favorite',{id:first.id,favorite:true});
  for(let i=1;i<=40;i++)await N('참고 메모 '+i,'본문 '+i,ref.id);
  await N('미분류 메모','<img src=x onerror=alert(1)> **굵게**');
  const gone=await N('지울 메모','휴지통 본문');await I('trash_note',{id:gone.id});
  location.reload();
`);
await sleep(1800);

const $=s=>document.querySelector(s);
const projects=[
 {id:'mobile',title:'온디바이스 AI',summary:'Galaxy S24에서 Gemini Nano 연동 비교',tags:['React Native','Android'],detail:'라이브러리 호출과 커스텀 네이티브 모듈 호출을 같은 기기에서 비교하는 프로젝트입니다.',repo:'reactnative-using-ondeviceAI'},
 {id:'pet',title:'AI 펫닥터',summary:'앱 개발과 출시 과정의 기술 기록',tags:['React Native','iOS'],detail:'반려동물 헬스케어 앱을 기획하고 양대 스토어에 출시하며 내린 기술 결정을 기록합니다.',repo:'AI_PetDoctor'},
 {id:'host',title:'개인 홈서버',summary:'Windows 데스크탑의 Docker 운영 기록',tags:['Docker','WSL2'],detail:'로컬 HTTP 응답을 확인했습니다. 다음 실험은 PC가 켜진 상태에서 앱 종료와 응답 정지를 각각 유발하고 복구 시간을 측정하는 것입니다.'}
];
const notes=[
 {id:'http',date:'2026.11.06',title:'Docker에서 HTTP 응답 확인',project:'host',body:'Windows의 Docker 엔진에서 격리한 Compose 프로젝트를 실행했습니다. 루프백 주소에 요청해 HTTP 200과 예상 본문을 확인한 뒤 시험 컨테이너를 정리했습니다.',next:'앱 프로세스가 종료된 경우와 응답이 멈춘 경우를 나눠 시험합니다.'},
 {id:'handoff',date:'2026.11.05',title:'맥북과 데스크탑에서 작업 이어가기',project:'host',body:'두 컴퓨터가 같은 GitHub 저장소를 사용하도록 작업 절차를 정리했습니다. 작업한 브랜치와 검증 결과를 인계 문서에 남깁니다.',next:'다른 기기에서 같은 브랜치의 커밋을 받아 작업을 이어갑니다.'}
];
const sample=[['14:32:08','web','INFO','상태 검사 응답 회복'],['14:31:58','worker','WARN','작업 재시도 예약'],['14:31:51','web','ERROR','상태 검사 시간 초과']];
const tabs={overview:'운영 개요',logs:'서버 로그',changes:'배포·장애',edit:'초안 편집'};
let role='guest',service='전체',level='전체',draft='앱 종료와 HTTP 응답 정지를 구분해 복구 시간을 측정한다.',preview=false;
const h=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const a=(url,label)=>'<a href="#'+url+'">'+label+'</a>';
const art=id=>'<svg viewBox="'+({hero:'0 0 350 180',mobile:'0 0 270 100',pet:'0 0 270 100',host:'0 0 270 100'})[id]+'" aria-hidden="true"><use href="#art-'+id+'"></use></svg>';
const projectList=()=>'<div class="cards">'+projects.map(p=>'<a class="card" href="#project/'+p.id+'"><div class="cover">'+art(p.id)+'</div><h3>'+p.title+'</h3><p>'+p.summary+'</p><div class="tags">'+p.tags.map(t=>'<span class="tag">'+t+'</span>').join('')+'</div></a>').join('')+'</div>';
const noteList=(items=notes)=>items.length?'<div class="list">'+items.map(n=>'<a class="row" href="#note/'+n.id+'"><time>'+n.date+'</time><b>'+n.title+'</b><span>개인 홈서버</span></a>').join('')+'</div>':'<p class="meta">연결된 공개 기록이 없습니다.</p>';
const title=(t,m)=>'<div class="line"><h2>'+t+'</h2><small>'+m+'</small></div>';
function home(){return '<section class="hero"><div><h1>강주현 <small>Juhyun Kang</small></h1><p>React Native Developer</p><div class="tools"><a class="primary" href="#projects">프로젝트 보기</a><a href="https://github.com/juhyunk0820">GitHub ↗</a></div></div>'+art('hero')+'</section>'+title('프로젝트','Selected works / 03')+projectList()+title('작업 기록','Recent notes')+noteList()}
function detail(p){return '<div class="crumb">'+a('projects','프로젝트')+' / '+p.title+'</div><h1>'+p.title+'</h1><div class="split"><section class="bodycopy"><h2>프로젝트 개요</h2><p>'+p.detail+'</p>'+title('관련 기록','공개')+noteList(notes.filter(n=>n.project===p.id))+'</section><aside class="box"><div class="cover">'+art(p.id)+'</div><p>'+p.tags.join(' · ')+'</p>'+(p.repo?'<a href="https://github.com/juhyunk0820/'+p.repo+'">GitHub 저장소 ↗</a>':'')+'</aside></div>'}
function article(n){return '<article class="narrow"><div class="crumb">'+a('notes','작업 기록')+' / '+n.date+'</div><h1>'+n.title+'</h1><div class="bodycopy"><h2>작업 내용</h2><p>'+n.body+'</p><h2>다음 작업</h2><p>'+n.next+'</p><p>'+a('project/host','관련 프로젝트 · 개인 홈서버 →')+'</p></div></article>'}
function filters(text,id,opts,value){return '<label>'+text+' <select id="'+id+'">'+opts.map(o=>'<option '+(value===o?'selected':'')+'>'+o+'</option>').join('')+'</select></label>'}
function logs(){const rows=sample.filter(r=>(service==='전체'||r[1]===service)&&(level==='전체'||r[2]===level));return '<div class="line"><h2>홈서버 이벤트</h2><small>마지막 수신 14:32:08 · 예시</small></div><div class="tools">'+filters('서비스','service',['전체','web','worker','미연결 API'],service)+filters('등급','level',['전체','INFO','WARN','ERROR'],level)+'</div><div class="table"><table><thead><tr><th>시각</th><th>서비스</th><th>등급</th><th>이벤트</th></tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((v,i)=>'<td class="'+(i===2&&v==='WARN'?'warn':i===2&&v==='ERROR'?'err':'')+'">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+(!rows.length?'<p class="box">'+(service==='미연결 API'?'수집기 미연결 · 서비스 상태를 판단할 수 없습니다.':'선택한 조건의 이벤트가 없습니다.')+'</p>':'')}
function admin(key){let section='';
if(key==='overview')section='<div class="cards">'+[['관찰된 서비스','2개'],['확인할 경고','1건'],['편집 중인 초안','1편']].map(([x,y])=>'<div class="metric">'+x+'<strong>'+y+'</strong></div>').join('')+'</div>'+title('확인할 항목','개인 홈서버')+'<div class="list"><a class="row" href="#admin/logs"><span class="warn">경고</span><b>작업 큐 재시도 예약</b><span>로그 확인 →</span></a><a class="row" href="#admin/changes"><span>복구 확인</span><b>웹 응답 지연</b><span>이력 확인 →</span></a></div>';
if(key==='logs')section=logs();
if(key==='changes')section='<div class="split"><section class="box"><p class="meta">배포 #18 · 예시</p><h2>웹 이미지 교체</h2><p>14:30 배포 → 내부 HTTP 확인</p></section><section class="box"><p class="meta">관련 장애 · 예시</p><h2>응답 지연</h2><p>14:31 감지 → 14:32 HTTP 회복</p>'+a('admin/logs','관련 로그 보기 →')+'</section></div>';
if(key==='edit')section='<div class="split"><section class="box"><span class="tag">비공개 초안</span><h2>서비스 자동 복구 시험</h2>'+(preview?'<p class="prose">'+h(draft)+'</p>':'<label>본문<textarea id="draft">'+h(draft)+'</textarea></label>')+'<button id="preview">'+(preview?'편집으로 돌아가기':'미리보기')+'</button></section><aside class="box"><h3>발행 전 확인</h3><p>민감한 로그와 접속 정보가 들어 있는지 확인합니다.</p><p class="meta">이 시안의 편집 내용은 메모리에만 보관합니다.</p></aside></div>';
return '<p class="crumb">오너 관리 / 개인 홈서버 · 예시 데이터</p><h1>'+tabs[key]+'</h1><nav class="admin" aria-label="오너 메뉴">'+Object.entries(tabs).map(([k,t])=>'<a href="#admin/'+k+'" '+(k===key?'aria-current="page"':'')+'>'+t+'</a>').join('')+'</nav>'+section}
function render(){const [page,id]=location.hash.slice(1).split('/');let out;
$('#nav').innerHTML=a('projects','프로젝트')+a('notes','작업 기록')+(role==='owner'?a('admin/overview','운영 관리'):'')+'<button id="account">'+(role==='guest'?'로그인':'로그아웃')+'</button>';$('#role').value=role;
if(page==='admin')out=role==='owner'?admin(Object.hasOwn(tabs,id)?id:'overview'):'<div class="narrow"><h1>오너 전용 화면</h1><p>공개 프로젝트와 기록은 홈에서 볼 수 있습니다.</p>'+a('home','홈으로')+'</div>';
else if(page==='project'&&projects.some(p=>p.id===id))out=detail(projects.find(p=>p.id===id));
else if(page==='note'&&notes.some(n=>n.id===id))out=article(notes.find(n=>n.id===id));
else if(page==='projects')out=title('프로젝트','공개 프로젝트 3개')+projectList();
else if(page==='notes')out=title('작업 기록','공개 기록 2편')+noteList();
else out=home();
$('#main').innerHTML=out;$('#account').onclick=()=>role==='guest'?$('#login').showModal():setRole('guest');
for(const id of ['service','level'])if($('#'+id))$('#'+id).onchange=e=>{if(id==='service')service=e.target.value;else level=e.target.value;render();$('#'+id).focus()};
if($('#draft'))$('#draft').oninput=e=>draft=e.target.value;if($('#preview'))$('#preview').onclick=()=>{preview=!preview;render();$('#preview').focus()};
document.title=($('#main h1')||$('#main h2'))?.textContent+' · 실버 스튜디오 A'}
function setRole(r){role=r;preview=false;if($('#login').open)$('#login').close();location.hash=r==='owner'?'admin/overview':'home';render()}
$('#role').onchange=e=>setRole(e.target.value);document.querySelectorAll('[data-role]').forEach(b=>b.onclick=()=>setRole(b.dataset.role));$('#close').onclick=()=>$('#login').close();
function theme(value){document.documentElement.dataset.theme=value;$('#theme').textContent=value==='light'?'다크로 보기':'라이트로 보기'}
let initial='light';try{initial=localStorage.getItem('silver-a-theme')||initial}catch{}theme(initial==='dark'?'dark':'light');
$('#theme').onclick=()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';theme(next);try{localStorage.setItem('silver-a-theme',next)}catch{}};
addEventListener('hashchange',()=>{render();window.scrollTo(0,0)});render();

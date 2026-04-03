// ══════════════════════════════════════
//   TASKLY — app.js v2
// ══════════════════════════════════════

let currentUser   = null;
let currentFilter = 'all';
let avatarDataUrl = null;
let pomSeconds    = 25 * 60;
let pomRunning    = false;
let pomTimer      = null;
let pomMode       = 'focus';
let calMonth      = new Date().getMonth();
let calYear       = new Date().getFullYear();
const TODAY       = new Date().toISOString().split('T')[0];

const POM_MODES = {
  focus: { s: 25*60, label: 'Tempo de foco',  color: 'var(--indigo2)' },
  short: { s:  5*60, label: 'Pausa curta',     color: 'var(--green)'   },
  long:  { s: 15*60, label: 'Pausa longa',     color: 'var(--amber)'   },
};

const TASK_SUGGESTIONS = [
  { title:'Estudar para prova',       desc:'Revisar matéria e fazer exercícios', cat:'escola', pri:'alta',  time:'08:00', emoji:'📚' },
  { title:'Reunião de trabalho',       desc:'Alinhamento com a equipe',           cat:'work',   pri:'alta',  time:'09:00', emoji:'💼' },
  { title:'Aula online',               desc:'Assistir videoaulas do curso',       cat:'curso',  pri:'media', time:'19:00', emoji:'💻' },
  { title:'Treino na academia',        desc:'Musculação ou cardio',               cat:'gym',    pri:'baixa', time:'07:00', emoji:'🏋️' },
  { title:'Entregar projeto freela',   desc:'Finalizar e enviar ao cliente',      cat:'freela', pri:'alta',  time:'18:00', emoji:'🔧' },
  { title:'Leitura de 30 minutos',     desc:'Livro ou artigo do seu interesse',   cat:'escola', pri:'baixa', time:'21:00', emoji:'📖' },
  { title:'Responder e-mails',         desc:'Limpar caixa de entrada',            cat:'work',   pri:'media', time:'10:00', emoji:'📧' },
  { title:'Exercícios em casa',        desc:'Alongamento e exercício leve',       cat:'gym',    pri:'baixa', time:'06:30', emoji:'🧘' },
];

const DB = {
  get: (k,d=null)=>{ try{const v=localStorage.getItem(k);return v!==null?JSON.parse(v):d;}catch{return d;} },
  set: (k,v)     =>{ try{localStorage.setItem(k,JSON.stringify(v));}catch{} },
  del: (k)       =>{ try{localStorage.removeItem(k);}catch{} },
};

document.addEventListener('DOMContentLoaded',()=>{
  const s=DB.get('tly_session');
  if(s&&DB.get('tly_accounts',{})[s]) enterApp(s);
  const md=document.getElementById('mt-date');
  if(md) md.value=TODAY;
  setInterval(checkUpcomingTasks,60000);
});

function authTab(tab){
  document.getElementById('tab-login').classList.toggle('active',tab==='login');
  document.getElementById('tab-reg').classList.toggle('active',tab==='register');
  document.getElementById('form-login').style.display=tab==='login'?'block':'none';
  document.getElementById('form-register').style.display=tab==='register'?'block':'none';
  ['li-err','rg-err','rg-ok'].forEach(id=>{const el=document.getElementById(id);if(el){el.style.display='none';el.textContent='';}});
}
function showMsg(id,text,type='error'){const el=document.getElementById(id);if(!el)return;el.textContent=text;el.className='msg '+type;el.style.display='block';}
function hideMsg(id){const el=document.getElementById(id);if(el)el.style.display='none';}

function doLogin(){
  const email=document.getElementById('li-email').value.trim().toLowerCase();
  const pass=document.getElementById('li-pass').value;
  hideMsg('li-err');
  if(!email)return showMsg('li-err','Informe seu email.');
  if(!pass)return showMsg('li-err','Informe sua senha.');
  const ac=DB.get('tly_accounts',{});
  if(!ac[email])return showMsg('li-err','Conta não encontrada. Crie uma conta.');
  if(ac[email].pass!==pass)return showMsg('li-err','Senha incorreta.');
  enterApp(email);
}

function loginGoogle(){
  const email='usuario.google@gmail.com';
  const ac=DB.get('tly_accounts',{});
  if(!ac[email]){ac[email]={name:'Usuário Google',pass:'__google__',avatar:null,plan:'free',planExpiry:null};DB.set('tly_accounts',ac);}
  const t=DB.get('tly_tasks',{});if(!t[email]){t[email]=[];DB.set('tly_tasks',t);}
  enterApp(email);
}

function doRegister(){
  const name=document.getElementById('rg-name').value.trim();
  const email=document.getElementById('rg-email').value.trim().toLowerCase();
  const pass=document.getElementById('rg-pass').value;
  const pass2=document.getElementById('rg-pass2').value;
  hideMsg('rg-err');hideMsg('rg-ok');
  if(!name)return showMsg('rg-err','Informe seu nome completo.');
  if(!email||!email.includes('@'))return showMsg('rg-err','Email inválido.');
  const ac=DB.get('tly_accounts',{});
  if(ac[email])return showMsg('rg-err','Este email já está cadastrado. Faça login.');
  if(pass.length<6)return showMsg('rg-err','Senha precisa ter mínimo 6 caracteres.');
  if(pass!==pass2)return showMsg('rg-err','As senhas não coincidem.');
  ac[email]={name,pass,avatar:avatarDataUrl,plan:'free',planExpiry:null};
  DB.set('tly_accounts',ac);
  const t=DB.get('tly_tasks',{});t[email]=[];DB.set('tly_tasks',t);
  showMsg('rg-ok','✓ Conta criada! Entrando...','success');
  document.getElementById('rg-btn').disabled=true;
  setTimeout(()=>enterApp(email),800);
}

function loadAvatar(e){
  const f=e.target.files[0];if(!f)return;
  const r=new FileReader();
  r.onload=ev=>{avatarDataUrl=ev.target.result;document.getElementById('av-wrap').innerHTML=`<img src="${avatarDataUrl}">`; };
  r.readAsDataURL(f);
}

function enterApp(email){
  currentUser=email;DB.set('tly_session',email);
  const ac=DB.get('tly_accounts',{})[email]||{};
  const name=ac.name||email;
  const sbAv=document.getElementById('sb-av');
  if(ac.avatar){sbAv.innerHTML=`<img src="${ac.avatar}">`;}
  else{sbAv.textContent=name.split(' ').slice(0,2).map(w=>w[0].toUpperCase()).join('');}
  document.getElementById('sb-name').textContent=name.split(' ')[0];
  updatePlanUI(ac.plan||'free');
  document.getElementById('auth-screen').style.display='none';
  document.getElementById('app-screen').style.display='block';
  const md=document.getElementById('mt-date');if(md)md.value=TODAY;
  initDashboard();renderTaskCards();renderCalendar();renderPomodoroTasks();updatePomDisplay();
  if(getTasks().length===0)setTimeout(showTaskSuggestions,700);
  checkUpcomingTasks();
  if('Notification'in window&&Notification.permission==='default')
    setTimeout(()=>Notification.requestPermission(),3000);
}

function isPro(){
  const ac=DB.get('tly_accounts',{})[currentUser]||{};
  if(ac.plan==='pro'){if(!ac.planExpiry)return true;return new Date(ac.planExpiry)>new Date();}
  return false;
}

function updatePlanUI(plan){
  const badge=document.getElementById('plan-badge');
  const paid=plan==='pro';
  if(badge){badge.textContent=paid?'✨ Pro':'Grátis';badge.className='plan-badge '+(paid?'pro':'free');}
  ['pomodoro','ai','reports','gamification'].forEach(page=>{
    const btn=document.querySelector(`[data-page="${page}"]`);
    if(!btn)return;
    btn.classList.toggle('locked',!paid);
    const lk=btn.querySelector('.lock-icon');
    if(!lk&&!paid)btn.insertAdjacentHTML('beforeend','<span class="lock-icon">🔒</span>');
    else if(lk&&paid)lk.remove();
  });
}

function doLogout(){
  currentUser=null;DB.del('tly_session');
  clearInterval(pomTimer);pomRunning=false;
  document.getElementById('app-screen').style.display='none';
  document.getElementById('auth-screen').style.display='flex';
  authTab('login');
  ['li-email','li-pass','rg-name','rg-email','rg-pass','rg-pass2'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
  const b=document.getElementById('rg-btn');if(b)b.disabled=false;
  avatarDataUrl=null;
  const w=document.getElementById('av-wrap');if(w)w.innerHTML=`<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--tx3)" stroke-width="1.5"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>`;
}

function goPage(id,el){
  const locked=['pomodoro','ai','reports','gamification'];
  if(locked.includes(id)&&!isPro()){openUpgradeModal(id);return;}
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.getElementById('pg-'+id).classList.add('active');
  document.querySelectorAll('.nav-item').forEach(b=>b.classList.remove('active'));
  if(el)el.classList.add('active');
  const T={dashboard:'Dashboard',tasks:'Tarefas',calendar:'Calendário',pomodoro:'Pomodoro',ai:'IA Organizadora',reports:'Relatórios',gamification:'Conquistas'};
  document.getElementById('pg-title').textContent=T[id]||id;
  if(id==='tasks')renderTaskCards();
  if(id==='dashboard')initDashboard();
  if(id==='pomodoro')renderPomodoroTasks();
  document.getElementById('notif-panel').classList.remove('open');
}

function getTasks(){if(!currentUser)return[];return DB.get('tly_tasks',{})[currentUser]||[];}
function setTasks(arr){if(!currentUser)return;const a=DB.get('tly_tasks',{});a[currentUser]=arr;DB.set('tly_tasks',a);}

// SUGGESTIONS
function showTaskSuggestions(){
  const m=document.getElementById('suggestions-modal');if(m)m.classList.add('open');
}
function closeSuggestionsModal(){
  const m=document.getElementById('suggestions-modal');if(m)m.classList.remove('open');
}
function toggleSuggestion(idx){
  document.querySelector(`.suggestion-item[data-idx="${idx}"]`)?.classList.toggle('selected');
}
function addSelectedSuggestions(){
  const sel=document.querySelectorAll('.suggestion-item.selected');
  if(sel.length===0){closeSuggestionsModal();return;}
  const tasks=getTasks();
  sel.forEach(el=>{
    const s=TASK_SUGGESTIONS[parseInt(el.dataset.idx)];
    tasks.push({id:Date.now()+Math.random(),title:s.title,desc:s.desc,cat:s.cat,pri:s.pri,date:TODAY,time:s.time,done:false});
  });
  setTasks(tasks);closeSuggestionsModal();initDashboard();renderTaskCards();renderPomodoroTasks();
  showToast(`${sel.length} tarefa(s) adicionada(s)! 🎉`);
}

// DASHBOARD
function initDashboard(){
  const tasks=getTasks();const tod=tasks.filter(t=>t.date===TODAY);
  const done=tod.filter(t=>t.done).length;const open=tasks.filter(t=>!t.done).length;
  const h=new Date().getHours();const ac=DB.get('tly_accounts',{})[currentUser]||{};
  const fn=(ac.name||currentUser).split(' ')[0];
  const g=h<12?'Bom dia':h<18?'Boa tarde':'Boa noite';
  document.getElementById('greet-title').textContent=`${g}, ${fn}! 👋`;
  document.getElementById('greet-sub').textContent=tod.length===0?'Você não tem tarefas para hoje. Que tal adicionar?':`Você tem ${tod.filter(t=>!t.done).length} tarefa(s) pendente(s) hoje.`;
  document.getElementById('k-done').textContent=done;
  document.getElementById('k-done-sub').textContent=`de ${tod.length} tarefas`;
  document.getElementById('k-open').textContent=open;
  const el=document.getElementById('dash-task-list');
  if(tasks.length===0){
    el.innerHTML=`<div class="empty-state"><div class="icon">📋</div><p>Você ainda não tem tarefas.<br>Clique em "Nova tarefa" ou veja sugestões!</p><button class="btn-suggest" onclick="showTaskSuggestions()">✨ Ver sugestões para iniciantes</button></div>`;
    return;
  }
  if(tod.length===0){el.innerHTML=`<div class="empty-state"><div class="icon">☀️</div><p>Nenhuma tarefa para hoje.</p><button class="btn-suggest" onclick="openTaskModal()">+ Adicionar tarefa</button></div>`;return;}
  el.innerHTML=tod.map(t=>`
    <div class="task-inline">
      <div class="check ${t.done?'done':''}" onclick="dashToggle(${t.id})"></div>
      <div class="task-inline-body">
        <div class="task-inline-name ${t.done?'done':''}">${esc(t.title)}</div>
        <div class="task-inline-meta"><span class="tag ${t.cat}">${t.cat}</span>${t.time?`<span class="time-txt">⏰ ${t.time}</span>`:''}<span class="pri-${t.pri}">${{alta:'Alta',media:'Média',baixa:'Baixa'}[t.pri]}</span></div>
      </div>
    </div>`).join('');
}
function dashToggle(id){const t=getTasks();const x=t.find(i=>i.id==id);if(x){x.done=!x.done;setTasks(t);initDashboard();}}

// TASK CARDS
function renderTaskCards(){
  let tasks=getTasks();
  if(currentFilter==='today')tasks=tasks.filter(t=>t.date===TODAY);
  else if(currentFilter==='alta')tasks=tasks.filter(t=>t.pri==='alta');
  else if(currentFilter!=='all')tasks=tasks.filter(t=>t.cat===currentFilter);
  const el=document.getElementById('task-cards');
  if(tasks.length===0){el.innerHTML=`<div class="empty-state"><div class="icon">✅</div><p>Nenhuma tarefa aqui.</p><button class="btn-suggest" onclick="showTaskSuggestions()">✨ Ver sugestões</button></div>`;return;}
  const PL={alta:'Alta',media:'Média',baixa:'Baixa'};
  el.innerHTML=`<div class="task-cards-list">${tasks.map(t=>`
    <div class="task-card">
      <div class="task-check-big ${t.done?'done':''}" onclick="toggleCard(${t.id})"></div>
      <div class="task-card-body">
        <div class="task-card-title ${t.done?'done':''}">${esc(t.title)}</div>
        ${t.desc?`<div class="task-card-desc">${esc(t.desc)}</div>`:''}
        <div class="task-card-foot"><span class="tag ${t.cat}">${t.cat}</span><span class="pri-${t.pri}">${PL[t.pri]}</span>${t.time?`<span class="time-txt">⏰ ${t.time}</span>`:''}${t.date?`<span class="time-txt">📅 ${t.date}</span>`:''}</div>
      </div>
      <button class="task-delete" onclick="deleteTask(${t.id})"><svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><polyline points="2,4 12,4"/><path d="M5,4L5,2L9,2L9,4"/><rect x="3" y="4" width="8" height="8" rx="1"/><line x1="5" y1="7" x2="5" y2="10"/><line x1="9" y1="7" x2="9" y2="10"/></svg></button>
    </div>`).join('')}</div>`;
}
function toggleCard(id){const t=getTasks();const x=t.find(i=>i.id==id);if(x){x.done=!x.done;setTasks(t);renderTaskCards();initDashboard();}}
function deleteTask(id){setTasks(getTasks().filter(t=>t.id!=id));renderTaskCards();initDashboard();renderPomodoroTasks();}
function setFilter(f,el){currentFilter=f;document.querySelectorAll('.filter-btn').forEach(b=>b.classList.remove('active'));el.classList.add('active');renderTaskCards();}

// TASK MODAL
function openTaskModal(){document.getElementById('task-modal').classList.add('open');hideMsg('mt-err');}
function closeTaskModal(){document.getElementById('task-modal').classList.remove('open');}
function saveNewTask(){
  const title=document.getElementById('mt-title').value.trim();
  if(!title)return showMsg('mt-err','Informe o título da tarefa.');
  const tasks=getTasks();
  tasks.push({id:Date.now(),title,desc:document.getElementById('mt-desc').value.trim(),cat:document.getElementById('mt-cat').value,pri:document.getElementById('mt-pri').value,date:document.getElementById('mt-date').value||TODAY,time:document.getElementById('mt-time').value,done:false});
  setTasks(tasks);closeTaskModal();
  ['mt-title','mt-desc','mt-time'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
  document.getElementById('mt-date').value=TODAY;
  renderTaskCards();initDashboard();renderPomodoroTasks();showToast('Tarefa adicionada! ✅');
}

// CALENDAR
const MONTHS=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const DAYS=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
function renderCalendar(){
  document.getElementById('cal-label').textContent=MONTHS[calMonth]+' '+calYear;
  let html=DAYS.map(d=>`<div class="cal-day-header">${d}</div>`).join('');
  const first=new Date(calYear,calMonth,1).getDay();
  const last=new Date(calYear,calMonth+1,0).getDate();
  for(let i=0;i<first;i++)html+=`<div class="cal-day other-month"></div>`;
  for(let d=1;d<=last;d++){
    const iso=`${calYear}-${String(calMonth+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const it=iso===TODAY,has=getTasks().some(t=>t.date===iso);
    html+=`<div class="cal-day${it?' today':''}" onclick="calPickDay(${d})"><span class="day-num">${d}</span>${has?'<div class="cal-event-dot"></div>':''}</div>`;
  }
  document.getElementById('cal-grid').innerHTML=html;
}
function calShift(dir){calMonth+=dir;if(calMonth>11){calMonth=0;calYear++;}if(calMonth<0){calMonth=11;calYear--;}renderCalendar();}
function calPickDay(d){document.getElementById('cal-day-title').textContent=`${d} de ${MONTHS[calMonth]}`;}

// POMODORO
function renderPomodoroTasks(){
  const tasks=getTasks().filter(t=>!t.done).slice(0,6);
  const el=document.getElementById('pom-task-list');if(!el)return;
  if(tasks.length===0){el.innerHTML='<div class="empty-state" style="padding:16px 0"><p>Crie tarefas para selecionar</p></div>';return;}
  el.innerHTML=tasks.map(t=>`<div class="task-inline" style="cursor:pointer" onclick="selectPomTask('${esc(t.title)}')" ><div style="width:6px;height:6px;border-radius:50%;background:${t.pri==='alta'?'var(--red)':t.pri==='media'?'var(--amber)':'var(--green)'};flex-shrink:0;margin-top:7px"></div><div class="task-inline-body"><div class="task-inline-name" style="font-size:12px">${esc(t.title)}</div></div></div>`).join('');
}
function selectPomTask(t){document.getElementById('pom-task-label').textContent='Tarefa: '+t;}
function setPomMode(mode,el){pomMode=mode;pomRunning=false;clearInterval(pomTimer);pomSeconds=POM_MODES[mode].s;document.getElementById('pom-play').textContent='▶';document.querySelectorAll('.pom-mode').forEach(b=>b.classList.remove('active'));el.classList.add('active');updatePomDisplay();}
function updatePomDisplay(){
  const m=Math.floor(pomSeconds/60).toString().padStart(2,'0'),s=(pomSeconds%60).toString().padStart(2,'0');
  document.getElementById('pom-display').textContent=m+':'+s;
  document.getElementById('pom-mode-label').textContent=POM_MODES[pomMode].label;
  const arc=document.getElementById('pom-arc');
  if(arc){arc.style.strokeDashoffset=503*(1-pomSeconds/POM_MODES[pomMode].s);arc.style.stroke=POM_MODES[pomMode].color;}
}
function togglePom(){
  if(pomRunning){clearInterval(pomTimer);pomRunning=false;document.getElementById('pom-play').textContent='▶';}
  else{pomRunning=true;document.getElementById('pom-play').textContent='⏸';
    pomTimer=setInterval(()=>{
      if(pomSeconds>0){pomSeconds--;updatePomDisplay();}
      else{clearInterval(pomTimer);pomRunning=false;document.getElementById('pom-play').textContent='▶';
        const t=document.getElementById('pom-today'),T=document.getElementById('pom-total');
        if(t)t.textContent=parseInt(t.textContent)+1;if(T)T.textContent=parseInt(T.textContent)+1;
        pomSeconds=POM_MODES[pomMode].s;updatePomDisplay();showToast('🍅 Pomodoro concluído! Hora de pausa.');}
    },1000);}
}
function resetPom(){clearInterval(pomTimer);pomRunning=false;pomSeconds=POM_MODES[pomMode].s;document.getElementById('pom-play').textContent='▶';updatePomDisplay();}
function skipPom(){clearInterval(pomTimer);pomRunning=false;pomSeconds=0;document.getElementById('pom-play').textContent='▶';updatePomDisplay();}

// AI
async function aiSend(inputId,outputId,loadingId){const q=document.getElementById(inputId).value.trim();if(!q)return;document.getElementById(inputId).value='';await callAI(q,outputId,loadingId);}
async function aiChip(q){await callAI(q,'ai-resp-d','ai-loading-d');}
async function aiChipFull(q){await callAI(q,'ai-resp-f','ai-loading-f');}
async function callAI(q,outputId,loadingId){
  const out=document.getElementById(outputId),ld=document.getElementById(loadingId);
  if(out){out.style.display='none';out.textContent='';}if(ld)ld.style.display='flex';
  try{const res=await fetch('/api/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:q})});const data=await res.json();if(out){out.textContent=data.text||'Não consegui processar.';out.style.display='block';}}
  catch{if(out){out.textContent='⚠️ Erro ao conectar com a IA.';out.style.display='block';}}
  if(ld)ld.style.display='none';
}

// NOTIFICATIONS
function checkUpcomingTasks(){
  if(!currentUser)return;
  const now=new Date();
  getTasks().filter(t=>!t.done&&t.date===TODAY&&t.time).forEach(t=>{
    const[h,m]=t.time.split(':').map(Number);const tt=new Date();tt.setHours(h,m,0,0);
    const diff=(tt-now)/60000;
    if(diff>29&&diff<31)pushNotification(`⏰ Em 30 min: ${t.title}`,`${t.cat} — ${t.time}`);
  });
}
function pushNotification(title,body){
  const list=document.getElementById('notif-list');
  if(list){const item=document.createElement('div');item.className='np-item unread';item.innerHTML=`<div class="np-title">${title}</div><div class="np-time">Agora</div>`;list.prepend(item);}
  if('Notification'in window&&Notification.permission==='granted')new Notification('Taskly — '+title,{body});
  showToast(title);
}
function toggleNotif(){document.getElementById('notif-panel').classList.toggle('open');}

// UPGRADE MODAL
function openUpgradeModal(){document.getElementById('upgrade-modal').classList.add('open');}
function closeUpgradeModal(){document.getElementById('upgrade-modal').classList.remove('open');}
function selectPlan(plan){closeUpgradeModal();openCheckoutModal(plan);}

// CHECKOUT
let checkoutPlan='monthly',checkoutMethod='credit',checkoutStep=1;
function openCheckoutModal(plan){checkoutPlan=plan;checkoutStep=1;checkoutMethod='credit';document.getElementById('checkout-modal').classList.add('open');updateCheckoutUI();}
function closeCheckoutModal(){document.getElementById('checkout-modal').classList.remove('open');checkoutStep=1;}
function updateCheckoutUI(){
  const price=checkoutPlan==='monthly'?'R$ 17,90/mês':'R$ 179,90/ano';
  const ps=checkoutPlan==='monthly'?'R$ 17,90':'R$ 179,90';
  document.getElementById('co-plan-label').textContent=checkoutPlan==='monthly'?'Plano Pro Mensal':'Plano Pro Anual';
  document.getElementById('co-price-label').textContent=price;
  document.getElementById('co-amount').textContent=ps;
  [1,2,3].forEach(i=>{const el=document.getElementById('co-step-'+i);if(el)el.style.display=checkoutStep===i?'block':'none';});
  document.querySelectorAll('.co-step-dot').forEach((d,i)=>d.classList.toggle('active',i<checkoutStep));
  document.getElementById('pay-credit').classList.toggle('active',checkoutMethod==='credit');
  document.getElementById('pay-pix').classList.toggle('active',checkoutMethod==='pix');
  document.getElementById('credit-form').style.display=checkoutMethod==='credit'?'block':'none';
  document.getElementById('pix-form').style.display=checkoutMethod==='pix'?'block':'none';
}
function setPayMethod(m){checkoutMethod=m;updateCheckoutUI();}
function goCheckoutStep(step){
  if(step===2){
    const e=document.getElementById('co-email').value.trim(),n=document.getElementById('co-name').value.trim();
    if(!n||!e||!e.includes('@')){showCheckoutErr('Preencha nome e email válidos.');return;}
    hideCheckoutErr();
  }
  if(step===3){
    if(checkoutMethod==='credit'){
      const num=document.getElementById('co-card-num').value.replace(/\s/g,'');
      const exp=document.getElementById('co-card-exp').value,cvv=document.getElementById('co-card-cvv').value,name=document.getElementById('co-card-name').value.trim();
      if(num.length<16||!exp||cvv.length<3||!name){showCheckoutErr('Preencha todos os dados do cartão.');return;}
    }
    hideCheckoutErr();processPurchase();return;
  }
  checkoutStep=step;updateCheckoutUI();
}
function processPurchase(){
  const btn=document.getElementById('co-finish-btn');
  if(btn){btn.textContent='Processando...';btn.disabled=true;}
  setTimeout(()=>{
    const ac=DB.get('tly_accounts',{});
    if(ac[currentUser]){ac[currentUser].plan='pro';const exp=new Date();if(checkoutPlan==='monthly')exp.setMonth(exp.getMonth()+1);else exp.setFullYear(exp.getFullYear()+1);ac[currentUser].planExpiry=exp.toISOString();DB.set('tly_accounts',ac);}
    checkoutStep=3;updateCheckoutUI();updatePlanUI('pro');
    if(btn){btn.textContent='Finalizar compra';btn.disabled=false;}
  },2000);
}
function showCheckoutErr(m){const el=document.getElementById('co-error');if(el){el.textContent=m;el.style.display='block';}}
function hideCheckoutErr(){const el=document.getElementById('co-error');if(el)el.style.display='none';}
function formatCardNum(el){let v=el.value.replace(/\D/g,'').substring(0,16);el.value=v.replace(/(.{4})/g,'$1 ').trim();}
function formatCardExp(el){let v=el.value.replace(/\D/g,'').substring(0,4);if(v.length>2)v=v.substring(0,2)+'/'+v.substring(2);el.value=v;}

// TOAST
function showToast(msg){
  let t=document.getElementById('toast');
  if(!t){t=document.createElement('div');t.id='toast';document.body.appendChild(t);}
  t.textContent=msg;t.className='toast show';setTimeout(()=>t.className='toast',3000);
}

// GLOBAL CLICKS
document.addEventListener('click',e=>{
  if(!e.target.closest('#notif-panel')&&!e.target.closest('.notif-btn'))document.getElementById('notif-panel')?.classList.remove('open');
  if(e.target===document.getElementById('task-modal'))closeTaskModal();
  if(e.target===document.getElementById('upgrade-modal'))closeUpgradeModal();
  if(e.target===document.getElementById('checkout-modal'))closeCheckoutModal();
  if(e.target===document.getElementById('suggestions-modal'))closeSuggestionsModal();
});

function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}

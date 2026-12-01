/* TRACE: contact tracing on a village grid. Greybox. Pure logic (newGame/step/view) + a thin DOM layer.
   Time is turns. A check costs 1 turn; a dose costs no turn but doses are few; a note is free and changes nothing.
   Randomness: Arcade.ev() only (layout + transmission). Never input. */
'use strict';
(function(root){
const A=typeof module!=='undefined'&&module.exports?require('./arcade-core.js'):root.Arcade;
const SIM={ // model choices, not facts. Never shown as numbers.
  pSpread:0.9,        // model choice, not a fact: chance a susceptible contact is exposed
  pConvert:0.25,      // model choice, not a fact: per-turn chance an exposed person becomes infectious
  pConvertDosed:0.02, // model choice, not a fact: residual per-turn chance after a dose inside the window
  window:3,           // model choice, not a fact: turns after exposure in which a dose still helps
  clearAfter:5,       // model choice, not a fact: turns after which an exposed person who didn't convert is clear
  noRecord:0.15,      // model choice, not a fact: share of houses with no vaccination record
  doses:{0.34:6,0.83:3,0.927:3,0.97:2}, // model choice, not a fact (≈ old mean budget: mean first exposures + 1): doses per difficulty (coverage preset), fixed and shown from the start; other coverages use the nearest preset
  school:[3,3]};      // model choice, not a fact: shared-air room size (school only, V1)
const nb=(i,n)=>{const r=Math.floor(i/n),c=i%n,o=[];for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){const rr=r+dr,cc=c+dc;if((dr||dc)&&rr>=0&&cc>=0&&rr<n&&cc<n)o.push(rr*n+cc);}return o;};
const dist=(a,b,n)=>Math.max(Math.abs(Math.floor(a/n)-Math.floor(b/n)),Math.abs(a%n-b%n));
const L=(s,a,b,t)=>A.ev(s,'layout',a,b,t);
function newGame({n=9,coverage,ve,seed}){
  const N=n*n,cells=Array.from({length:N},()=>({hh:-1,school:false,vul:null,vax:false,noRec:false,miss:false,st:'S',expAt:null,dosedAt:null,doseProt:false,checked:false,note:false}));
  let h=0;for(let i=0;i<N;i++){if(cells[i].hh>=0)continue;const size=1+Math.floor(L(seed,i,0,1)*4);let cur=i;cells[i].hh=h; // households of 1–4 along rows/cols
    for(let k=1;k<size;k++){const nx=[cur+1,cur+n].filter(j=>j<N&&(j!==cur+1||j%n)&&cells[j].hh<0);if(!nx.length)break;cur=nx[Math.floor(L(seed,cur,k,2)*nx.length)];cells[cur].hh=h;}h++;}
  const[sw,sh]=SIM.school,sr=Math.floor(L(seed,0,0,3)*(n-sh+1)),sc=Math.floor(L(seed,0,0,4)*(n-sw+1));
  for(let r=sr;r<sr+sh;r++)for(let c=sc;c<sc+sw;c++)cells[r*n+c].school=true;
  // The known case sits in a 2-person household (fallback: any household of 2+), which stays unvaccinated.
  const hhSize=k=>cells.filter(c=>c.hh===k).length,all=cells.map((_,i)=>i);
  const pool=[all.filter(i=>hhSize(cells[i].hh)===2),all.filter(i=>hhSize(cells[i].hh)>=2),all].find(p=>p.length);
  const index=pool[Math.floor(L(seed,0,0,6)*pool.length)],ihh=cells[index].hh;
  const ctr=Math.floor(n/2)*n+Math.floor(n/2),far=all.filter(i=>!cells[i].school&&cells[i].hh!==ihh&&dist(i,index,n)>=2)
    .sort((a,b)=>dist(a,ctr,n)-dist(b,ctr,n)||L(seed,a,0,7)-L(seed,b,0,7));
  ['👶','🤰','💊'].forEach((e,k)=>{cells[far[k]].vul=e;});
  // Exact quota: round(coverage × population), population = everyone except the case and the 3 vulnerable.
  // Whole households are vaccinated in a seeded order (→ pockets); a last partial household fills any remainder.
  const popN=all.filter(i=>!cells[i].vul&&i!==index).length,elig=i=>!cells[i].vul&&cells[i].hh!==ihh;
  let rem=Math.min(all.filter(elig).length,Math.round(coverage*popN));
  const hhs=[...new Set(cells.map(c=>c.hh))].filter(k=>k!==ihh).sort((a,b)=>L(seed,a,0,5)-L(seed,b,0,5)||a-b);
  for(const k of hhs){const m=all.filter(i=>cells[i].hh===k&&elig(i));if(m.length&&m.length<=rem){m.forEach(i=>cells[i].vax=true);rem-=m.length;}}
  for(const i of all.filter(i=>elig(i)&&!cells[i].vax).sort((a,b)=>L(seed,a,0,9)-L(seed,b,0,9)||a-b)){if(rem<=0)break;cells[i].vax=true;rem--;}
  cells.forEach((c,i)=>{c.noRec=!c.vul&&i!==index&&L(seed,i,0,8)<SIM.noRecord;c.miss=c.vax&&A.ev(seed,'miss',i)>ve;});
  const s={n,seed,coverage,ve,turn:0,cells,index,doses:0,dosesMax:0,infections:1,over:null,events:[]};
  cells[index].st='X';cells[index].checked=true;
  const exp=contacts(s,index).filter(j=>susceptible(s,j)&&A.ev(seed,'expose',index,j,0)<SIM.pSpread);
  if(!exp.length){const fb=contacts(s,index).find(j=>susceptible(s,j));if(fb!=null)exp.push(fb);}
  exp.forEach(j=>{cells[j].st='E';cells[j].expAt=0;});s.doses=s.dosesMax=dosesFor(coverage);s.firstExposed=exp.length;return s;}
function dosesFor(cov){const k=Object.keys(SIM.doses).map(Number).sort((a,b)=>Math.abs(a-cov)-Math.abs(b-cov)||a-b)[0];return SIM.doses[k];}
function contacts(s,i){const c=s.cells[i],o=new Set(nb(i,s.n));s.cells.forEach((d,j)=>{if(j!==i&&(d.hh===c.hh||(c.school&&d.school)))o.add(j);});return[...o];}
function susceptible(s,i){const c=s.cells[i];return c.st==='S'&&(!c.vax||c.miss)&&!c.doseProt;}
const count=(s,i)=>nb(i,s.n).filter(j=>s.cells[j].st==='E').length;
const clone=s=>({...s,cells:s.cells.map(c=>({...c})),events:[]});
function advance(s){const t=++s.turn,C=s.cells,conv=[];
  C.forEach((c,i)=>{if(c.st!=='E')return;const helped=c.dosedAt!=null&&c.dosedAt-c.expAt<=SIM.window;
    if(A.ev(s.seed,'convert',i,0,t)<(helped?SIM.pConvertDosed:SIM.pConvert))conv.push(i);
    else if(t-c.expAt>=SIM.clearAfter){c.st='S';c.expAt=null;s.events.push(['clear',i]);}});
  for(const i of conv){C[i].st='I';s.infections++;s.events.push(['infectious',i]);if(C[i].vul)s.over='loss';}
  for(const i of conv){for(const j of contacts(s,i))if(susceptible(s,j)&&A.ev(s.seed,'expose',i,j,t)<SIM.pSpread){C[j].st='E';C[j].expAt=t;s.events.push(['exposed',j]);}C[i].st='X';}
  if(!s.over&&!C.some(c=>c.st==='E'||c.st==='I'))s.over='win';}
/* step(state, input) → new state. input: {a:'check'|'dose'|'note'|'wait', c}. */
function step(s0,inp){const c0=s0.cells[inp.c];if(s0.over||(inp.a!=='wait'&&!c0))return s0; // invalid input → same state
  if(inp.a==='note'&&c0.checked||inp.a==='check'&&c0.checked||!['note','dose','check','wait'].includes(inp.a))return s0;
  if(inp.a==='dose'&&(s0.doses<=0||c0.vul||c0.dosedAt!=null||c0.st==='X'||c0.st==='I'))return s0;
  const s=clone(s0),C=s.cells,c=C[inp.c];
  if(inp.a==='note'){c.note=!c.note;return s;}
  if(inp.a==='dose'){
    c.dosedAt=s.turn;s.doses--;if(c.st==='S')c.doseProt=A.ev(s.seed,'dosemiss',inp.c)<s.ve;s.events.push(['dosed',inp.c]);return s;}
  if(inp.a==='check'){const order=[[inp.c]];c.checked=true;let front=[inp.c];
    while(front.length){const nx=[];for(const i of front)if(C[i].st!=='E'&&count(s,i)===0)for(const j of nb(i,s.n))if(!C[j].checked&&!C[j].vul){C[j].checked=true;nx.push(j);}
      if(nx.length)order.push(nx);front=nx;}
    s.events.push(['reveal',order]);}
  advance(s);return s;}
/* What the player (and the bots) can see. Hidden truth stays out. */
function view(s){return s.cells.map((c,i)=>{const known=c.checked||c.st==='X';
  return{i,hh:c.hh,school:c.school,vul:c.vul,index:i===s.index,note:c.note,dosed:c.dosedAt!=null,checked:c.checked,
    label:c.vul?'vulnerable':c.noRec&&!c.checked?'no record':c.vax?'vaccinated':'not vaccinated',
    iso:c.st==='X',exposed:known&&c.st==='E',windowLeft:known&&c.st==='E'?Math.max(0,SIM.window-(s.turn-c.expAt)):null,
    count:c.checked&&c.st!=='E'&&c.st!=='X'?count(s,i):null};});}
/* Events the player can see. Exposure or clearing of an unchecked person is hidden, so it is never announced. */
function announce(s){const V=view(s),m={};for(const e of s.events){if(e[0]==='reveal')continue;
    if((e[0]==='exposed'||e[0]==='clear')&&!(V[e[1]].checked||V[e[1]].iso))continue;m[e[0]]=(m[e[0]]||0)+1;}
  return Object.entries(m).map(([k,v])=>`${v} ${k}`).join(', ');}
const api={SIM,newGame,step,view,contacts,count,nb,announce,dosesFor};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
root.Trace=api;

/* ===== DOM (greybox) ===== */
function ui(){const host=document.getElementById('trace');if(!host)return;
  const pick=g=>{document.querySelectorAll('[data-game]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.game===g));
    document.getElementById('village-game').hidden=g==='trace';host.hidden=g!=='trace';};
  document.querySelectorAll('[data-game]').forEach(b=>b.onclick=()=>pick(b.dataset.game));
  if(new URLSearchParams(location.search).get('game')==='trace')pick('trace');const F=A.readFacts(document),$=s=>host.querySelector(s);
  const RM=matchMedia('(prefers-reduced-motion: reduce)').matches,P=A.presets(F),VE=F.ve_2dose.num;
  let cov=P[2].v/100,seed=A.seedFromURL()??A.newSeed(),s,mode='check',noteLog=[],busy=null,focus=0;
  host.innerHTML=`<div class="ar-row" role="group" aria-label="Village coverage">${P.map(p=>`<button type="button" class="ar-b" data-cov="${p.v}">${p.v}% (${p.key||'scenario'})</button>`).join('')}</div>
   <div class="ar-hud" aria-label="Status"><span>Turn <b id="tr-turn"></b></span><span>Doses <b id="tr-doses"></b></span><span>Infections <b id="tr-inf"></b></span></div>
   <div class="ar-row" role="group" aria-label="Action mode"><button type="button" class="ar-b" data-mode="check">🔍 Check</button><button type="button" class="ar-b" data-mode="dose">💉 Dose</button><button type="button" class="ar-b" data-mode="note">📝 Note</button></div>
   <div class="ar-grid" id="tr-grid" role="group" aria-label="Village. Arrows move, Enter acts, D dose, N note, U undo note, W wait."></div>
   <div class="ar-row"><button type="button" class="ar-b" id="tr-wait">Wait 1 turn</button><button type="button" class="ar-b" id="tr-undo">Undo note</button><button type="button" class="ar-b" id="tr-retry">Retry</button><button type="button" class="ar-b" id="tr-new">New village</button></div>
   <p class="ar-legend">V vaccinated · ? no record · blank not vaccinated · ▦ school (shared air) · 🤒 known case · E exposed (▮ = dose still in time) · 💉 dosed · 📝 note</p>
   <div class="ar-live" id="tr-live" aria-live="polite"></div><div class="ar-end" id="tr-end" hidden></div>
   <p class="ar-cap">Teaching toy. Not a forecast.</p>`;
  const grid=$('#tr-grid');
  function start(newSeed){if(newSeed)seed=A.newSeed();s=newGame({n:innerWidth>=900?12:9,coverage:cov,ve:VE,seed});noteLog=[];busy=null;focus=Math.min(focus,s.n*s.n-1);
    grid.style.setProperty('--n',s.n);grid.innerHTML=s.cells.map((_,i)=>`<button type="button" class="ar-c" data-i="${i}" tabindex="${i===focus?0:-1}"></button>`).join('');
    host.querySelectorAll('[data-cov]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.cov/100===cov));$('#tr-end').hidden=true;draw();say('New village. The known case is marked 🤒.');}
  const say=t=>{$('#tr-live').textContent=t;};
  function cellText(v){return v.iso?'🤒':v.vul?v.vul:v.exposed?'E'+'▮'.repeat(v.windowLeft):v.count!=null?(v.count||''):v.label==='vaccinated'?'V':v.label==='no record'?'?':'';}
  function draw(hidden){const V=view(s);V.forEach((v,i)=>{const b=grid.children[i];if(hidden&&hidden.has(i)){b.textContent='';b.className='ar-c';return;}
    b.textContent=cellText(v)+(v.dosed?'💉':'')+(v.note?'📝':'');
    b.className='ar-c'+(v.school?' sch':'')+(v.checked?' chk':'')+(v.exposed?' exp':'')+(v.iso?' iso':'')+(v.vul?' vul':'')+(v.label==='vaccinated'?' vx':'')+(v.label==='no record'?' nr':'');
    const r=Math.floor(i/s.n),c=i%s.n,hh=k=>k>=0&&k<s.n*s.n&&V[k].hh===v.hh;
    b.style.borderTopColor=r&&hh(i-s.n)?'transparent':'';b.style.borderLeftColor=c&&hh(i-1)?'transparent':'';
    b.setAttribute('aria-label',`row ${r+1} col ${c+1}: ${v.iso?'known case, isolated':v.vul?'vulnerable person, cannot be dosed in this game':v.label}${v.school?', school':''}${v.exposed?', exposed':''}${v.count!=null?`, ${v.count} exposed neighbours`:''}${v.dosed?', dosed':''}${v.note?', note':''}`);});
    $('#tr-turn').textContent=s.turn;$('#tr-doses').textContent=s.doses+' of '+s.dosesMax;$('#tr-inf').textContent=s.infections;
    host.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===mode));}
  function act(inp){if(busy){busy.finish();return;}if(s.over)return;const before=s;s=step(s,inp);if(s===before)return;
    if(inp.a==='note')noteLog.push(inp.c);const ev=s.events,rev=ev.find(e=>e[0]==='reveal'),line=announce(s);
    if(rev&&!RM&&rev[1].length>1){const layers=rev[1],hide=new Set(layers.flat().slice(1));let k=1,tm;
      const finish=()=>{clearTimeout(tm);busy=null;draw();after(line);};busy={finish};draw(hide);
      (function next(){layers[k].forEach(i=>hide.delete(i));draw(hide);if(++k<layers.length)tm=setTimeout(next,45);else finish();})();}
    else{draw();after(line);}}
  function after(line){const v=view(s)[focus];say((line?line+'. ':'')+(s.over?'':grid.children[focus].getAttribute('aria-label')));
    if(ev(s,'infectious'))grid.classList.add('spread'),setTimeout(()=>grid.classList.remove('spread'),RM?0:420);if(s.over)end();}
  const ev=(st,k)=>st.events.some(e=>e[0]===k);
  function end(){const e=$('#tr-end'),pep=A.fact(F,'pep');e.hidden=false;const k=cov+'',b=A.best.get('trace-'+k);
    if(s.over==='win'&&(b==null||s.infections<b))A.best.set('trace-'+k,s.infections);
    e.innerHTML=`<b>${s.over==='win'?'Chain stopped':'A vulnerable person was infected'}</b> · infections ${s.infections}${b!=null?` · best ${Math.min(b,s.infections)}`:''}
      ${pep?`<p>After exposure: ${pep.value.replace(/[&<>]/g,'')}.</p>`:''}<p>Exposed? Call your clinician or health department.</p>
      <button type="button" class="ar-b" id="tr-again">Retry same village</button>`;$('#tr-again').onclick=()=>start(false);say(e.textContent);}
  grid.addEventListener('click',e=>{const b=e.target.closest('.ar-c');if(!b)return;focus=+b.dataset.i;act({a:mode,c:focus});});
  grid.addEventListener('contextmenu',e=>{const b=e.target.closest('.ar-c');if(!b)return;e.preventDefault();act({a:'note',c:+b.dataset.i});});
  grid.addEventListener('keydown',e=>{const n=s.n,mv={ArrowRight:1,ArrowLeft:-1,ArrowDown:n,ArrowUp:-n}[e.key];
    if(mv!=null){const j=focus+mv;if(j>=0&&j<n*n&&!(Math.abs(mv)===1&&Math.floor(j/n)!==Math.floor(focus/n))){grid.children[focus].tabIndex=-1;focus=j;grid.children[j].tabIndex=0;grid.children[j].focus();say(grid.children[j].getAttribute('aria-label'));}e.preventDefault();return;}
    const k=e.key.toLowerCase(),map={enter:mode,' ':mode,d:'dose',n:'note',w:'wait'};if(k==='u'){$('#tr-undo').click();e.preventDefault();return;}
    if(map[k]){e.preventDefault();act({a:map[k],c:focus});}});
  host.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;draw();});
  host.querySelectorAll('[data-cov]').forEach(b=>b.onclick=()=>{cov=+b.dataset.cov/100;start(true);});
  $('#tr-wait').onclick=()=>act({a:'wait'});$('#tr-retry').onclick=()=>start(false);$('#tr-new').onclick=()=>start(true);
  $('#tr-undo').onclick=()=>{if(busy||!noteLog.length)return;s=step(s,{a:'note',c:noteLog.pop()});draw();};
  start(false);}
document.readyState==='loading'?document.addEventListener('DOMContentLoaded',ui):ui();
})(typeof window!=='undefined'?window:globalThis);

/* Measles Exploration. Ported from measles_preview_v2.html.
   Every number shown comes from measles_facts.json by key ([data-f] value, [data-t] text). No number literals in copy.
   Pure model functions (no DOM) sit at the top so they can be checked with a seeded rng: ?seed=N in the URL. */
'use strict';

/* ===== pure: rng + models ===== */
function mulberry32(a){return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
/* Bloom: chance a contact is infected = 1 − coverage × VE */
function pInfect(coverage,ve){return 1-coverage*ve;}
function bloomModel({coverage,ve,r0=15,maxGen=4,cap=700,W=900,H=620},rng){
  const s=pInfect(coverage,ve),O={x:W/2,y:H/2},gens=[[{x:O.x,y:O.y,a:0,sp:Math.PI*2}]],edges=[];let total=1;
  for(let g=1;g<=maxGen;g++){const nxt=[],r=g*68+30;
    for(const p of gens[g-1]){for(let i=0;i<r0;i++){if(total>=cap)break;
      const a=p.a-p.sp/2+p.sp*(i+.5)/r0+(rng()-.5)*.08,hit=rng()<s,len=hit?r:r-46;
      const q={x:O.x+Math.cos(a)*len,y:O.y+Math.sin(a)*len,a,sp:p.sp/r0*2.4};
      edges.push({p,q,g,hit});if(hit){nxt.push(q);total++;}}}
    gens.push(nxt);if(!nxt.length)break;}
  return{O,gens,edges,total,capped:total>=cap};
}
/* Guard Your Village. Cells are indexed r*n+c. vulnerable = {cellIdx: emoji}; they are never vaccinated.
   Each vaccinated house misses with probability 1 − VE, drawn once when the village is built. */
const VILLAGE_N=11;
function villageVulnerable(n=VILLAGE_N){const c=Math.floor(n/2);return{[c*n+c]:'👶',[(c-1)*n+c+1]:'🤰',[(c+1)*n+c-1]:'💊'};}
function buildVillage({n=VILLAGE_N,coverage,ve,vulnerable=villageVulnerable(n)},rng){const cells=[];
  for(let i=0;i<n*n;i++){const vul=vulnerable[i]||null,vax=!vul&&rng()<coverage;cells.push({vul,vax,miss:vax&&rng()>ve});}
  return cells;}
const isEdge=(i,n)=>{const r=Math.floor(i/n),c=i%n;return r===0||c===0||r===n-1||c===n-1;};
/* Pure. Returns steps = cells newly infected per tick (steps[0] = [seedCell]). 8 neighbours, no wrap. */
function simulateVillage({grid,n=VILLAGE_N,coverage,ve,pSpread,vulnerable=villageVulnerable(n),seedCell},rng){
  const cells=grid?grid.map(o=>({...o})):buildVillage({n,coverage,ve,vulnerable},rng);
  if(seedCell==null){const edge=cells.map((_,i)=>i).filter(i=>isEdge(i,n));seedCell=edge[Math.floor(rng()*edge.length)];}
  if(!isEdge(seedCell,n))throw new Error('seedCell must be on an edge');
  const inf=new Set([seedCell]),steps=[[seedCell]];let front=[seedCell];
  while(front.length){const nx=[];
    for(const i of front){const r=Math.floor(i/n),c=i%n;
      for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){const rr=r+dr,cc=c+dc;
        if((!dr&&!dc)||rr<0||cc<0||rr>=n||cc>=n)continue;const j=rr*n+cc,o=cells[j];
        if(inf.has(j)||(o.vax&&!o.miss))continue;if(rng()<pSpread){inf.add(j);nx.push(j);}}}
    if(nx.length)steps.push(nx);front=nx;}
  const nVul=cells.filter(o=>o.vul).length,shielded=cells.filter(o=>o.vax).length;
  return{steps,infected:inf.size,vulnerableHit:cells.filter((o,i)=>o.vul&&inf.has(i)).length,shielded,
    pctShielded:Math.round(shielded/(n*n-nVul)*100),grid:cells};
}

/* ===== DOM ===== */
function boot(){
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const sd=new URLSearchParams(location.search).get('seed');
const RNG=sd!==null&&sd!==''?mulberry32(+sd):Math.random;
const REDUCED=matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
let D,F;

/* One code path: read ONLY the embedded #facts-inline copy (byte-identical to measles_facts.json; tools/check_facts.py).
   No fetch, so it works the same online, offline and from a file. */
async function load(){const el=$('#facts-inline');if(!el)throw new Error('facts block missing');return JSON.parse(el.textContent);}
/* needs_source → amber placeholder, never the value. Missing key → visible error text. */
function fv(k,field='value'){const f=F[k];if(!f)return{t:`[MISSING KEY ${k}]`,todo:true};
  if(f.status==='needs_source')return{t:'[source needed]',todo:true};return{t:f[field]||''};}
const ft=(k,field)=>fv(k,field).t;
function bind(root=document){
  for(const[attr,field]of[['f','value'],['t','text']])root.querySelectorAll(`[data-${attr}]`).forEach(e=>{
    const v=fv(e.dataset[attr],field);e.textContent=e.classList.contains('cap')?cap(v.t):v.t;e.classList.toggle('todo',!!v.todo);});
}
const lead=k=>parseFloat(((F[k]&&F[k].value.match(/[\d,.]+/))||['0'])[0].replace(/,/g,''));
const VIEWS=['pathogen','person','protect','explore'];

/* tabs with arrow keys (WAI-ARIA tabs pattern) */
function tablist(list,onPick){const tabs=[...list.querySelectorAll('[role=tab]')];
  list.addEventListener('keydown',e=>{const i=tabs.indexOf(document.activeElement);if(i<0)return;
    const j={ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:tabs.length-1}[e.key];if(j===undefined)return;
    e.preventDefault();const t=tabs[(j+tabs.length)%tabs.length];t.focus();onPick(t);});
  tabs.forEach(t=>t.addEventListener('click',()=>onPick(t)));}
function select(list,t){list.querySelectorAll('[role=tab]').forEach(x=>{const on=x===t;x.setAttribute('aria-selected',on);x.tabIndex=on?0:-1;});}

/* ===== hub: anchor (= site theme) + view tabs ===== */
const COPY={dark:['fear','Measles <em>returns.</em>','Doing nothing is a choice too.','pathogen'],light:['protect','Join the <em>resistance.</em>','Resistance = immunity. Two doses.','protect']};
const HOOKS={};
function show(v,push=true){if(!VIEWS.includes(v))v='pathogen';const list=$('.tabs');select(list,$('#t-'+v));
  $$('.view').forEach(s=>s.classList.toggle('on',s.id==='v-'+v));if(push)history.replaceState(null,'','#'+v);if(HOOKS[v])HOOKS[v]();}
function setAnchor(theme,open){const c=COPY[theme];document.documentElement.dataset.theme=theme;
  try{localStorage.setItem('atlas-theme2',theme)}catch(e){}
  $$('.anchor button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.a===c[0]));$('#hero').innerHTML=c[1];$('#tag').textContent=c[2];if(open)show(c[3]);}
function hub(){
  $$('.anchor button').forEach(b=>b.onclick=()=>setAnchor(b.dataset.a==='fear'?'dark':'light',true));
  tablist($('.tabs'),t=>show(t.dataset.v));
  const theme=document.documentElement.dataset.theme==='light'?'light':'dark';setAnchor(theme,false);
  const h=location.hash.slice(1);show(VIEWS.includes(h)?h:COPY[theme][3],VIEWS.includes(h));
  addEventListener('hashchange',()=>show(location.hash.slice(1),false));
}

/* ===== PATHOGEN: stat tiles, threat data, contagion bloom ===== */
function pathogen(){
  const VE=F.ve_2dose.num,sub=$('.mal .sub');
  tablist(sub,t=>{select(sub,t);$$('.mal .pane').forEach(p=>p.classList.toggle('on',p.id==='p-'+t.dataset.p));if(t.dataset.p==='spread')grow();});
  const top=lead('us_2026');$$('[data-bar]').forEach(b=>b.style.width=Math.min(100,lead(b.dataset.bar)/top*100).toFixed(1)+'%');
  /* presets: Samoa + US K values parsed from their JSON facts; 97 = spec scenario */
  const samoa=+(F.samoa.value.match(/→\s*([\d.]+)%/)||[])[1],usk=F.us_k_coverage.num*100;
  $('#bpresets').innerHTML=[[samoa,`Samoa ${samoa}%`],[usk,`US K ${F.us_k_coverage.value}`],[97,'97%']]
    .map(([v,l])=>`<button type="button" class="btn" data-bp="${v}">${esc(l)}</button>`).join('');
  const cv=$('#bloom'),cx=cv.getContext('2d'),range=$('#bcov');let anim;
  range.value=usk;const lab=()=>{$('#bcv').textContent=(+range.value).toFixed(1)};lab();
  function grow(){cancelAnimationFrame(anim);
    const m=bloomModel({coverage:+range.value/100,ve:VE,W:cv.width,H:cv.height},RNG),{O,gens,edges}=m,W=cv.width,H=cv.height,per=50,end=gens.length*per+5;
    let t=REDUCED?end:0;
    (function frame(){cx.fillStyle='#100c0d';cx.fillRect(0,0,W,H);
      const gr=cx.createRadialGradient(O.x,O.y,0,O.x,O.y,320);gr.addColorStop(0,'rgba(122,31,43,.35)');gr.addColorStop(1,'rgba(16,12,13,0)');cx.fillStyle=gr;cx.fillRect(0,0,W,H);
      const shown=[1];
      for(const e of edges){const k=Math.min(1,Math.max(0,(t-(e.g-1)*per)/per));if(k<=0)continue;
        const x=e.p.x+(e.q.x-e.p.x)*k,y=e.p.y+(e.q.y-e.p.y)*k,mx=(e.p.x+x)/2,my=(e.p.y+y)/2;
        cx.beginPath();cx.moveTo(e.p.x,e.p.y);cx.quadraticCurveTo(mx+(e.q.y-e.p.y)*.12,my-(e.q.x-e.p.x)*.12,x,y);
        if(e.hit){cx.strokeStyle=`rgba(214,150,96,${.35+.4/e.g})`;cx.lineWidth=2.4-e.g*.35;cx.shadowColor='#c9915e';cx.shadowBlur=8;}
        else{cx.strokeStyle='rgba(120,128,140,.35)';cx.lineWidth=1;cx.shadowBlur=0;}
        cx.stroke();cx.shadowBlur=0;
        if(k===1){cx.beginPath();cx.arc(e.q.x,e.q.y,e.hit?4.2-e.g*.5:2.2,0,7);cx.fillStyle=e.hit?'#e8c49c':'#5d6670';cx.fill();if(e.hit)shown[e.g]=(shown[e.g]||0)+1;}}
      cx.beginPath();cx.arc(O.x,O.y,9,0,7);cx.fillStyle='#e0566a';cx.shadowColor='#e0566a';cx.shadowBlur=20;cx.fill();cx.shadowBlur=0;
      if(t>=end)$('#gens').textContent=gens.map((g,i)=>`GEN ${i} · ${i?(shown[i]||0):1}`).join('  →  ')+(m.capped?'  (capped)':'');
      else $('#gens').textContent=`GEN ${Math.min(gens.length-1,Math.floor(t/per)+1)} …`;
      t+=1;if(t<=end)anim=requestAnimationFrame(frame);})();}
  range.oninput=lab;range.onchange=grow;$('#seed').onclick=grow;
  $$('[data-bp]').forEach(b=>b.onclick=()=>{range.value=b.dataset.bp;lab();grow();});
  HOOKS.pathogen=()=>{if($('#p-spread').classList.contains('on'))grow();};
}

/* ===== PERSON: know it, then choose ===== */
function person(){let pick=null,streak=0;
  $$('.choice').forEach(b=>b.onclick=()=>{pick=b.dataset.c;$$('.choice').forEach(x=>x.setAttribute('aria-pressed',x===b));});
  $('#sel').onclick=()=>{if(!pick)return;$('#out').hidden=false;const t=$('#toast');t.classList.remove('on');void t.offsetWidth;t.classList.add('on');
    if(pick==='vax'){streak++;$('#pshield').textContent=2;$('#toastt').textContent=`Shield up: ${ft('ve_2dose')} protected, ${ft('durability')}.`;}
    else{streak=0;$('#pshield').textContent=0;$('#toastt').textContent=`Waiting is a choice. ${cap(ft('attack_rate'))} of exposed non-immune people get infected.`;}
    $('#pstreak').textContent=streak;};
}

/* ===== PROTECTION: Guard Your Village (UI only animates simulateVillage().steps) ===== */
function protect(){
  const N=VILLAGE_N,VE=F.ve_2dose.num,P=lead('attack_rate')/100,VUL=villageVulnerable(N),vil=$('#village');
  let cells=[],btns=[],inf=new Set(),round=1,running=false,timer;
  $('#missrate').textContent=Math.round((1-VE)*100)+'%';
  const samoa=+(F.samoa.value.match(/→\s*([\d.]+)%/)||[])[1],mcv1=+(F.global2023.value.match(/MCV1\s*([\d.]+)%/)||[])[1];
  $('#vpresets').innerHTML=[samoa,mcv1,F.us_k_coverage.num*100,97].map(v=>`<button type="button" data-vp="${v}" aria-pressed="false">${v}%</button>`).join('');
  function build(cov){clearTimeout(timer);running=false;inf=new Set();$('#ptoast').classList.remove('on');
    $$('[data-vp]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.vp===Math.round(cov*1000)/10));
    cells=buildVillage({n:N,coverage:cov,ve:VE,vulnerable:VUL},RNG);vil.innerHTML='';
    btns=cells.map((o,i)=>{const b=document.createElement('button');b.type='button';
      b.onclick=()=>{if(running||o.vul||inf.has(i))return;o.vax=!o.vax;o.miss=false;draw();};vil.append(b);return b;});
    draw();}
  function draw(){let sh=0;cells.forEach((o,i)=>{const b=btns[i],x=inf.has(i);b.className=o.vul?'vul':o.vax?'v':'';
    if(x)b.classList.add('inf');b.textContent=x?(o.vul?'💔':'🔥'):o.vul||(o.vax?'🛡':'🙂');if(o.vax)sh++;
    b.setAttribute('aria-label',`row ${Math.floor(i/N)+1} col ${i%N+1}, ${o.vul?'vulnerable, cannot be vaccinated':o.vax?'vaccinated':'unvaccinated'}${x?', infected':''}`);
    if(o.vul)b.setAttribute('aria-disabled','true');});
    $('#shields').textContent=sh;$('#fires').textContent=inf.size;$('#hearts').textContent=cells.filter((o,i)=>o.vul&&!inf.has(i)).length;}
  function release(){if(running)return;running=true;inf=new Set();$('#ptoast').classList.remove('on');
    const sim=simulateVillage({grid:cells,n:N,ve:VE,pSpread:P,vulnerable:VUL},RNG);let k=0;
    const tick=()=>{sim.steps[k].forEach(i=>inf.add(i));draw();k++;
      if(k<sim.steps.length&&!REDUCED)timer=setTimeout(tick,260);else{while(k<sim.steps.length)sim.steps[k++].forEach(i=>inf.add(i));draw();end(sim);}};
    tick();}
  function end(s){running=false;const lost=s.vulnerableHit;
    $('#ptl').textContent=lost?'VILLAGE BREACHED':'VILLAGE HELD';
    $('#ptt').textContent=lost?`${lost} of 3 reached. ${s.infected} infected at ${s.pctShielded}% shielded. Find the gap.`:`All 3 safe. ${s.infected} infected at ${s.pctShielded}% shielded.`;
    const t=$('#ptoast');void t.offsetWidth;t.classList.add('on');round++;$('#round').textContent=round;}
  $('#release').onclick=release;$('#reset').onclick=()=>build(F.us_k_coverage.num);
  $$('[data-vp]').forEach(b=>b.onclick=()=>build(b.dataset.vp/100));build(F.us_k_coverage.num);
}

/* ===== EXPLORE: Simple (4 plain questions) | Data (full fact base = audit screen) ===== */
const CAT={Spread:['#b03a2e',['attack_rate','air_hang_time','r0','hit','coverage_needed','import_risk']],
 Disease:['#a04000',['child_death','adult_hosp','presentation','complications','other_sequelae','pregnancy_harm']],
 Brain:['#922b21',['encephalitis','sspe_onset','sspe_overall','sspe_u5','sspe_infant','sspe_untreatable','mibe_cfr']],
 Immunity:['#6c3483',['immune_amnesia','amnesia_window']],
 Vaccine:['#1f5fa8',['ve_1dose','ve_2dose','durability','schedule','check_status','hosp_by_dose']],
 Safety:['#0e6b58',['vax_fever','vax_rash','autism','sspe_not_vaccine']],
 "Who can't":['#7d3c98',['cannot_receive','immunocomp_cfr','sot_cfr','hiv_cfr','onc_outbreak_cfr','mibe']],
 "US now":['#b03a2e',['us_2001_2022','us_2025','us_2026','pa_2026','adult_cfr']],
 Outbreaks:['#7d6608',['samoa','texas2025','us_k_coverage','states_95','us_elim','outbreak_cost']],
 Global:['#2c3e50',['global2023']],Response:['#5d6d7e',['pep']]};
/* Plain words are fixed here; values come from the JSON keys. */
const QS=[['🌫','How does it spread?','#b03a2e',[['attack_rate','of exposed people without immunity get it'],['air_hang_time','the virus stays in the air after a sick person leaves'],['r0','people infected by each case']],'Through the air. Hands are not enough.'],
 ['🧠','What can it do to a child?','#922b21',[['child_death','children with measles die'],['encephalitis','get brain swelling, often with lasting damage'],['sspe_infant','infected babies later get a fatal brain disease (SSPE)'],['amnesia_window','of higher risk of other infections and death after measles']],'It can harm the brain, sometimes years later.'],
 ['🛡','What does the vaccine do?','#2368b8',[['ve_2dose','protected after 2 doses'],['durability','how long protection lasts'],['schedule','when the doses are given']],'Two shots protect almost everyone, for life.'],
 ['✅','Is the vaccine safe?','#0e7a64',[['vax_fever','get a fever after the shot, then it passes'],['vax_rash','get a mild rash'],['autism','between MMR and autism']],'Side effects are mild and short.']];
const flagged=x=>x.status!=='ok'||!!x.verify;
function explore(){
  const seen=new Set(Object.values(CAT).flatMap(c=>c[1])),rest=Object.keys(F).filter(k=>!seen.has(k));if(rest.length)CAT.Other=['#5d6d7e',rest];
  const rows=[];for(const[cat,[col,keys]]of Object.entries(CAT))for(const k of keys)if(F[k])rows.push({k,cat,col,...F[k]});
  const usedIn=k=>[...new Set($$(`.view:not(#v-explore) [data-f="${k}"],.view:not(#v-explore) [data-t="${k}"]`).map(e=>$('#'+e.closest('.view').getAttribute('aria-labelledby')).firstChild.textContent))].join(', ')||'not on page';
  let fcat=null;
  $('#chips').innerHTML=`<button type="button" class="chip all" aria-pressed="true" data-cat="">${rows.length} All</button>`+Object.entries(CAT).map(([c,[col,k]])=>`<button type="button" class="chip" style="--c:${col}" aria-pressed="false" data-cat="${esc(c)}">${esc(c)} ${k.filter(x=>F[x]).length}</button>`).join('')
   +`<button type="button" class="chip" style="--c:#a12a2a" aria-pressed="false" data-cat="!flag">⚠ Not ready ${rows.filter(flagged).length}</button>`;
  $('#simple').innerHTML=QS.map(([i,q,c,ls,a])=>`<div class="q" style="--c:${c}"><h3><i aria-hidden="true">${i}</i>${q}</h3>${ls.map(([k,t])=>{const v=fv(k);return`<div class="ln"><b data-f="${k}"${v.todo?' class="todo"':''}>${esc(v.t)}</b><span>${t}</span></div>`;}).join('')}<p class="ans">${a}</p></div>`).join('');
  $$('.seg button').forEach(b=>b.onclick=()=>{$$('.seg button').forEach(x=>x.setAttribute('aria-pressed',x===b));const d=b.dataset.m==='data';$('#datamode').hidden=!d;$('#simple').hidden=d;});
  $$('#chips .chip').forEach(b=>b.onclick=()=>{fcat=b.dataset.cat||null;$$('#chips .chip').forEach(x=>x.setAttribute('aria-pressed',x===b));list();});
  $('#q').oninput=list;$('#ver').textContent='v '+D._version;
  function list(){const q=$('#q').value.toLowerCase();
    const r=rows.filter(x=>(!fcat||(fcat==='!flag'?flagged(x):x.cat===fcat))&&(!q||JSON.stringify(x).toLowerCase().includes(q)||(x.src||[]).some(s=>(D.sources[s]||'').toLowerCase().includes(q))));
    $('#cnt').textContent=`${r.length} of ${rows.length}`;
    $('#cards').innerHTML=r.map(x=>{const st=x.verify&&x.status==='ok'?'verify':x.status,v=fv(x.k);
     return`<article class="card"><span class="tag" style="--c:${x.col}">${esc(x.cat.toUpperCase())}</span><span class="st ${st}">${st.replace('_',' ')}</span>
     <div class="eo">KEY FACT · ${x.k}</div><div class="val${v.todo?' todo':''}">${esc(v.t)}</div><div class="txt">${esc(x.status==='needs_source'?'':x.text||'')}</div>
     <div class="acts"><button type="button" data-s="src" aria-expanded="false">📚 Source</button><button type="button" data-s="note" aria-expanded="false">⚠ Note</button><button type="button" data-s="use" aria-expanded="false">🎯 Used in</button></div>
     <div class="sheet" data-for="src">${(x.src||[]).map(s=>esc(D.sources[s]||s+' (not in sources list)')).join('<br>')||'<b>No source</b>'}</div>
     <div class="sheet" data-for="note">${esc([x.note,x.verify?'Under review: being checked against the primary source.':''].filter(Boolean).join(' ')||'—')}</div>
     <div class="sheet" data-for="use">${esc(usedIn(x.k))}</div></article>`;}).join('');
    $$('#cards .acts button').forEach(b=>b.onclick=()=>{const card=b.closest('.card'),open=b.getAttribute('aria-expanded')!=='true';
      card.querySelectorAll('.acts button').forEach(x=>x.setAttribute('aria-expanded',x===b&&open));
      card.querySelectorAll('.sheet').forEach(s=>s.classList.toggle('on',open&&s.dataset.for===b.dataset.s));});}
  list();
}



load().then(d=>{D=d;F=d.facts;bind();pathogen();person();protect();explore();hub();})
  .catch(e=>{const el=$('#err');el.hidden=false;el.textContent='Could not load measles_facts.json ('+e.message+'). Numbers are hidden rather than guessed.';});
}
if(typeof document!=='undefined')boot();
if(typeof module!=='undefined'&&module.exports)module.exports={mulberry32,pInfect,bloomModel,villageVulnerable,buildVillage,simulateVillage};

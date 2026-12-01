/* BOUNCE BACK: airborne spread in a round room. Greybox. Pure logic (newGame/step/view) + a thin canvas layer.
   Fixed timestep: 1 tick = 1/30 s = 1 turn. Logic never reads frame time; the renderer interpolates.
   Physics is deterministic (analytic swept collision). Randomness only in transmission, via Arcade.ev(). */
'use strict';
(function(root){
const A=typeof module!=='undefined'&&module.exports?require('./arcade-core.js'):root.Arcade;
const DT=1/30;
const SIM={ // model choices, not facts. Never shown as numbers.
  speed:0.55,        // model choice, not a fact: particle speed (room radii per second), constant
  life:150,          // model choice, not a fact: ticks before a particle fades into haze
  hazeLife:240,      // model choice, not a fact: ticks a haze patch stays infectious (the air_hang_time idea, not its value)
  hazeR:0.12,        // model choice, not a fact: haze radius
  pHaze:0.02,        // model choice, not a fact: per-tick chance a susceptible dot inside haze is infected
  pHit:0.9,          // model choice, not a fact: chance a particle infects a susceptible dot it touches
  importEvery:75,    // model choice, not a fact: ticks between imported particles
  maxParticles:60,   // model choice, not a fact: performance cap (infections still count past it)
  roundTicks:1800,   // model choice, not a fact: round length (60 s)
  clusters:4,dots:6,dotR:0.035,clusterR:0.6,clusterSpin:0.05,spread:0.25, // crowd layout (model choices)
  noRecord:0.15,     // model choice, not a fact: share of dots with no record
  ringDoses:2,doseDelay:60, // model choice, not a fact: ring doses and ticks until they take effect
  crowdCap:{0.34:8,0.927:2,0.97:2}, // model choice, not a fact: the round is lost when crowd infections pass this (per difficulty; nearest preset otherwise). Picked on tuning seeds 4e8+ so measles knowledge decides the round
  Rs:0.25,r0:0.07,acc:18,wMax:5,decel:22}; // shield radius, infant radius, shield accel/max/decel (rad/s², rad/s)
const TAU=Math.PI*2,wrap=a=>((a+Math.PI)%TAU+TAU)%TAU-Math.PI;
const arcWidth=(cov,ve)=>cov*ve*TAU;
function dotPos(s,d,t){const c=s.clusters[d.k],a=c.a0+SIM.clusterSpin*t*DT;return{x:Math.cos(a)*c.r+d.ox,y:Math.sin(a)*c.r+d.oy};}
function newGame({coverage,ve,seed,clusters=SIM.clusters,infant=true}){const L=(a,b,t)=>A.ev(seed,'layout',a,b,t);
  const s={seed,coverage,ve,tick:0,theta:0,omega:0,arc:arcWidth(coverage,ve),infant,lost:false,over:null,infections:0,
    doses:SIM.ringDoses,pending:[],particles:[],haze:[],nextId:0,clusters:[],dots:[],events:[]};
  const cc=[];for(let k=0;k<clusters;k++){cc.push(Math.min(1,Math.max(0,coverage+SIM.spread*(2*L(k,0,1)-1))));
    s.clusters.push({a0:TAU*(k+L(k,0,2)*.6)/clusters,r:SIM.clusterR*(.8+.35*L(k,0,3)),dosed:false});
    for(let j=0;j<SIM.dots;j++){const id=s.dots.length,a=TAU*j/SIM.dots;
      s.dots.push({id,k,ox:Math.cos(a)*.09,oy:Math.sin(a)*.09,vax:false,miss:false,noRec:L(id,0,5)<SIM.noRecord,doseProt:false,inf:false});}}
  // Exact quota round(coverage × dots). Groups keep their pockets: a dot's rank = its draw minus its group's coverage.
  const q=Math.round(coverage*s.dots.length);s.dots.map(d=>({d,u:L(d.id,0,4)-cc[d.k]})).sort((x,y)=>x.u-y.u||x.d.id-y.d.id).slice(0,q)
    .forEach(({d})=>{d.vax=true;d.miss=A.ev(seed,'miss',d.id)>ve;});
  return s;}
const protectedDot=d=>(d.vax&&!d.miss)||d.doseProt;
function spawn(s,x,y,a){if(s.particles.length>=SIM.maxParticles)return;const v=SIM.speed*DT;s.particles.push({id:s.nextId++,x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,age:0});}
/* earliest t in (eps,tau] where point p+v·t meets circle (cx,cy,r) */
function hitCircle(p,cx,cy,r,tau){const dx=p.x-cx,dy=p.y-cy,a=p.vx*p.vx+p.vy*p.vy,b=2*(dx*p.vx+dy*p.vy),c=dx*dx+dy*dy-r*r,D=b*b-4*a*c;if(D<0||a===0)return null;
  const q=Math.sqrt(D),t1=(-b-q)/(2*a),t2=(-b+q)/(2*a),E=1e-9;if(t1>E&&t1<=tau)return t1;if(t2>E&&t2<=tau)return t2;return null;}
function reflect(p,nx,ny){const l=Math.hypot(nx,ny);nx/=l;ny/=l;const d=p.vx*nx+p.vy*ny;p.vx-=2*d*nx;p.vy-=2*d*ny;
  const sp=Math.hypot(p.vx,p.vy),v=SIM.speed*DT;p.vx*=v/sp;p.vy*=v/sp;}
function infect(s,d,src){d.inf=true;s.infections++;s.events.push(['infected',d.id,src]);const q=dotPos(s,d,s.tick);spawn(s,q.x,q.y,A.ev(s.seed,'shed',d.id,0,s.tick)*TAU);}
function moveParticle(s,p,T){let tau=1;for(let n=0;n<6&&tau>1e-12;n++){let best=null;const cand=(t,kind,o)=>{if(t!=null&&(!best||t<best.t))best={t,kind,o};};
    cand(hitCircle(p,0,0,1,tau),'wall');
    const tS=hitCircle(p,0,0,SIM.Rs,tau);if(tS!=null){const ang=Math.atan2(p.y+p.vy*tS,p.x+p.vx*tS);if(Math.abs(wrap(ang-s.theta))<=s.arc/2)cand(tS,'shield');}
    if(s.infant)cand(hitCircle(p,0,0,SIM.r0,tau),'infant');
    for(const d of s.dots){const q=dotPos(s,d,T);cand(hitCircle(p,q.x,q.y,SIM.dotR,tau),'dot',{d,q});}
    if(!best){p.x+=p.vx*tau;p.y+=p.vy*tau;return;}
    p.x+=p.vx*best.t;p.y+=p.vy*best.t;tau-=best.t;
    if(best.kind==='dot'){const{d,q}=best.o;if(!d.inf&&!protectedDot(d)&&A.ev(s.seed,'hit',p.id,d.id,T)<SIM.pHit)infect(s,d,'particle');reflect(p,p.x-q.x,p.y-q.y);}
    else if(best.kind==='infant'){if(A.ev(s.seed,'infant',p.id,0,T)<SIM.pHit){s.lost=true;s.events.push(['infant','particle']);}reflect(p,p.x,p.y);}
    else{reflect(p,p.x,p.y);s.events.push([best.kind==='shield'?'block':'bounce',p.id]);}}}
/* step(state, input) → new state. input: {turn:-1|0|1, target:angle|null, dose:clusterIndex|null} */
function step(s0,inp={}){if(s0.over)return s0;const s=JSON.parse(JSON.stringify(s0));s.events=[];const T=++s.tick;
  // shield: accel / decel, or seek a target angle without overshoot
  let dir=inp.turn||0;if(!dir&&inp.target!=null){const d=wrap(inp.target-s.theta),stop=s.omega*s.omega/(2*SIM.decel);dir=Math.abs(d)<0.02?0:(Math.sign(d)===Math.sign(s.omega)&&Math.abs(d)<=stop?0:Math.sign(d));}
  if(dir)s.omega=Math.max(-SIM.wMax,Math.min(SIM.wMax,s.omega+dir*SIM.acc*DT));else s.omega=Math.sign(s.omega)*Math.max(0,Math.abs(s.omega)-SIM.decel*DT);
  s.theta=wrap(s.theta+s.omega*DT);
  // ring dose: clusters only (the infant is not a cluster, so it can't be dosed)
  if(inp.dose!=null&&Number.isInteger(inp.dose)&&s.clusters[inp.dose]&&!s.clusters[inp.dose].dosed&&s.doses>0){s.doses--;s.clusters[inp.dose].dosed=true;s.pending.push({k:inp.dose,at:T+SIM.doseDelay});s.events.push(['dose',inp.dose]);}
  for(const pd of s.pending.filter(x=>x.at===T)){for(const d of s.dots)if(d.k===pd.k&&!d.inf&&!(d.vax&&!d.miss))d.doseProt=A.ev(s.seed,'dosemiss',d.id)<s.ve;s.events.push(['doseActive',pd.k]);}
  if((T-1)%SIM.importEvery===0){const a=A.ev(s.seed,'import',T)*TAU,aim=a+Math.PI+(A.ev(s.seed,'importAim',T)-.5)*1.2;spawn(s,Math.cos(a)*.98,Math.sin(a)*.98,aim);s.events.push(['import']);}
  for(const p of s.particles)moveParticle(s,p,T);
  for(const p of s.particles)if(++p.age>=SIM.life){s.haze.push({id:p.id,x:p.x,y:p.y,born:T});s.events.push(['haze',p.id]);}
  s.particles=s.particles.filter(p=>p.age<SIM.life);s.haze=s.haze.filter(h=>T-h.born<SIM.hazeLife);
  for(const h of s.haze){for(const d of s.dots){const q=dotPos(s,d,T);if(!d.inf&&!protectedDot(d)&&Math.hypot(q.x-h.x,q.y-h.y)<SIM.hazeR&&A.ev(s.seed,'haze',h.id,d.id,T)<SIM.pHaze)infect(s,d,'haze');}
    if(s.infant&&Math.hypot(h.x,h.y)<SIM.hazeR+SIM.r0&&A.ev(s.seed,'hazeInfant',h.id,0,T)<SIM.pHaze){s.lost=true;s.events.push(['infant','haze']);}}
  if(!s.lost&&s.infections>capFor(s.coverage)){s.lost=true;s.lostBy='crowd';s.events.push(['crowd']);}
  if(s.lost)s.over='loss';else if(T>=SIM.roundTicks)s.over='win';return s;}
function capFor(cov){const k=Object.keys(SIM.crowdCap).map(Number).sort((a,b)=>Math.abs(a-cov)-Math.abs(b-cov)||a-b)[0];return SIM.crowdCap[k];}
function view(s){return{tick:s.tick,theta:s.theta,arc:s.arc,doses:s.doses,infections:s.infections,over:s.over,particles:s.particles,haze:s.haze,
  clusters:s.clusters.map((c,k)=>({k,dosed:c.dosed,pending:s.pending.find(p=>p.k===k&&p.at>s.tick)||null})),
  dots:s.dots.map(d=>({id:d.id,k:d.k,...dotPos(s,d,s.tick),inf:d.inf,dosed:s.clusters[d.k].dosed,label:d.noRec?'no record':d.vax?'vaccinated':'not vaccinated'}))};}
const api={SIM,DT,newGame,step,view,arcWidth,hitCircle,reflect,wrap,dotPos,capFor};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
root.Bounce=api;

/* ===== canvas (greybox) ===== */
function ui(){const host=document.getElementById('bounce');if(!host)return;const F=A.readFacts(document),$=q=>host.querySelector(q);
  const RM=matchMedia('(prefers-reduced-motion: reduce)').matches,VE=F.ve_2dose.num,P=A.presets(F).filter(p=>p.key!=='global2023');
  let cov=P[1].v/100,seed=A.seedFromURL()??A.newSeed(),s,prev,acc=0,last=0,raf=0,keys={l:0,r:0},target=null,dose=null;
  host.innerHTML=`<div class="ar-row" role="group" aria-label="Room coverage">${P.map(p=>`<button type="button" class="ar-b" data-bcov="${p.v}">${p.v}% (${p.key||'scenario'})</button>`).join('')}</div>
   <div class="ar-hud"><span>Time <b id="bb-time"></b></span><span>Infections <b id="bb-inf"></b></span><span>Ring doses <b id="bb-doses"></b></span></div>
   <canvas class="ar-canvas" id="bb-canvas" width="1120" height="1120" tabindex="0" role="img" aria-label="Round room. Infant in the centre. Left/right or A/D turn the shield; drag to aim; 1–4 or tap a group to ring-dose it."></canvas>
   <div class="ar-row">${RM?'<button type="button" class="ar-b" id="bb-step">Step</button>':''}<button type="button" class="ar-b" id="bb-retry">Retry</button><button type="button" class="ar-b" id="bb-new">New room</button></div>
   <p class="ar-legend">Ring = vaccinated · dashed = no record · plain = not vaccinated · red = infected · cloud = haze (lingers; the shield can't block it) · arc = shield</p>
   <div class="ar-live" id="bb-live" aria-live="polite"></div><div class="ar-end" id="bb-end" hidden></div>
   <p class="ar-cap">Teaching toy. Not a forecast. Chain spread, not R0.</p>`;
  const cv=$('#bb-canvas'),cx=cv.getContext('2d'),say=t=>{$('#bb-live').textContent=t;};
  function start(fresh){if(fresh)seed=A.newSeed();s=prev=newGame({coverage:cov,ve:VE,seed});acc=0;dose=null;$('#bb-end').hidden=true;
    host.querySelectorAll('[data-bcov]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.bcov/100===cov));draw(1);say('New room. Shield the infant.');}
  function input(){let d=null;if(dose&&performance.now()-dose.t<=100)d=dose.k;dose=null;return{turn:keys.r-keys.l,target:keys.r-keys.l?null:target,dose:d};}
  function tick(){prev=s;s=step(s,input());const e=s.events.map(x=>x[0]);
    if(e.includes('infected'))say('Someone was infected.');if(e.includes('doseActive'))say('Ring dose took effect.');if(s.over)end();}
  const P2=(x,y)=>[560+x*540,560+y*540];
  function draw(a){const V=view(s),Q=view(prev),lerp=(u,v)=>u+(v-u)*a;cx.clearRect(0,0,1120,1120);
    cx.lineWidth=4;cx.strokeStyle='#555';cx.beginPath();cx.arc(560,560,540,0,TAU);cx.stroke();
    for(const h of V.haze){const[x,y]=P2(h.x,h.y);cx.fillStyle='rgba(120,120,120,.28)';cx.beginPath();cx.arc(x,y,SIM.hazeR*540,0,TAU);cx.fill();}
    V.dots.forEach((d,i)=>{const o=Q.dots[i]||d,[x,y]=P2(lerp(o.x,d.x),lerp(o.y,d.y));cx.beginPath();cx.arc(x,y,SIM.dotR*540,0,TAU);
      cx.fillStyle=d.inf?'#c62828':'#fff';cx.fill();cx.setLineDash(d.label==='no record'?[6,5]:[]);cx.lineWidth=d.label==='vaccinated'?7:2.5;cx.strokeStyle=d.dosed?'#1565c0':'#222';cx.stroke();cx.setLineDash([]);});
    V.clusters.forEach(c=>{if(!c.pending)return;const m=V.dots.filter(d=>d.k===c.k),x=m.reduce((u,d)=>u+d.x,0)/m.length,y=m.reduce((u,d)=>u+d.y,0)/m.length,[X,Y]=P2(x,y);
      cx.strokeStyle='#1565c0';cx.lineWidth=5;cx.beginPath();cx.arc(X,Y,95,-Math.PI/2,-Math.PI/2+TAU*(1-(c.pending.at-s.tick)/SIM.doseDelay));cx.stroke();});
    for(const p of V.particles){const o=Q.particles.find(q=>q.id===p.id)||p,[x,y]=P2(lerp(o.x,p.x),lerp(o.y,p.y));
      cx.strokeStyle='rgba(198,40,40,.35)';cx.lineWidth=3;cx.beginPath();cx.moveTo(x,y);cx.lineTo(x+p.vx*540*8,y+p.vy*540*8);cx.stroke();
      cx.fillStyle='#c62828';cx.beginPath();cx.arc(x,y,9,0,TAU);cx.fill();}
    const th=Q.theta+wrap(V.theta-Q.theta)*a;cx.strokeStyle='#1b1b1b';cx.lineWidth=14;cx.lineCap='round';cx.beginPath();cx.arc(560,560,SIM.Rs*540,th-V.arc/2,th+V.arc/2);cx.stroke();
    cx.font='64px sans-serif';cx.textAlign='center';cx.textBaseline='middle';cx.fillText('👶',560,562);
    $('#bb-time').textContent=(s.tick*DT).toFixed(1)+' s';$('#bb-inf').textContent=s.infections;$('#bb-doses').textContent=s.doses;cv.dataset.tick=s.tick;cv.dataset.angle=s.theta;}
  function end(){cancelAnimationFrame(raf);raf=0;const f=A.fact(F,'air_hang_time'),e=$('#bb-end');e.hidden=false;
    e.innerHTML=`<b>${s.over==='win'?'The infant stayed well this round':s.lostBy==='crowd'?'Too many people in the room were infected':'The infant was infected'}</b> · ${(s.tick*DT).toFixed(1)} s · infections ${s.infections}
      ${f?`<p>Measles in the air: ${f.value}. The ${f.text}.</p>`:''}<button type="button" class="ar-b" id="bb-again">Retry same room</button>`;$('#bb-again').onclick=()=>{start(false);run();};say(e.textContent);}
  const visible=()=>!document.hidden&&cv.offsetParent!==null&&!host.closest('[hidden]');
  function loop(now){raf=requestAnimationFrame(loop);if(!visible()){last=now;return;}acc+=Math.min(.25,(now-(last||now))/1000);last=now;
    let n=0;while(acc>=DT&&n++<5&&!s.over){tick();acc-=DT;}if(n>=5)acc=0;draw(Math.min(1,acc/DT));}
  function run(){if(RM||raf)return;last=0;raf=requestAnimationFrame(loop);}
  const stepN=k=>{for(let i=0;i<k&&!s.over;i++)tick();prev=s;draw(1);};
  const toAngle=e=>{const r=cv.getBoundingClientRect();return Math.atan2(e.clientY-r.top-r.height/2,e.clientX-r.left-r.width/2);};
  cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);const r=cv.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*2-1,y=(e.clientY-r.top)/r.height*2-1,V=view(s);
    const hit=V.dots.find(d=>Math.hypot(d.x-x,d.y-y)<0.12);if(hit){dose={k:hit.k,t:performance.now()};if(RM)stepN(1);}else target=toAngle(e);});
  cv.addEventListener('pointermove',e=>{if(e.buttons)target=toAngle(e);});
  cv.addEventListener('keydown',e=>{const k=e.key.toLowerCase();if(k==='arrowleft'||k==='a'){keys.l=1;e.preventDefault();}if(k==='arrowright'||k==='d'){keys.r=1;e.preventDefault();}
    if(/^[1-4]$/.test(k)){dose={k:+k-1,t:performance.now()};if(RM)stepN(1);}
    if(k===' '){e.preventDefault();if(RM)stepN(15);}if(RM&&(keys.l||keys.r)){stepN(15);keys.l=keys.r=0;}});
  cv.addEventListener('keyup',e=>{const k=e.key.toLowerCase();if(k==='arrowleft'||k==='a')keys.l=0;if(k==='arrowright'||k==='d')keys.r=0;});
  addEventListener('blur',()=>{keys.l=keys.r=0;});
  host.querySelectorAll('[data-bcov]').forEach(b=>b.onclick=()=>{cov=+b.dataset.bcov/100;start(true);run();});
  $('#bb-retry').onclick=()=>{start(false);run();};$('#bb-new').onclick=()=>{start(true);run();};if(RM)$('#bb-step').onclick=()=>stepN(15);
  start(false);run();}
document.readyState==='loading'?document.addEventListener('DOMContentLoaded',ui):ui();
try{if(new URLSearchParams(location.search).get('game')==='bounce')setTimeout(()=>{const t=document.getElementById('t-bounce');t&&t.click();},0);}catch(e){}
})(typeof window!=='undefined'?window:globalThis);

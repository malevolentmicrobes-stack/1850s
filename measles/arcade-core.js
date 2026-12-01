/* Arcade core (Trace + Bounce Back). Shared, pure, no DOM at load.
   - ev(): event-keyed randomness. Used ONLY for transmission events (exposure, conversion, spread, vaccine miss, import)
     and for layout (type 'layout'). Never for input or physics.
   - readFacts(): the embedded facts copy (#facts-inline), the same bytes as measles_facts.json. No fetch.
   - fact(): a fact may appear in a game only if status is ok and it has no verify flag. Otherwise null (show no claim). */
'use strict';
(function(root){
function strHash(s){let h=2166136261>>>0;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h;}
function mix(h,v){h^=(v|0)>>>0;h=Math.imul(h^(h>>>16),0x85ebca6b)>>>0;h=Math.imul(h^(h>>>13),0xc2b2ae35)>>>0;return(h^(h>>>16))>>>0;}
/* hash(seed, eventType, src, tgt, turn) → [0,1). Same inputs → same number, whatever happened before. */
function ev(seed,type,src=0,tgt=0,turn=0){let h=mix(strHash(type),seed);h=mix(h,src+1);h=mix(h,tgt+7);h=mix(h,turn+13);
  let a=h+0x6D2B79F5|0,t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;}
function readFacts(doc){const el=doc&&doc.getElementById('facts-inline');if(!el)throw new Error('facts block missing');return JSON.parse(el.textContent).facts;}
function fact(F,k){const f=F&&F[k];return f&&f.status==='ok'&&!f.verify?f:null;}
/* Coverage presets: value from its fact key where one exists; 97 is a scenario (labelled). */
function presets(F){const samoa=+((F.samoa.value.match(/→\s*([\d.]+)%/)||[])[1]),mcv1=+((F.global2023.value.match(/MCV1\s*([\d.]+)%/)||[])[1]);
  return[{v:samoa,key:'samoa'},{v:mcv1,key:'global2023'},{v:Math.round(F.us_k_coverage.num*1000)/10,key:'us_k_coverage'},{v:97,key:null}];}
const seedFromURL=()=>{try{const s=new URLSearchParams(location.search).get('seed');return s!==null&&s!==''?(+s>>>0):null;}catch(e){return null;}};
const newSeed=()=>(Math.random()*4294967296)>>>0;
const best={get:k=>{try{return JSON.parse(localStorage.getItem('arcade-best-'+k))}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem('arcade-best-'+k,JSON.stringify(v))}catch(e){}}};
const api={ev,readFacts,fact,presets,seedFromURL,newSeed,best,strHash};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Arcade=api;
})(typeof window!=='undefined'?window:globalThis);

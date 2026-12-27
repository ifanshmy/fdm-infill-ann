const C=require('./core.js'),assert=require('assert');
const only=process.argv[2]?process.argv[2].split(','):Object.keys(C.P), dens=(process.argv[3]||'40').split(',').map(Number);
for(const id of only) for(const d of dens){ if(d===100&&!C.P[id].full) continue;
  const L=C.infill(id,d,24,30,C.P[id].k===1?1:12), got=C.density(id==='lightning'?[L[L.length-1]]:L,24,30)*100;
  const t=Date.now(), {lat,f}=C.simulate(id,d,20,30,11), ms=Date.now()-t;
  console.log(id.padEnd(14),String(d).padStart(3),'dens',got.toFixed(1),'nodes',lat.X.length,'el',f.M,'steps',f.steps,'its',f.its,'E',f.E.toFixed(3),'peak',f.peak.toFixed(3),'first/end',(f.snaps[0].e/f.end).toFixed(2),ms+'ms');
  // honeycomb doubles walls; adaptive, support and lightning thin out by design; +-4 points covers the few lines that fit at low density
  const nom={honeycomb:[1,1.4],adaptivecubic:[.3,1.1],supportcubic:[.15,1.1],honeycomb3d:[.7,1.15],lightning:[.85,1.15]}[id]||[.9,1.1]; assert(got>nom[0]*d-4&&got<nom[1]*d+4,id+' density '+got+' at '+d);
  for(let i=1;i<f.snaps.length;i++) assert(f.snaps[i].k<=f.snaps[i-1].k*1.02+f.E*.01, id+' stiffness rose while breaking');
  assert(f.peak/lat.K/20/30<=.75, id+' stronger than solid'); assert(f.E/lat.K/20<=1.08, id+' stiffer than solid'); assert(Math.abs(f.snaps.at(-1).k)<f.E*.03, id+' did not separate'); assert(ms<20000);
}

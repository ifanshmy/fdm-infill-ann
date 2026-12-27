const C=require('./core.js'),D=require('./data.js');const a=[],b=[];
for(const id of Object.keys(D.PAT)){const L=C.infill(id,40,20,30,C.P[id].rep?6:18,true),s=C.density(L,20,30)*100;a.push(s);b.push(D.PAT[id][6]);console.log(id.padEnd(14),'plastic',s.toFixed(1)+'%','lab mass',D.PAT[id][6],'g')}
const m=x=>x.reduce((p,q)=>p+q)/x.length,A=m(a),B=m(b);let n=0,x=0,y=0;a.forEach((v,i)=>{n+=(v-A)*(b[i]-B);x+=(v-A)**2;y+=(b[i]-B)**2});console.log('correlation with weighed mass r =',(n/Math.sqrt(x*y)).toFixed(2));

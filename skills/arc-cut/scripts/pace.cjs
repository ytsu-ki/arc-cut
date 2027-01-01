'use strict'
// Keep the viewing window independent of the most flattering run of cuts.
const path=require('node:path'),fs=require('node:fs')
const {createCanvas}=require('./scene.cjs')
function pace(p){
 const {shots,words,stop}=p
 const cue=words.find(q=>!q.final)?.a??(shots.length>2?shots[1].start:0)
 const start=Math.max(0,Math.min(cue-6,stop-125)),end=Math.min(stop,start+125)
 const core=shots.filter(q=>q.start<end&&q.stop>start)
 const n=core.length,holds=shots.filter(q=>q.start<stop&&q.stop>cue&&q.n>18)
 const notes=[]
 if(end-start>=100&&n<Math.ceil((end-start)/11))notes.push('Frames '+start+' to '+(end-1)+' contain only '+n+' shot fragments. Remove pauses and zoom reversals. Shorten the film if needed.')
 if(holds.length)notes.push('Check the long holds in shots '+holds.map(q=>(q.s+1)+' at '+q.n+'f').join(', ')+'. Do they crowd out changes of subject?')
 if(p.frames.length-stop>60)notes.push('The closing title lasts over 2.4 seconds. Check whether the shot holds after the viewer finishes reading.')
 if(p.end!==undefined&&shots.filter(q=>q.start<25).length>3)notes.push('The first second has more than three shots. Check that the viewer can recognize the subject.')
 return {range:[start,end],segments:n,holds:holds.map(q=>q.s+1),notes}
}
function marks(q){
 const steps=q.n>30?8:q.n>=8?4:2
 return [...new Set(Array.from({length:steps+1},(_,i)=>q.start+Math.round((q.n-1)*i/steps)))]
}
const round=v=>Math.round(v*1000)/1000
function distance(a,b){
 let v=0
 for(let i=0;i<a.length;i++)v+=Math.abs(a[i]-b[i])
 return v/a.length
}
function scan(p,evidence,frame,c,out){
 const info=pace(p),tests=[],rows=[]
 p.notes.push(...info.notes)
 const small=createCanvas(32,18).getContext('2d')
 for(const q of p.shots){
  if(q.start>=p.stop)break
  const ids=marks(q)
  const samples=ids.map(f=>{
   const v=evidence(f)
   small.drawImage(c,0,0,32,18)
   const raw=small.getImageData(0,0,32,18).data
   const luma=[]
   for(let i=0;i<raw.length;i+=4)luma.push((raw[i]+2*raw[i+1]+raw[i+2])/4)
   const zones=[[0,6],[6,11],[11,17]].map(([a,b])=>v.hits.slice(a,b).filter(u=>u!==null).length)
   const weak=zones.some(n=>n<2)||(zones[0]+zones[1]+zones[2]<13&&(v.coverage<.44||v.contrastRatio<1.06))
   return {f,zones,weak,contrast:v.contrastRatio,coverage:v.coverage,luma}
  })
  const a=samples[0],b=samples.at(-1)
  const middle=samples.slice(1,-1)
  const excursion=Math.max(0,...middle.map(m=>Math.min(distance(a.luma,m.luma),distance(b.luma,m.luma))))
  const returns=q.n>=7&&excursion>23&&distance(a.luma,b.luma)<.54*excursion
  if(returns)for(const m of middle){
   // A busy scene can supply unrelated edges at all 17 sites after the original boundary has disappeared.
   if(m.coverage<.64*Math.min(a.coverage,b.coverage)||m.contrast<.82*Math.min(a.contrast,b.contrast))m.weak=true
  }
  const lost=middle.filter(m=>m.weak)
  const risk=lost.length>0&&(returns||(!a.weak&&!b.weak)||lost.length>=2)
  const row={shot:q.s+1,frames:q.n,returns,excursion:round(excursion),risk,weakFrames:lost.map(m=>m.f),samples:samples.map(({luma,...r})=>r)}
  tests.push(row)
  if(risk||returns||info.holds.includes(q.s+1))rows.push(row)
 }
 const drift=tests.filter(q=>q.risk).map(q=>q.shot),repeats=tests.filter(q=>q.returns).map(q=>q.shot)
 if(drift.length)p.notes.push('Check the arc within shots '+drift.join(', ')+'. Inspect the middle frames in flow.')
 if(repeats.length)p.notes.push('The first and last frames look alike despite a large change in shots '+repeats.join(', ')+'. Check for a zoom reversal.')
 for(let i=0;i<rows.length;i+=10){
  const set=rows.slice(i,i+10),o=createCanvas(1210,set.length*163),g=o.getContext('2d')
  g.fillStyle='#171716';g.fillRect(0,0,o.width,o.height)
  g.font='13px sans-serif'
  set.forEach((r,j)=>{
   const top=j*163
   for(let k=0;k<5;k++){
    const m=r.samples[Math.round((r.samples.length-1)*k/4)]
    frame(m.f);g.drawImage(c,k*242,top,240,135)
    g.fillStyle=m.weak?'#ffa170':'#ebe6d9'
    g.fillText((k?'':'#'+r.shot+'   ')+'F'+m.f+'   '+m.zones.join('/')+(k===4&&r.returns?'   RETURN':''),k*242+3,top+153)
   }
  })
  fs.writeFileSync(path.join(out,'flow-'+(1+i/10)+'.jpg'),o.toBuffer('image/jpeg',94),{flag:'wx'})
 }
 return {...info,drift,returns:repeats,tests}
}
module.exports={pace,marks,scan}

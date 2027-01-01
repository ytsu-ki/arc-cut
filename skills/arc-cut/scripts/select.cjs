'use strict'
// A small, type-free pass of the actual artwork. Differences are triage, never a quality score.
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path')
const {createCanvas,ok}=require('./scene.cjs')
const W=384,H=216,N=W*H*4
const delta=(x,y)=>x.reduce((sum,a,i)=>sum+Math.abs(a-y[i]),0)/x.length
const round=x=>+x.toFixed(2)
function describe(b,sag){
 const l=(x,y)=>{let i=(y*W+x)*4;return (b[i]*3+b[i+1]*6+b[i+2])*.1}
 const blocks=[],strip=[]
 let detail=0,calm=0
 for(let y=0;y<H;y+=12)for(let x=0;x<W;x+=12){
  let avg=0,energy=0
  for(let i=0;i<12;i+=2)for(let j=0;j<12;j+=2){const k=l(x+i,y+j);avg+=k;energy+=k*k}
  if(energy/36-(avg/36)**2<196)calm++
  blocks.push(avg/36)
 }
 // Sample below each point of the shared arc. Small and broad features are kept separate.
 for(let k=0;k<3;k++){
  let sum=0,hi=0,lo=0,n=0
  for(let x=50;x<334;x+=2){
   const top=Math.round(H*(.496+sag*((x/W-.5)/.38)**2))
   for(let y=top+4+17*k;y<top+21+17*k;y+=2){
    const m=l(x,y)
    sum+=m;hi+=Math.abs(m-l(x+1,y))+Math.abs(m-l(x,y-1))
    lo+=Math.abs(m-l(x+6,y))+Math.abs(m-l(x,y-6));n++
   }
  }
  strip.push(sum/n,hi/n,lo/n);detail+=hi/n
 }
 return {blocks,strip,detail:detail/6,quiet:round(calm/blocks.length)}
}
module.exports=function(p,tmp,out){
 const mids=p.shots.map(q=>q.start+Math.floor(q.n/2))
 const first=[0,4,8,12,17,24].map(i=>Math.min(i,p.frames.length-1))
 const last=p.end??p.frames.length-1
 const frames=[...new Set([...mids,...first,p.cover,last,...p.shots.filter(q=>q.kind!=='photo'&&q.start<p.stop).flatMap(q=>[q.start,q.stop-1])])].sort((a,b)=>a-b)
 fs.writeFileSync(path.join(tmp,'queue'),frames.map(f=>p.plates.get(f)).join('\n')+'\n')
 const {status,stdout,stderr}=cp.spawnSync('./plate',[String(W)],{cwd:tmp,maxBuffer:N*(frames.length+1)})
 ok(status===0&&stdout.length===N*frames.length,'Could not sample the frames without text. '+String(stderr))
 const images=new Map(frames.map((f,i)=>{
  const b=stdout.subarray(i*N,i*N+N)
  return [f,{b,...describe(b,p.sag)}]
 }))
 const get=f=>images.get(f),gap=(a,b)=>delta(get(a).blocks,get(b).blocks)
 // Measure the type-free backgrounds only. Busy grain can also lower this indicator.
 const quiet={first:get(0).quiet}
 if(p.end!==undefined){
  quiet.title=get(last).quiet
  if(quiet.first<.52)p.notes.push('The opening frame is busy. Check whether the arc stands out in a thumbnail.')
  if(quiet.title<.65)p.notes.push('Details compete with the title. Remove a second subject or a bright spot.')
 }
 const surface=require('./surface.cjs')
 const competing=p.end!==undefined?surface.title(get(last).b):null
 if(competing?.contrast>13)p.notes.push('The closing frame still has strong detail without the title. Check for distracting borders, patterns or highlights.')
 const mark=p.cover
 const same=f=>p.end!==undefined&&(f>=p.stop||gap(f,last)<13)
 const clean=mids.filter(f=>!same(f)&&f<p.stop)
 // Prefer a distinct mid-film plate over a second copy of the title composition.
 const score=f=>Math.min(gap(f,last),gap(f,0),80)*.29+Math.min(get(f).detail,15)+Math.min(gap(f,last),45)*.22
 if(same(mark)&&clean.length){
  p.cover=clean.sort((a,b)=>score(b)-score(a))[0]
  p.notes.push('Cover F'+mark+' falls in the ending or resembles it. Switched to F'+p.cover+'. Check the gallery and override if needed.')
 }else if(same(mark))p.notes.push('Choose a cover from the main sequence that differs from the closing title.')
 p.clean=p.plates.get(p.cover)
 // Repeated ground and silhouette are also a cue: a tapering stroke can masquerade as several materials.
 const alike=(a,b)=>{
  const d=gap(a,b),x=get(a),y=get(b)
  const ground=delta(x.blocks.slice(0,320),y.blocks.slice(0,320))
  // A row of different objects can still read as one dark close-up. Compare coarse bands.
  const bands=v=>Array.from({length:6},(_,j)=>v.blocks.slice(j*96,j*96+96).reduce((a,b)=>a+b,0)/96)
  return (d<30&&(delta(x.strip,y.strip)<18||ground<8))||(ground<15&&delta(bands(x),bands(y))<25&&d<48)
 }
 const repeated=[]
 for(let i=2;i<mids.length&&mids[i]<p.stop;i++){
  const [a,b,c]=mids.slice(i-2,i+1)
  if(alike(a,b)&&alike(b,c)){
   if(repeated.at(-1)?.[1]===i)repeated.at(-1)[1]=i+1
   else repeated.push([i-1,i+1])
  }
 }
 for(const [a,b] of repeated)p.notes.push('Shots '+a+' to '+b+' have similar lighting and framing. Hide the text and check the change in texture and scale.')
 const early=first.map(f=>round(gap(0,f)))

 const frame=createCanvas(W,H),g=frame.getContext('2d'),im=g.createImageData(W,H)
 function draw(ctx,f,x,y,w){
  im.data.set(get(f).b);g.putImageData(im,0,0)
  ctx.drawImage(frame,x,y,w,w*9/16)
 }
 function sheet(w,h){
  const c=createCanvas(w,h),ctx=c.getContext('2d')
  ctx.fillStyle='#161617';ctx.fillRect(0,0,w,h);ctx.fillStyle='#efe9df';ctx.font='13px sans-serif'
  return ctx
 }
 function save(ctx,name){fs.writeFileSync(path.join(out,name+'.jpg'),ctx.canvas.toBuffer('image/jpeg',93),{flag:'wx'})}
 const head=sheet(972,410)
 first.forEach((f,i)=>{
  const x=i%3*324,y=Math.floor(i/3)*205
  draw(head,f,x,y,320);head.fillText('F'+f+'   '+(f/25).toFixed(2)+' s',x+2,y+197)
 })
 save(head,'first')
 for(let k=0;k<mids.length;k+=16){
  const list=mids.slice(k,k+16)
  const ctx=sheet(1168,Math.ceil(list.length/4)*236)
  list.forEach((f,i)=>{
   const x=i%4*292,y=Math.floor(i/4)*236
   draw(ctx,f,x,y,288)
   // Unroll a grayscale strip of the underlying material at the same scale for each shot.
   const a=ctx.createImageData(288,46),b=get(f).b
   for(let u=0;u<288;u++){
    const top=Math.round(H*(.496+p.sag*(((u+48)/W-.5)/.38)**2))
    for(let j=0;j<46;j++){
     const t=((j+top+1)*W+u+48)*4,q=4*(288*j+u)
     a.data[q]=a.data[q+1]=a.data[q+2]=.3*b[t]+.6*b[t+1]+.1*b[t+2];a.data[q+3]=255
    }
   }
   ctx.putImageData(a,x,y+164)
   ctx.fillStyle=same(f)?'#ffb381':'#ede8df'
   ctx.fillText((k+i+1)+'   F'+f+(same(f)?'   /   close to title':''),x+2,y+227)
  })
  save(ctx,'gallery-'+(1+k/16))
 }
 const crops=surface.proof(p,tmp,out,get,mids)
 return {quiet,competing,crops,requested:mark,selected:p.cover,openingFrames:first,changeFromFirst:early,similarRuns:repeated}
}

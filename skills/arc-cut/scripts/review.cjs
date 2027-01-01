'use strict'
// Decode first. Keep the raw image beside every measurement. Edge evidence is not an aesthetic score.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process')
const {createCanvas,ok,openPhoto}=require('./scene.cjs'),{peak,support}=require('./check.cjs').edgeTests
const num=x=>Math.round(x*1000)/1000
module.exports=async function review(p,movie,out){
 const {shots,sag,ids,checks}=p
 const w=512,h=288,size=w*h*4,box=[0,0,w,h]
 const target=Array.from({length:17},(_,i)=>[w*(.5+.38*(i-8)/8),h*(.496+sag*((i-8)/8)**2)])
 // FFmpeg's expression parser has a depth limit on long chains of additions.
 const group=a=>a.length<=12?a.join('+'):Array.from({length:Math.ceil(a.length/12)},(_,i)=>'('+a.slice(i*12,i*12+12).join('+')+')')
 let terms=checks.map(f=>'eq(n\\,'+ids.indexOf(f)+')')
 while(Array.isArray(terms))terms=group(terms)
 const filter=checks.length===ids.length?'1':terms
 const {status,stdout:raw,stderr}=cp.spawnSync('ffmpeg',['-nostdin','-v','error','-xerror','-i',movie,'-vf','select='+filter+',scale=512:288:in_color_matrix=bt709:flags=area','-fps_mode','passthrough','-pix_fmt','rgba','-f','rawvideo','-'],{maxBuffer:size*checks.length+65536})
 ok(!status&&raw.length===size*checks.length,String(stderr)||'Could not decode the review frames.')
 const c=createCanvas(w,h),g=c.getContext('2d')
 function frame(f){
  const start=checks.indexOf(f)*size,b=raw.subarray(start,start+size)
  const im=g.createImageData(w,h);im.data.set(b);g.putImageData(im,0,0)
  return b
 }
 function evidence(f) {
  const b=frame(f)
  const hits=target.map((_,i)=>peak(b,w,h,target,i,false,box))
  return {...support(b,w,h,target,false,box),hits:hits.map(v=>v?num(v[1]/h):null)}
 }
 function sheet(cols,rows,sx,sy){
  const o=createCanvas(cols*(sx+4)+4,rows*(sy+25)+4),ctx=o.getContext('2d')
  ctx.fillStyle='#181716';ctx.fillRect(0,0,o.width,o.height)
  ctx.font='13px "Hiragino Sans GB","PingFang SC",sans-serif'
  return {place(f,i,caption,mark=false){
   const x=4+(i%cols)*(sx+4),y=4+Math.floor(i/cols)*(sy+25)
   frame(f)
   ctx.drawImage(c,x,y,sx,sy);ctx.fillStyle='#ece8df'
   ctx.fillText(caption,x+2,y+sy+17,sx-4)
   if(!mark)return
   const result=evidence(f)
   for(const [j,[a,r]] of target.entries()){
    ctx.fillStyle='#ff7743';ctx.fillRect(x+a/w*sx-1.5,y+r/h*sy-1.5,3,3)
    if(result.hits[j]!==null){
     ctx.fillStyle='#38ffdd';ctx.fillRect(x+a/w*sx-1.5,y+result.hits[j]*sy-1,3,2)
    }
   }
   return result
  },save(name){fs.writeFileSync(path.join(out,name+'.jpg'),o.toBuffer('image/jpeg',95),{flag:'wx'})}}
 }
 const seq=sheet(3,Math.ceil(shots.length/3),384,216),cuts=[]
 shots.forEach((q,i)=>seq.place(q.start+Math.floor(q.n/2),i,(i+1)+'   F'+q.start+'   '+q.n+'f    '+q.name))
 seq.save('sequence')
 // At thumbnail scale a duplicate opening, generic cover or stray caption is easier to notice.
 const edges=createCanvas(3*388+4,2*241+4),ed=edges.getContext('2d')
 ed.fillStyle='#161514';ed.fillRect(0,0,edges.width,edges.height)
 ed.fillStyle='#f4efe6';ed.font='13px sans-serif'
 const ids2=[0,p.cover,p.end??ids.at(-1),shots[0].stop-1,p.frames[Math.max(0,p.stop-1)].stop-1,ids.at(-1)]
 const names=['Opening','Cover / clean','Title or last','Opening / out','Before title','Last']
 const cover=await openPhoto(path.join(out,'cover.jpg'))
 ids2.forEach((f,i)=>{
  frame(f)
  const x=4+(i%3)*388,y=4+Math.floor(i/3)*241
  ed.drawImage(i===1?cover:c,x,y,384,216)
  ed.fillText(names[i]+'    F'+f,x+3,y+233)
 })
 fs.writeFileSync(path.join(out,'edges.jpg'),edges.toBuffer('image/jpeg',95),{flag:'wx'})
 // Compare what the eye follows against what the search picked. Multiple rims often fool the fit.
 const printFrames=shots.filter(q=>p.words.some(a=>a.a<=q.start&&q.start<a.b))
 for(let k=0;k<printFrames.length;k+=16){
  const group=printFrames.slice(k,k+16),o=createCanvas(3*266,group.length*116),ctx=o.getContext('2d')
  ctx.fillStyle='#191818';ctx.fillRect(0,0,o.width,o.height)
  ctx.font='12px sans-serif';ctx.fillStyle='#e6dfdb'
  group.forEach((q,row)=>{
   ;[q.start,q.start+Math.floor(q.n/2),q.stop-1].forEach((f,i)=>{
    frame(f)
    const x=i*266+3,y=row*116
    ctx.drawImage(c,126,71,260,96,x,y,260,96)
    ctx.fillText((q.s+1)+'    F'+f,x+2,y+110)
   })
  })
  fs.writeFileSync(path.join(out,'ink-'+(k/16+1)+'.jpg'),o.toBuffer('image/jpeg',96),{flag:'wx'})
 }
 let page
 for(let i=1;i<shots.length;i++){
  const j=(i-1)%12
  if(!j)page=sheet(3,Math.min(12,shots.length-i),384,216)
  const f=shots[i].start
  page.place(f-1,j*3,i+'   F'+(f-1))
  page.place(f,j*3+1,(i+1)+'   F'+f)
  const left=evidence(f-1)
  const right=page.place(f,j*3+2,'F'+f+'   /   apex + shoulders',true)
  const gaps=left.hits.flatMap((y,k)=>y!==null&&right.hits[k]!==null?[Math.abs(y-right.hits[k])]:[]).sort((a,b)=>a-b)
  const median=gaps.length?num(gaps[Math.floor(gaps.length/2)]):null
  // Inliers on only one side cannot certify the arch. Score each section of the seam.
  const zones=[[0,6],[6,11],[11,17]].map(([l,r])=>left.hits.slice(l,r).filter((v,j)=>
    v!==null&&right.hits[l+j]!==null&&Math.abs(v-right.hits[l+j])<=.017).length)
  const missing=['left side','peak','right side'].filter((_,i)=>!zones[i])
  const flanks=[Math.max(shots[i-1].start,f-2),Math.min(shots[i].stop-1,f+1)]
  const adjacent=flanks.map(v=>evidence(v).hits.filter(y=>y!==null).length)
  const blink=Math.min(...adjacent)<6&&gaps.length>=11
  const lost=blink||gaps.length<7||median>.017||!zones[1]||missing.length>1||
    [left,right].some(a=>a.coverage<.49&&a.contrastRatio<.95)
  const review=lost||missing.length>0||gaps.length<11||median>.015||
    [left,right].some(a=>a.coverage<.56||a.contrastRatio<1.2)
  const rank=f>=p.stop?'title':lost?'repair':review?'inspect':'aligned'
  const reason=blink?'edge missing in a nearby frame':missing.length?'no match at the '+missing.join(', '):gaps.length<7?'short shared edge':median>.017?'jump in edge height':'strong texture or weak outline'
  if(rank==='repair')p.notes.push('Review F'+(f-1)+' to F'+f+' '+reason+'. Left/peak/right '+zones.join('/'))
  cuts.push({f,left,right,matched:gaps.length,medianGapH:median,zones,adjacent,rank,review})
  if(j===11||i===shots.length-1)page.save('cuts-'+(1+Math.floor((i-1)/12)))
 }
 // Alternating broad strips expose a kink without placing a guide over the actual image.
 const flags=cuts.filter(v=>v.rank==='repair'||v.rank==='inspect')
 for(let k=0;k<flags.length;k+=12){
  const rows=flags.slice(k,k+12),m=createCanvas(976,rows.length*145),t=m.getContext('2d')
  t.fillStyle='#181818';t.fillRect(0,0,m.width,m.height);t.font='13px sans-serif'
  rows.forEach(({f,zones,rank},j)=>{
   const y=j*145
   t.fillStyle=rank==='repair'?'#ffad7a':'#e4e0db'
   t.fillText('F'+(f-1)+' / '+f+'    '+rank+'     L  '+zones[0]+'/6    C  '+zones[1]+'/5    R  '+zones[2]+'/6',6,y+17)
   for(let side=0;side<2;side++){
    frame(f-1+side)
    t.drawImage(c,0,60,512,186,4+side*324,y+23,320,116)
    for(let u=side;u<10;u+=2)t.drawImage(c,u*51.2,60,51.2,186,652+u*32,y+23,32,116)
   }
  })
  fs.writeFileSync(path.join(out,'joins-'+(k/12+1)+'.jpg'),m.toBuffer('image/jpeg',95),{flag:'wx'})
 }
 const repair=flags.filter(v=>v.rank==='repair').map(v=>v.f)
 const pacing=require('./pace.cjs').scan(p,evidence,frame,c,out)
 return {checked:checks,repair,cuts,pacing}
}

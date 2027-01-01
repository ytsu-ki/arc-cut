'use strict'
const {createCanvas,ok}=require('./scene.cjs')
const {dist}=require('./match.cjs')
const path=require('node:path'), fs=require('node:fs'), {spawnSync}=require('node:child_process')
const round=x=>Math.round(x*1000)/1000
const quant=(a,q)=>a.length?[...a].sort((x,y)=>x-y)[Math.ceil(q*a.length)-1]:null
const write=(folder,name,c)=>fs.writeFileSync(path.join(folder,name+'.jpg'),c.toBuffer('image/jpeg',96),{flag:'wx'})
// Search for visible edges along the normal, averaging over a short tangent strip.
// A marked point on flat paint is not evidence. No guide lines are drawn until after sampling.
function peak(rgba,w,h,marks,i,closed,box){
  const [x,y]=marks[i],n=marks.length,D=Math.min(w,h),reach=Math.max(3,Math.round(.022*D))
  const left=marks[i-1]||(closed?marks[n-1]:marks[i]),right=marks[i+1]||(closed?marks[0]:marks[i])
  const len=dist(left,right)
  if(len<1)return null
  const nx=(left[1]-right[1])/len,ny=(right[0]-left[0])/len
  const [bx,by,bw,bh]=box,step=Math.max(1.5,D*.003)
  let best=0,hit=null
  for(let k=-reach;k<=reach;k++){
    const xx=x+nx*k,yy=y+ny*k
    const margin=step*2+1
    if(xx<bx+margin||yy<by+margin||xx>=bx+bw-margin||yy>=by+bh-margin)continue
    let total=0
    for(const u of [-step,0,step]){
      const px=xx-ny*u,py=yy+nx*u
      const a=(Math.round(py-ny*step)*w+Math.round(px-nx*step))*4,b=(Math.round(py+ny*step)*w+Math.round(px+nx*step))*4
      total+=Math.hypot(rgba[a]-rgba[b],rgba[a+1]-rgba[b+1],rgba[a+2]-rgba[b+2])/Math.sqrt(3)
    }
    const strength=total/3,score=Math.min(95,strength)/(1+(k/(D*.008))**2)
    if(strength>=16&&score>best){best=score;hit=[xx,yy]}
  }
  return hit
}
// Follow the annotated curve between landmarks. Compare persistent, oriented
// contrast on the curve with parallel strips so brickwork is not a false rim.
function support(rgba,w,h,marks,closed,box){
  const D=Math.min(w,h),r=Math.max(1.45,D*.0038),n=marks.length
  const point=k=>marks[closed?(k+n)%n:Math.max(0,Math.min(n-1,k))]
  const [x0,y0,bw,bh]=box
  const samples=[]
  for(let j=0;j<(closed?n:n-1);j++){
    const A=point(j-1),B=point(j),C=point(j+1),E=point(j+2)
    const steps=Math.max(3,Math.round(dist(B,C)/(D*.012)))
    for(let i=0;i<steps;i++){
      const t=(i+.5)/steps,mid=[],v=[]
      for(let d=0;d<2;d++){
        const a=A[d],b=B[d],c=C[d],e=E[d]
        const l=.5*(c-a),m=a-2.5*b+2*c-.5*e,k=.5*(e-a)+1.5*(b-c)
        mid.push(b+t*(l+t*(m+t*k)));v.push(l+t*(2*m+3*t*k))
      }
      const len=Math.hypot(...v)
      if(len<.1)continue
      const nx=-v[1]/len,ny=v[0]/len
      function energy(offset){
        let best=0
        for(let d=-.011*D;d<=.011*D+.1;d+=Math.max(1,r*.65)){
          const x=mid[0]+nx*(offset*D+d),y=mid[1]+ny*(offset*D+d)
          if(x<x0+4*r||x>=x0+bw-4*r||y<y0+4*r||y>=y0+bh-4*r)continue
          let R=0,G=0,B=0
          for(let z=-3;z<=3;z++){
            const a=4*(Math.round(x-ny*z*r-nx*r)+Math.round(y+nx*z*r-ny*r)*w)
            const b=4*(Math.round(x-ny*z*r+nx*r)+Math.round(y+nx*z*r+ny*r)*w)
            R+=rgba[a]-rgba[b];G+=rgba[a+1]-rgba[b+1];B+=rgba[a+2]-rgba[b+2]
          }
          best=Math.max(best,Math.min(110,Math.hypot(R,G,B)/12.124))
        }
        return best
      }
      const near=energy(0),off=(energy(-.042)+energy(.042)+energy(-.071)+energy(.071))/4
      samples.push([near,off])
    }
  }
  const avg=k=>samples.reduce((sum,p)=>sum+p[k],0)/Math.max(1,samples.length)
  return {coverage:round(samples.filter(([v])=>v>=18).length/Math.max(1,samples.length)),contrastRatio:round(avg(0)/Math.max(8,avg(1)))}
}

function check(plan,e,folder,movie,sparse=false){
  const [W,H]=plan.size,K=Math.min(1,1152/Math.max(W,H)),w=2*Math.round(W*K/2),h=2*Math.round(H*K/2)
  const short=Math.min(w,h),scale=([x,y])=>[x*w/W,y*h/H],box=[...scale(e.window),...scale(e.window.slice(2))]
  const ids=e.cuts.flatMap(n=>[n-1,n])
  let raw
  if(movie){
    const sel=(sparse?ids.map((_,j)=>j):ids).map(i=>'eq(n\\,'+i+')').join('+')
    const r=spawnSync('ffmpeg',['-nostdin','-v','error','-xerror','-i',movie,'-vf','select='+sel+',scale='+w+':'+h+':flags=lanczos','-fps_mode','passthrough','-pix_fmt','rgba','-f','rawvideo','-'],{maxBuffer:w*h*4*ids.length+65536})
    ok(!r.status&&!r.error&&r.stdout.length===w*h*4*ids.length,'Could not decode the cut frames. '+String(r.stderr||r.error||''))
    raw=r.stdout
  }
  const cw=W>H?372:256,ch=Math.round(cw*H/W)
  const page=createCanvas(3*(cw+4)+4,(ch+30)*e.cuts.length+4),g=page.getContext('2d')
  g.fillStyle='#161819';g.fillRect(0,0,page.width,page.height);g.imageSmoothingQuality='high'
  const read=(i,j)=>{
    const pose=e.pose(i),marks=pose.marks.map(scale),goal=pose.goal.map(scale)
    const c=createCanvas(w,h),ctx=c.getContext('2d')
    if(raw){
      const size=w*h*4,d=ctx.createImageData(w,h)
      d.data.set(raw.subarray(j*size,(j+1)*size));ctx.putImageData(d,0,0)
    }else e.paint(c,i,true)
    const rgba=ctx.getImageData(0,0,w,h).data
    const found=marks.map((_,k)=>peak(rgba,w,h,marks,k,false,box))
    return {marks,goal,found,c,name:pose.s.subject,support:support(rgba,w,h,marks,false,box)}
  }
  const pairs=e.cuts.map((cut,j)=>{
    const a=read(cut-1,j*2),b=read(cut,j*2+1),u=a.marks.length
    const delta=a.marks.map((p,i)=>dist(p,b.marks[i])/short)
    const drift=[a,b].flatMap(side=>side.marks.map((p,i)=>dist(p,side.goal[i])/short))
    const gaps=a.found.flatMap((p,i)=>p&&b.found[i]?[dist(p,b.found[i])/short]:[])
    const rms=Math.sqrt(delta.reduce((v,x)=>v+x*x,0)/u)
    const reasons=[]
    const measure=require('./arc.cjs')
    const arcs=[a,b].map(side=>measure.shape(side.found.filter(Boolean),w,h))
    const reason=measure.compare(...arcs,e.guide)
    if(reason)reasons.push(reason)
    for(const frame of [a,b]){
      if(frame.support.coverage<.70||frame.support.contrastRatio<1.5)
        reasons.push(frame.name+' has no clear continuous outline. Sample the real edge or replace the photo.')
    }
    if(Math.max(...drift)>.032||Math.max(...delta)>.028||rms>.015)reasons.push('The outlines miss each other. Check the sample points, span and crop.')
    if(gaps.length<Math.max(3,Math.ceil(u*.7)))reasons.push('Too little of the edge is visible. Check the original or replace the shot.')
    if(gaps.length&&(quant(gaps,.5)>.012||quant(gaps,.9)>.025))reasons.push('The edge jumps. Mark the outline again or change the crop.')
    if(!movie&&!reasons.length){
      const [left,right]=arcs
      const ratio=left.bend/right.bend
      const caution=[]
      if(Math.abs(ratio-1)>.105)caution.push((ratio>1?a:b).name+' curves more sharply. Sample a narrower section or choose another photo')
      if(gaps.length<.85*u||Math.min(left.span,right.span)<.63)caution.push('The ends of the arc have little margin. Check for gaps and low contrast')
      if(Math.abs(left.apexY-right.apexY)>.01)caution.push('The peak is near the tolerance limit. Inspect the main edge')
      if(caution.length)e.notes.add('F'+cut+' may have shifted after encoding. '+caution.join('. '))
    }
    const y=4+j*(ch+30)
    for(const [i,k] of [a,b].entries())g.drawImage(k.c,4+i*(cw+4),y,cw,ch)
    const x=4+2*(cw+4);g.drawImage(a.c,x,y,cw,ch);g.globalAlpha=.5;g.drawImage(b.c,x,y,cw,ch);g.globalAlpha=1
    for(const [i,side] of [a,b].entries()){
      g.strokeStyle=i?'#fb6340':'#28efed';g.lineWidth=1.7
      side.found.forEach(p=>{if(!p)return;g.beginPath();g.arc(x+p[0]*cw/w,y+p[1]*ch/h,i?2:4,0,Math.PI*2);g.stroke()})
    }
    g.fillStyle=reasons.length?'#ff9a86':'#e9f0ef'
    g.font='14px "PingFang SC","Hiragino Sans GB",sans-serif'
    g.fillText('F'+(cut-1)+'  /  F'+cut+'      '+gaps.length+'/'+u+'     '+(reasons.length?'CHECK':'OK')+'      '+(gaps.length?'median '+round(100*quant(gaps,.5))+'%':'no edge'),8,y+ch+19)
    return {arcs,frames:[cut-1,cut],before:a.name,after:b.name,matched:gaps.length,total:u,support:[a.support,b.support],geometryRMSPercent:round(100*rms),maxTargetErrorPercent:round(100*Math.max(...drift)),medianEdgePercent:gaps.length?round(100*quant(gaps,.5)):null,p90EdgePercent:gaps.length?round(100*quant(gaps,.9)):null,reasons}
  })
  write(folder,sparse?'sample':movie?'cuts':'alignment',page)
  return {guide:e.guide,source:sparse?'sample':movie?'decoded':'clean',analysisSize:[w,h],pairs,ok:pairs.every(o=>!o.reasons.length)}
}
module.exports={check,edgeTests:{peak,support}}

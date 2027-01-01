'use strict'
// Search photos for aligned gradient ridges, then test a fresh crop with the
// actual matcher's edge tests. Suggestions only. No pixels enter the film.
const fs=require('node:fs'),path=require('node:path')
const {createCanvas,openPhoto,loadImage,ok}=require('./scene.cjs')
const {peak,support}=require('./check.cjs').edgeTests
const {shape,compare}=require('./arc.cjs')
const round=v=>+v.toFixed(6)
// A single rim has the same direction of contrast along much of its length.
// A grid, crosswalk or straight roof can pass a set of independent point tests.
function coherent(d,w,atY){
  let good=0,bad=0,power=0
  for(let j=0;j<48;j++){
    let light=0
    for(let t=0;t<5;t++){
      const u=(j+(t+.5)/5)/24-1
      const x=Math.round(w*(.5+.38*u)),y=Math.round(atY(u))
      for(let r=2;r<=5;r++){
        const a=4*((y+r)*w+x),b=4*((y-r)*w+x)
        light+=d[a]+2*d[a+1]+d[a+2]-d[b]-2*d[b+1]-d[b+2]
      }
    }
    light/=80
    if(light>14)good++;if(light< -14)bad++
    power+=Math.max(-90,Math.min(90,light))
  }
  return Math.max(good,bad)>=34&&Math.min(good,bad)<6?Math.abs(power)/48:0
}
// On a narrow vertical strip the integral of the left/right difference
// estimates the slope. A staircase has long flat runs between risers.
function slopes(d,w,atY,h){
  let aligned=[0,0]
  for(const sign of [-1,1])for(let k=0;k<24;k++){
    const u=sign*(.4+.59*k/23),x=Math.round(w*(.5+.38*u)),y=Math.round(atY(u))
    let sx=0,sy=0
    const lum=(x,y)=>{const i=4*(y*w+x);return d[i]+2*d[i+1]+d[i+2]}
    for(let j=-8;j<=8;j++)sx+=lum(x-5,y+j)-lum(x+5,y+j)
    for(let j=-5;j<5;j++)sy+=lum(x+j,y+8)-lum(x+j,y-8)
    const ratio=sx/(sy*2*h*u/.38)
    if(Math.abs(sy)>480&&ratio>.3&&ratio<1.9)aligned[(sign+1)/2]++
  }
  return Math.min(...aligned)
}
// Compare the photographed ridge with two straight segments meeting at
// a corner. The broad search is independent of the requested curvature.
function corner(d,w,atY){
  const points=[]
  const V=(x,y)=>{const p=(y*w+x)*4;return d[p]+2*d[p+1]+d[p+2]}
  for(let j=-24;j<=24;j++){
    const u=j/24,x=Math.round(w*(.5+.38*u)),y=Math.round(atY(u))
    let best=0,line
    for(let t=-14;t<=14;t++){
      let c=0
      for(let i=-3;i<=3;i++)c+=V(x+i,y+t-2)-V(x+i,y+t+2)
      const score=Math.abs(c)/(1+.006*t*t)
      if(score>best){best=score;line=y+t}
    }
    if(best>450)points.push([u,line])
  }
  if(points.length<32)return false
  const error=p=>{
    if(p.length<8)return Infinity
    const x=p.reduce((a,v)=>a+v[0],0)/p.length,y=p.reduce((a,v)=>a+v[1],0)/p.length
    const slope=p.reduce((a,v)=>a+(v[0]-x)*(v[1]-y),0)/p.reduce((a,v)=>a+(v[0]-x)**2,0)
    return p.reduce((a,[u,v])=>a+Math.min(5,Math.abs(y+(u-x)*slope-v)),0)
  }
  for(let i=-6;i<=6;i++){
    const a=points.filter(v=>v[0]<i/24),b=points.slice(a.length)
    if((error(a)+error(b))/points.length<1.08)return true
  }
  return false
}

function scan(im,A,h,top){
  const k=Math.min(1,1060/Math.max(im.width,im.height)),w=Math.round(im.width*k),n=Math.round(im.height*k)
  const g=createCanvas(w,n).getContext('2d')
  g.imageSmoothingQuality='high';g.drawImage(im,0,0,w,n)
  const p=g.getImageData(0,0,w,n).data,L=new Uint8Array(w*n)
  const dy=new Int16Array(w*n),dx=new Int16Array(w*n)
  for(let i=0;i<L.length;i++)L[i]=(p[4*i]+2*p[4*i+1]+p[4*i+2])>>2
  for(let i=w*2+2;i<L.length-w*2-2;i++){
    dy[i]=L[i+w]-L[i-w]+L[i+2*w]-L[i-2*w]
    dx[i]=L[i+1]-L[i-1]+L[i+2]-L[i-2]
  }
  const sizes=[],hits=[]
  for(let s=Math.max(58,Math.ceil(162*k));s<=Math.min(w,n*A);s*=1.126){
    const points=[]
    for(let j=1;j<=12;j++)for(const x of [-1,1]){
      const u=x*j/12
      points.push([Math.round(.38*s*u)+w*Math.round(s*h*u*u),2*h*u/.38])
    }
    sizes.push({s,points,r:Math.max(1,Math.round(.0055*s))})
  }
  // Horizontal crest candidates. Require tangent support on *both* shoulders.
  for(let y=6;y<n-6;y++)for(let x=5;x<w-5;x+=2){
    const a=y*w+x,b=Math.abs(dy[a])
    if(b<34||Math.abs(dx[a])>.41*b||b<Math.abs(dy[a-w])||b<=Math.abs(dy[a+w]))continue
    for(const {s,points,r} of sizes){
      if(x<.5*s||w-x<.5*s||y<top*s/A||n-y<(1-top)*s/A)break
      let score=0,left=0,right=0,bad=0,sign=0
      for(let j=0;j<24;j++){
        const [off,m]=points[j]
        let best=0,pos=0
        for(let z=-r;z<=r;z++){
          const q=a+off+w*z,v=Math.abs(dy[q]),err=Math.abs(dx[q]+m*dy[q])
          const zscore=Math.min(160,v)-1.35*err-10*Math.abs(z)/r
          if(zscore>best){best=zscore;pos=dy[q]}
        }
        if(best>=18){score+=best;sign+=Math.sign(pos);if(j%2)right++;else left++}
        else if(++bad>6)break
      }
      if(left>=9&&right>=9&&Math.abs(sign)>=16)
        hits.push({x:x/w,y:y/n,span:s/w,score:(score+28*Math.abs(sign))*s**.12})
    }
  }
  const chosen=[]
  for(const h of hits.sort((a,b)=>b.score-a.score)){
    if(chosen.some(e=>Math.abs(h.x-e.x)<.026*h.span&&Math.abs(h.y-e.y)*n<.009*h.span*w&&Math.abs(h.span/e.span-1)<.10))continue
    chosen.push(h);if(chosen.length===26)break
  }
  return chosen
}
module.exports=async function scout(dir,out,files,ratio='1.25',sag='.075',apex='.43'){
  const A=+ratio,h=+sag,Y=+apex,W=600,H=Math.round(W/A)
  ok(A>=.5&&A<=2.2&&Y>.12&&Y<.76&&h>=.035&&h<=.18&&h*A>.037&&Y+h*A<.94,'Check the aspect ratio, arc height relative to frame width and peak position relative to frame height.')
  ok(files.length&&files.length<=80&&!fs.existsSync(out),'Supply 1 to 80 photos and a new output directory.')
  const points=Array.from({length:17},(_,i)=>[W*(.12+.76*i/16),H*Y+W*h*((i-8)/8)**2])
  const guide=shape(points,W,H),target=points.map(([x,y])=>[round(x/W),round(y/H)])
  const pool=[],fail=[],c=createCanvas(W,H),g=c.getContext('2d')
  g.imageSmoothingQuality='high'
  for(const name of files){
    const f=path.join(dir,name)
    let im
    try{im=await openPhoto(f)}catch(e){fail.push(name);continue}
    const options=[]
    for(const {x,y,span,score} of scan(im,A,h,Y)){
      const sw=span*im.width,sh=sw*H/W,l=x*im.width-.5*sw,t=y*im.height-Y*sh
      g.clearRect(0,0,W,H);g.drawImage(im,l,t,sw,sh,0,0,W,H)
      const d=g.getImageData(0,0,W,H).data,box=[0,0,W,H]
      const energy=coherent(d,W,u=>H*Y+W*h*u*u)
      if(!energy)continue
      const actual=points.map((_,i)=>peak(d,W,H,points,i,false,box))
      const found=actual.filter(Boolean),arc=shape(found,W,H)
      if(found.length<15||compare(arc,guide,guide)||Math.abs(arc.bend/guide.bend-1)>.105)continue
      const check=support(d,W,H,points,false,box)
      if(check.coverage<.78||check.contrastRatio<1.44)continue
      const wings=slopes(d,W,u=>H*Y+W*h*u*u,h)
      if(wings<7||corner(d,W,u=>H*Y+W*h*u*u))continue
      const missed=[],edge=actual.map((pt,i)=>{
        if(!pt)missed.push(i)
        const [u,v]=pt||points[i]
        return [round((l+sw*u/W)/im.width),round((t+sh*v/H)/im.height)]
      })
      const rank=(1+wings/22)*score*Math.sqrt(energy)*check.coverage*Math.min(3,check.contrastRatio)**.46*Math.min(1,sw/700)**.7/(1+70*arc.residual+.18*missed.length)
      options.push({x,y,span,rank,arc,edge,missed,wings,check,sourceWidth:Math.round(sw),
        file:path.relative(out,f),preview:c.toBuffer('image/jpeg',89)})
    }
    if(!options.length)continue
    const mini=createCanvas(130,140),ctx=mini.getContext('2d')
    const scale=Math.min(130/im.width,140/im.height),U=im.width*scale,V=im.height*scale
    ctx.fillStyle='#181b19';ctx.fillRect(0,0,130,140)
    ctx.imageSmoothingQuality='high';ctx.drawImage(im,(130-U)/2,(140-V)/2,U,V)
    const photo=mini.toBuffer('image/jpeg',92)
    const picked=[]
    for(const o of options.sort((a,b)=>b.rank-a.rank)){
      if(picked.some(p=>Math.hypot((p.x-o.x)*im.width,(p.y-o.y)*im.height)<.16*p.sourceWidth))continue
      o.alt=picked.length;o.photo=photo
      o.crop=[(130-U)/2+(o.x-o.span/2)*U,(140-V)/2+o.y*V-Y*o.span*U*H/W,o.span*U,o.span*U*H/W]
      picked.push(o);pool.push(o);if(picked.length===3)break
    }
  }
  fs.mkdirSync(out,{recursive:true})
  const cols=3,cw=254,ch=Math.round(cw*H/W),R=Math.max(ch,140),C=cw+142
  const candidates=pool.sort((a,b)=>a.alt-b.alt||(a.sourceWidth<320)-(b.sourceWidth<320))
  for(let j=0;j<candidates.length;j+=12){
    const page=createCanvas(4+cols*C,4+Math.ceil(Math.min(12,candidates.length-j)/cols)*(R+32)),p=page.getContext('2d')
    p.fillStyle='#161819';p.fillRect(0,0,page.width,page.height);p.fillStyle='#fff';p.font='14px "Hiragino Sans GB","PingFang SC","Noto Sans CJK SC",sans-serif'
    for(const [k,o] of candidates.slice(j,j+12).entries()){
      const u=k%cols*C+4,v=Math.floor(k/cols)*(R+32)+4
      const top=v+Math.floor((R-140)/2),[dx,dy,dw,dh]=o.crop
      p.drawImage(await loadImage(o.photo),u,top,130,140)
      p.strokeStyle='#ffca56';p.lineWidth=1.4;p.strokeRect(u+dx,top+dy,dw,dh)
      p.drawImage(await loadImage(o.preview),u+132,v+Math.floor((R-ch)/2),cw,ch)
      o.id=j+k+1
      p.fillText(o.id+'   '+path.basename(o.file)+'   '+o.sourceWidth+' px'+(o.alt?'   +'+o.alt:''),u+3,v+R+18,C-10)
      delete o.photo;delete o.crop
      delete o.preview;delete o.rank;delete o.span;delete o.x;delete o.y
    }
    fs.writeFileSync(path.join(out,'pool-'+(j/12+1)+'.jpg'),page.toBuffer('image/jpeg',94))
  }
  const n=new Set(candidates.map(o=>o.file)).size
  fs.writeFileSync(path.join(out,'pool.json'),JSON.stringify({ratio:A,target,candidates,fail},null,2))
  console.log(files.length+' photos scanned, '+n+' with possible arcs. Review '+candidates.length+' crops against the originals.'+(fail.length?' Could not decode '+fail.join(' '):''))
}

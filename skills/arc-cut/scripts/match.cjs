'use strict'
const {openPhoto,ok,clamp,vector}=require('./scene.cjs')
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto')
const dist=([x,y],[u,v])=>Math.hypot(x-u,y-v)
const norm=p=>p.every(v=>Number.isFinite(v)&&v>=0&&v<=1)
const rect=r=>vector(r,4)&&norm(r)&&r[2]>0&&r[3]>0&&r[0]+r[2]<=1.00001&&r[1]+r[3]<=1.00001
const smooth=t=>(t=clamp(t),t*t*(3-2*t))
const center=p=>p.reduce(([x,y],[a,b])=>[x+a/p.length,y+b/p.length],[0,0])
function contour(a,w,h,name){
  const pts=a
  ok(Array.isArray(pts)&&pts.length>=7&&pts.length<=64&&pts.every(p=>vector(p,2)&&norm(p)),name+' needs 7 to 64 normalized points in order along the same edge.')
  const p=pts.map(([x,y])=>[x*w,y*h])
  ok(p.every((v,i)=>!p.slice(i+1).some(q=>dist(v,q)<.002*Math.min(w,h))),name+' has duplicate marks. Space them along the outline.')
  return p
}
// Least-squares translation and positive uniform scale. No mirror or shape distortion.
function fit(src,dst){
  const [x,y]=center(src),[u,v]=center(dst)
  let sum=0,sq=0
  src.forEach(([a,b],i)=>{sum+=(a-x)*(dst[i][0]-u)+(b-y)*(dst[i][1]-v);sq+=(a-x)**2+(b-y)**2})
  ok(sum>0&&sq>0,'The outlines run in different directions. Check the order of the points or change photos.')
  return {scale:sum/sq,x,y,u,v}
}
// A single geometric contract for the entire roll. No per-cut target.
async function prepare(plan,root){
 const {size:[w,h],shots,fps}=plan,notes=new Set(),cuts=[],images=new Map()
 const target=contour(plan.target,w,h,'Reference arc'),arc=require('./arc.cjs'),guide=arc.guide(target,w,h)
 ok(Math.abs(guide.apexY-.495)<.023&&Math.abs(guide.apexX-.5)<.02,'Keep the peak near the center of the frame.')
 let n=0
 for(const [j,s] of shots.entries()){
  const file=path.resolve(root,s.file),id=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  if(images.has(id))ok(j===shots.length-1&&images.get(id)===shots[0].img,'Only the first and last shots can share a photo.')
  else images.set(id,await openPhoto(file))
  const pic=s.img=images.get(id)
  s.pts=contour(s.edge,pic.width,pic.height,s.subject)
  ok(s.pts.length===target.length,'Sample count mismatch for '+s.subject)
  const f=s.fit=fit(s.pts,target),placed=s.pts.map(([x,y])=>[f.u+(x-f.x)*f.scale,f.v+(y-f.y)*f.scale])
  const a=arc.shape(placed,w,h,.62)
  ok(!a.reason&&Math.abs(a.bend/guide.bend-1)<.18,s.subject+' '+(a.reason||'does not match the reference arc.'))
  if(j)cuts.push(n)
  s.start=n;n+=s.frames;s.stop=n;s.index=j
  const scale=Math.max(f.scale,w/pic.width,h/pic.height),dw=pic.width*scale,dh=pic.height*scale
  const x=clamp(f.u-f.x*scale,w-dw,0),y=clamp(f.v-f.y*scale,h-dh,0)
  s.pose={s,x,y,dw,dh,dx:0,dy:0,marks:s.pts.map(([u,v])=>[x+u*scale,y+v*scale]),goal:target}
  const [l,t,b,d]=s.box||[.27,.439,.46,.326]
  ok(rect([l,t,b,d]),'The detail lies outside the frame in '+s.subject)
  s.detail={name:s.subject,lo:s.start,hi:s.stop,rect:[(l*w-x)/dw,(t*h-y)/dh,b*w/dw,d*h/dh]}
 }
 plan.duration=n/fps
 const pose=i=>{
   const p=shots.find(s=>s.start<=i&&i<s.stop).pose,s=p.s
   const j=i-s.start
   const lift=s.returning?.214*h*smooth((j-2)/14)*smooth((s.frames-j-1)/22):0
   return {...p,lift,dy:lift/p.dh}
 }
 const e={n,cuts,pose,notes,guide,window:[0,0,w,h]}
 e.paint=require('./camera.cjs')(plan,e)
 return e
}
module.exports={prepare,dist}

'use strict'
// Fit y = a u² + b u + c in a centered, scaled x domain. Require a real
// convex crest with two shoulders. A short local coincidence is insufficient.
const {ok}=require('./scene.cjs')
const rnd=v=>Math.round(v*1e5)/1e5
function shape(points,width,height,minimum=.60){
  const invalid=reason=>({reason})
  const n=points.length
  if(n<5)return invalid('Sample at least five points on the real edge.')
  const first=points[0][0],last=points[n-1][0],span=last-first
  if(span<width*minimum)return invalid('The edge spans too little of the frame. Include both sides.')
  const mat=Array.from({length:3},()=>[0,0,0,0])
  const data=[]
  for(const [i,[x,y]] of points.entries()){
    if(i&&(x<=points[i-1][0]||x-points[i-1][0]>.31*span))return invalid('Space the points evenly along the curve, left to right.')
    const u=2*(x-first)/span-1,v=y/height,k=[u*u,u,1,v]
    data.push([u,v])
    for(let j=0;j<3;j++)for(let t=0;t<4;t++)mat[j][t]+=k[j]*k[t]
  }
  for(let i=0;i<3;i++){
    const pivot=mat[i][i]
    if(Math.abs(pivot)<1e-8)return invalid('The points do not fit a curve.')
    for(let k=i;k<4;k++)mat[i][k]/=pivot
    for(let j=0;j<3;j++)if(j!==i){
      const m=mat[j][i]
      for(let k=i;k<4;k++)mat[j][k]-=m*mat[i][k]
    }
  }
  const [a,b,c]=mat.map(row=>row[3]),u=-b/(2*a),v=c-a*u*u
  if(a<.035||Math.abs(u)>.38)return invalid('Choose a long arch with a clear peak and two descending sides.')
  const residual=Math.max(...data.map(([x,y])=>Math.abs(y-(a*x*x+b*x+c))))
  if(residual>Math.max(.005,a*.13))return invalid('The outline has a corner, a reverse bend or an uneven curve.')
  if(Math.min(data[0][1],data[n-1][1])-v<.021)return invalid('Both sides need to fall farther below the peak.')
  return {span:rnd(span/width),apexX:rnd((first+span*(1+u)/2)/width),apexY:rnd(v),
    sag:rnd(a),bend:rnd(a*(width/span)**2),residual:rnd(residual)}
}
function guide(pts,W,H){
  ok(pts.length>=7,'Mark at least seven points across the peak and both sides.')
  const g=shape(pts,W,H,.66)
  ok(!g.reason,'Invalid reference arc. '+g.reason)
  return g
}
function compare(a,b,ref){
  if(a.reason||b.reason)return a.reason||b.reason
  for(const m of [a,b]){
    if(Math.abs(ref.apexX-m.apexX)>.055||Math.abs(ref.apexY-m.apexY)>.045||Math.abs(m.bend/ref.bend-1)>.22)return 'The cut misses the reference arc. Check its position and curvature.'
  }
  if(Math.abs(a.apexX-b.apexX)>.034||Math.abs(a.apexY-b.apexY)>.014||Math.abs(a.bend/b.bend-1)>.16)return 'The peak or the curvature changes at the cut.'
}
module.exports={guide,shape,compare}

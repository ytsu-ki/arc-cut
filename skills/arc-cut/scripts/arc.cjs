'use strict'
// Fit y = a u² + b u + c in a centered, scaled x domain. Require a real
// convex crest with two shoulders. A short local coincidence is insufficient.
const {ok}=require('./scene.cjs')
const rnd=v=>Math.round(v*1e5)/1e5
function shape(points,width,height,minimum=.60){
  const invalid=reason=>({reason})
  const n=points.length
  if(n<5)return invalid('实边采样不足')
  const first=points[0][0],last=points[n-1][0],span=last-first
  if(span<width*minimum)return invalid('弧线跨度不够，不能只对齐局部')
  const mat=Array.from({length:3},()=>[0,0,0,0])
  const data=[]
  for(const [i,[x,y]] of points.entries()){
    if(i&&(x<=points[i-1][0]||x-points[i-1][0]>.31*span))return invalid('沿弧从左往右均匀取点')
    const u=2*(x-first)/span-1,v=y/height,k=[u*u,u,1,v]
    data.push([u,v])
    for(let j=0;j<3;j++)for(let t=0;t<4;t++)mat[j][t]+=k[j]*k[t]
  }
  for(let i=0;i<3;i++){
    const pivot=mat[i][i]
    if(Math.abs(pivot)<1e-8)return invalid('弧线无法拟合')
    for(let k=i;k<4;k++)mat[i][k]/=pivot
    for(let j=0;j<3;j++)if(j!==i){
      const m=mat[j][i]
      for(let k=i;k<4;k++)mat[j][k]-=m*mat[i][k]
    }
  }
  const [a,b,c]=mat.map(row=>row[3]),u=-b/(2*a),v=c-a*u*u
  if(a<.035||Math.abs(u)>.38)return invalid('需要有明显弧顶、两侧向下展开的长弧')
  const residual=Math.max(...data.map(([x,y])=>Math.abs(y-(a*x*x+b*x+c))))
  if(residual>Math.max(.005,a*.13))return invalid('轮廓出现折角、反弯或偏离平滑弧线')
  if(Math.min(data[0][1],data[n-1][1])-v<.021)return invalid('两翼落差不足')
  return {span:rnd(span/width),apexX:rnd((first+span*(1+u)/2)/width),apexY:rnd(v),
    sag:rnd(a),bend:rnd(a*(width/span)**2),residual:rnd(residual)}
}
function guide(pts,W,H){
  ok(pts.length>=7,'共用弧线需要至少 7 个点，含弧顶、左右两翼')
  const g=shape(pts,W,H,.66)
  ok(!g.reason,'基准弧不成立。'+g.reason)
  return g
}
function compare(a,b,ref){
  if(a.reason||b.reason)return a.reason||b.reason
  for(const m of [a,b]){
    if(Math.abs(ref.apexX-m.apexX)>.055||Math.abs(ref.apexY-m.apexY)>.045||Math.abs(m.bend/ref.bend-1)>.22)return '切点偏离全片基准弧，检查位置和曲率'
  }
  if(Math.abs(a.apexX-b.apexX)>.034||Math.abs(a.apexY-b.apexY)>.014||Math.abs(a.bend/b.bend-1)>.16)return '实拍弧顶或两翼弯曲程度跳变'
}
module.exports={guide,shape,compare}

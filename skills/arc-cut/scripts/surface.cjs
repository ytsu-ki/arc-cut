'use strict'
// Visual checks only. A texture descriptor cannot infer real-world scale or artistic merit.
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path')
const {createCanvas,ok}=require('./scene.cjs')
const W=384,H=216,N=W*H*4
function luma(b,x,y){const i=(y*W+x)*4;return (b[i]+2*b[i+1]+b[i+2])/4}
function center(q,get,sag){
 // Choose one area of change near the arc, discounting uniform exposure changes.
 const a=get(q.start).b,b=get(q.start+Math.floor(q.n/2)).b,c=get(q.stop-1).b
 let best=.5,score=0
 for(const u of [.5,.32,.68,.19,.81]){
  let sum=0
  for(let i=-31;i<=31;i+=2){
   const x=Math.round(W*u)+i,y0=Math.round(H*(.496+sag*((x/W-.5)/.38)**2))
   for(let j=-4;j<29;j+=2){
    const edge=m=>luma(m,x,y0+j)-luma(m,x+2,y0+j+2)
    sum+=Math.abs(edge(a)-edge(b))+Math.abs(edge(b)-edge(c))+.12*Math.abs(edge(b))
   }
  }
  if(sum>score){score=sum;best=u}
 }
 return best
}
function title(b){
 // Look for competing clusters of edges even on a mostly blank background.
 let strongest={contrast:0,x:0,y:0}
 for(let y=0;y<=H-36;y+=12)for(let x=0;x<=W-64;x+=16){
  let sum=0
  for(let j=y+4;j<y+32;j+=2)for(let i=x+4;i<x+60;i+=2){
   const s=luma(b,i,j)
   sum+=Math.abs(4*s-luma(b,i-4,j)-luma(b,i+4,j)-luma(b,i,j-4)-luma(b,i,j+4))
  }
  const contrast=+(sum/(4*14*28)).toFixed(1)
  if(contrast>strongest.contrast)strongest={contrast,x,y}
 }
 return strongest
}
function proof(p,tmp,out,get,mids){
 const shots=p.shots.filter(q=>q.start<p.stop&&q.kind!=='photo')
 const rows=shots.map(q=>({shot:q.s+1,x:center(q,get,p.sag),frames:[q.start,mids[q.s],q.stop-1]}))
 if(!rows.length)return rows
 const sheet=createCanvas(1164,8*244).getContext('2d')
 sheet.font='14px sans-serif'
 for(let k=0;k<rows.length;k+=8){
  const part=rows.slice(k,k+8),queue=part.flatMap(r=>r.frames.map(f=>p.plates.get(f)+' '+r.x))
  fs.writeFileSync(path.join(tmp,'queue'),queue.join('\n')+'\n')
  const {status,stdout,stderr}=cp.spawnSync('./plate',['384','crop'],{cwd:tmp,maxBuffer:N*(queue.length+1)})
  ok(status===0&&stdout.length===N*queue.length,'Could not sample the material detail. '+String(stderr))
  const im=sheet.createImageData(W,H)
  sheet.fillStyle='#171615';sheet.fillRect(0,0,1164,8*244)
  sheet.fillStyle='#e5e2dc'
  part.forEach((r,j)=>r.frames.forEach((f,t)=>{
   const pos=(3*j+t)*N
   im.data.set(stdout.subarray(pos,pos+N))
   sheet.putImageData(im,388*t,244*j)
   sheet.fillText('#'+r.shot+'     F'+f+'      x '+Math.round(100*r.x)+'%     /     1:1',388*t+4,244*j+235)
  }))
  const c=createCanvas(1164,part.length*244)
  c.getContext('2d').drawImage(sheet.canvas,0,0)
  fs.writeFileSync(path.join(out,'surface-'+(1+k/8)+'.jpg'),c.toBuffer('image/jpeg',96),{flag:'wx'})
 }
 return rows
}
module.exports={title,proof}

'use strict'
// Measure the actual ink, not the line box. One growth clock survives all the cuts.
const {createCanvas,GlobalFonts,ok,clamp}=require('./scene.cjs')
const plates=require('./motion.cjs')
const smooth=x=>(x=clamp(x),x*x*(3-2*x))
const lin=Array.from({length:256},(_,i)=>i<=10?i/3294.6:((i/255+.055)/1.055)**2.4)
const round=x=>Math.round(x*1000)/1000
function lettering(plan,engine){
 const {groups,title,credit}=plan
 const measured=new Map()
 function measure(text){
  if(measured.has(text))return measured.get(text)
  const asian=/[\u3000-\u9fff]/.test(text)
  const font=[plan.font,...(asian?['Songti SC','STSong','Noto Serif CJK SC','PingFang SC','Hiragino Sans GB']:['Baskerville','Georgia','Times New Roman','DejaVu Serif'])].find(s=>s&&GlobalFonts.has(s))
  ok(font,'The font is unavailable. Run fonts to list installed families.')
  const face='400 136px "'+font+'"'
  const g=createCanvas(8,8).getContext('2d')
  g.font=face;g.textBaseline='alphabetic'
  const m=g.measureText(text),w=m.actualBoundingBoxLeft+m.actualBoundingBoxRight,h=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent
  ok(w>0&&h>0,'The font returned invalid dimensions.')
  const o={face,w,h,left:m.actualBoundingBoxLeft,desc:m.actualBoundingBoxDescent,font}
  measured.set(text,o);return o
 }
 // Fit the whole sentence once. A narrow word must not hit a local cap
 // halfway through a run, or shrink when it replaces a wider word.
 const endWidth=Math.min(.403,...groups.map(group=>{
   const m=measure(group.text),u=(group.b-groups[0].a)/(groups.at(-1).b-groups[0].a)
   const maxWidth=(.249*9/16)*m.w/m.h
   return .126+(maxWidth-.126)/(.54*u+.46*u*u)
 }))
 if(endWidth<.215)engine.notes.add('This phrase limits how much the text can grow. Regroup the words.')
 const end=Math.max(.215,endWidth)
 const lh=engine.guide.apexY-plan.gap
 return function draw(g,i,s,w,h){
  let text,width,maxH,base=lh,alpha=1,final=s.returning
  if(final){
    if(!title)return
    const j=i-s.start
    text=j<47||!credit?title:credit
    width=credit&&j>=47?.208:.274;maxH=.106
    alpha=smooth((j-5)/10)*smooth((s.frames-9-j)/12)
    if(credit)alpha*=j<47?smooth((47-j)/6):smooth((j-47)/7)
  }else{
    const group=groups.find(t=>t.a<=i&&i<t.b)
    if(!group)return
    text=group.text
    const u=(i-groups[0].a)/(groups.at(-1).b-groups[0].a)
    width=.126+(end-.126)*(.54*u+.46*u*u)
    maxH=.249
    alpha=smooth((i-groups[0].a+1)/5)
  }
  if(alpha<=0)return
  const m=measure(text),z=Math.min(width*w/m.w,maxH*h/m.h)
  const l=Math.round(.5*w-m.w*z*.5),b=Math.round(final?.471*h+m.h*z*.5:base*h)
  const bw=Math.ceil(m.w*z),bh=Math.ceil(m.h*z)
  ok(b<h&&b-bh>=0&&l>=0&&l+bw<=w,'The lettering extends beyond the frame.')
  if(!s.read){
    const data=g.getImageData(l,b-bh,bw,bh).data,samples=[]
    for(let j=0;j<data.length;j+=12)samples.push(.2126*lin[data[j]]+.7152*lin[data[j+1]]+.0722*lin[data[j+2]])
    samples.sort((a,b)=>a-b)
    const L=samples[Math.floor(samples.length*.16)],H=samples[Math.floor(samples.length*.84)]
    const dark=(L+.05)/.057,light=.98/(.05+H)
    const white=final||s.ink==='light'||(!s.ink&&light>=dark)
    s.read={text,font:m.font,ink:white?'light':'dark',contrast:round(white?light:dark)}
    if(s.read.contrast<3)engine.notes.add('The background varies behind the type. Check the contrast or replace the shot for '+s.subject)
  }
  const color=s.read.text===text?s.read.ink:'light'
  g.save();g.globalAlpha=alpha;g.fillStyle=color==='light'?'#faf7ef':'#1b1918'
  g.translate(l,b);g.scale(z,z);g.font=m.face;g.textBaseline='alphabetic'
  g.fillText(text,m.left,-m.desc);g.restore()
  return {text,width:round(bw/w),bottom:round(b/h),font:m.font,ink:color}
 }
}
module.exports=function(plan,e){
 const text=lettering(plan,e),paint=plates(plan,e)
 e.letters=new Map()
 return (canvas,i,clean=false,plain=false)=>{
   const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height,p=e.pose(i)
   if(plain){paint(canvas,i,p,true)}else if(clean){
     g.imageSmoothingQuality='high'
     g.drawImage(p.s.img,p.x*w/plan.size[0],(p.y+p.lift)*h/plan.size[1],p.dw*w/plan.size[0],p.dh*h/plan.size[1])
   }else{
     paint(canvas,i,p)
     const label=text(g,i,p.s,w,h)
     if(label)e.letters.set(i,label)
   }
   return canvas
 }
}

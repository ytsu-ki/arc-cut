'use strict'
const {createCanvas,clamp}=require('./scene.cjs')
const {min,max,abs,exp,round,PI,sin,cos}=Math
const smooth=x=>(x=clamp(x),x*x*(3-2*x))
// Color, relief and focus are derived only from the exposed photographic plate.
// No arc, horizon line, sticker, particle system or external texture is drawn.
function build(p,w,h,W,H){
 const k=w/W,z=h/H,pad=min(round(w*.042),Math.floor(max(0,min(-p.x*k,-p.y*z,(p.x+p.dw-W)*k,(p.y+p.dh-H)*z))))
 const a=w+2*pad,b=h+2*pad
 const base=createCanvas(a,b),d=base.getContext('2d'),look=p.s.look
 d.imageSmoothingQuality='high';d.drawImage(p.s.img,p.x*k+pad,p.y*z+pad,p.dw*k,p.dh*z)
 const alt=createCanvas(a,b),g=alt.getContext('2d')
 if(look==='focus'){
   g.filter='blur('+Math.max(1,round(.005*w))+'px)'
   g.drawImage(base,-.022*w,-.022*h,a+.044*w,b+.044*h)
   return {base,alt,pad}
 }
 const src=d.getImageData(0,0,a,b),rgb=src.data,m=g.createImageData(a,b),col=m.data
 const luma=new Float32Array(a*b)
 for(let v=0,j=0;v<luma.length;v++,j+=4)luma[v]=rgb[j]*.27+rgb[j+1]*.65+rgb[j+2]*.08
 const h0=p.marks[8][1]*z+pad,bend=((p.marks[0][1]+p.marks.at(-1)[1])*.5-p.marks[8][1])*z
 const r=max(1,round(w/570))
 for(let y=0,v=0;y<b;y++)for(let x=0;x<a;x++,v++){
   const j=4*v,Y=luma[v],X=(x-.5*a)/(.38*w),dy=(y-h0-bend*X*X)/h
   const near=exp(-dy*dy*49)
   const i=max(r,min(x,a-r-1))+a*max(r,min(b-r-1,y))
   const hor=luma[i+r]-luma[i-r],ver=luma[i+r*a]-luma[i-r*a]
   const relief=clamp(hor*.84+ver*.48,-84,84)
   const edge=clamp((abs(hor)+abs(ver))*.008)
   let R=rgb[j],G=rgb[j+1],B=rgb[j+2],u=clamp((Y-9)/234)
   col[j+3]=255
   if(look==='rim'){
     // Attenuate away from the measured edge. The changing exposure reveals grain on the original.
     const v1=exp(-dy*dy*136),t=exp(-dy*dy*652)
     const light=(.38+.62*u)*t*(10+.21*Y)+edge*t*17
     const baseLight=u*(v1*31)
     rgb[j]=5+baseLight*.79+light;rgb[j+1]=8+baseLight+.57*light;rgb[j+2]=14+baseLight*1.36+.25*light
     const L=(.24+u*.76)*(.08+.73*near)
     col[j]=4+R*L+edge*28*t;col[j+1]=7+G*L+edge*11*t;col[j+2]=13+B*L
   }else if(look==='print'){
     const a1=clamp(.035+.58*u+.59*edge),a2=clamp(.09+.79*u+.19*edge)
     rgb[j]=14+212*a1;rgb[j+1]=39+188*a1;rgb[j+2]=91+132*a1
     col[j]=12+224*a2;col[j+1]=37+192*a2;col[j+2]=85+147*a2
   }else if(look==='prism'){
     // Two adjacent mappings preserve the original order of intensities.
     for(const buf of [rgb,col]){
       const w1=clamp((u-(buf===rgb?.23:.41))/.35)
       buf[j]=19+211*w1+24*u;buf[j+1]=10+156*u+70*smooth((u-.57)*2.36)
       buf[j+2]=52+134*sin(PI*u)+55*u-112*w1*sin(PI*u)
     }
   }else{
     const L=look==='fibre'?1.05:.27
     const delta=near*(relief*L+(Y-72)*.125)
     for(let f=0;f<3;f++){
       const q=rgb[j+f]
       rgb[j+f]=(q-128)*1.045+128-.28*delta
       col[j+f]=rgb[j+f]+delta*(1.06-.07*f)
     }
   }
 }
 d.putImageData(src,0,0);g.putImageData(m,0,0)
 return {base,alt,pad}
}
module.exports=function(plan,e){
 let cache
 return (canvas,i,p,compare=false)=>{
   const s=p.s,w=canvas.width,h=canvas.height,g=canvas.getContext('2d')
   if(!cache||cache.shot!==s||cache.w!==w||cache.h!==h)cache={...build(p,w,h,...plan.size),w,h,shot:s}
   const {pad,base,alt}=cache,f=i-s.start,u=f/(s.frames-1)
   const along=(s.look==='rim'?0:min(s.look==="print"?.017:.062,pad/w*1.15,.097*s.frames/plan.fps))
   const radius=w*(.38**2/(2*e.guide.sag*h/w)+e.guide.sag*h/(2*w))
   const a=(u-.5)*along*w/radius
   let opacity
   if(s.look==='rim')opacity=s.returning?1-smooth(f/8):smooth(u)*.98
   else if(s.look==='focus')opacity=.89*sin(PI*u)**2
   else if(s.look==='prism'||s.look==='print')opacity=.12+.85*smooth((u-.08)/.86)
   else opacity=.5+.48*sin((i/plan.fps)*5.9-.7)
   g.save()
   if(p.lift>0){
     g.fillStyle='#05080e';g.fillRect(0,0,w,h)
     g.translate(0,h*p.lift/plan.size[1])
   }
   g.translate(w/2,h*e.guide.apexY+radius);g.rotate(a)
   g.translate(-w/2,-h*e.guide.apexY-radius)
   // Compare a texture with the photograph at the same lens position, before treatment.
   // This leaves the untransformed raw arc check and decoded edge test independent.
   if(compare){
     g.imageSmoothingQuality='high'
     g.drawImage(s.img,p.x*w/plan.size[0],p.y*h/plan.size[1],p.dw*w/plan.size[0],p.dh*h/plan.size[1])
     g.restore()
     return
   }
   g.globalAlpha=1;g.drawImage(base,-pad,-pad)
   if(opacity>0){g.globalAlpha=opacity;g.drawImage(alt,-pad,-pad)}
   g.restore()
   if(s.look==='fibre')resonate(g,w,h,e.guide,u)
 }
}

// Local damped displacement of actual fibres beneath the edge. The contour is untouched.
function resonate(g,w,h,arc,u){
 if(u<=0||u>=1)return
 const t=Math.floor(h*arc.apexY),im=g.getImageData(0,t,w,h-t),out=im.data,data=new Uint8ClampedArray(out)
 const z=h-t
 for(let x=0;x<w;x++){
   const a=x/w-.5,fall=exp(-a*a*16),o=arc.bend*a*a*h
   const amp=sin(u*PI)**2*fall*h*.049
   for(let y=0;y<z;y++){
     const v=(y-o)/h
     if(v<=.004)continue
     const q=smooth(v/.11)*smooth((.46-v)/.17),p=sin(PI*(4.4*u-2.8*v-.36*a))
     const src=clamp(y+amp*q*p,0,z-1.01),j=Math.floor(src),f=src-j
     const k=4*(y*w+x),l=4*(j*w+x),light=1+.095*q*p*fall*sin(PI*u)
     for(let c=0;c<3;c++)out[k+c]=light*(data[l+c]+f*(data[l+c+4*w]-data[l+c]))
   }
 }
 g.putImageData(im,0,t)
}

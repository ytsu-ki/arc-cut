'use strict'
// Validate the promised subject independently of the matched contour.
const {createCanvas,ok}=require('./scene.cjs')
const {spawnSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path')
const round=n=>Math.round(n*1000)/1000
function detail(plan,e,dir,movie){
  const [W,H]=plan.size,[X,Y,A,B]=e.window,issues=[],samples=[]
  const k=Math.min(1,720/Math.max(W,H)),w=2*Math.round(k*W/2),h=2*Math.round(k*H/2)
  const box=(d,p)=>{
    const [u,v,r,s]=d.rect
    const pts=[0,r].flatMap(a=>[0,s].map(b=>{
      const q=[p.x+(u+a+p.dx)*p.dw,p.y+(v+b+p.dy)*p.dh]
      return p.spin?p.spin(q):q
    }))
    const coords=j=>pts.map(a=>a[j])
    return [Math.min(...coords(0)),Math.min(...coords(1)),Math.max(...coords(0)),Math.max(...coords(1))]
  }
  for(const shot of plan.shots){
    const d=shot.detail
    if(!d)continue
    const selected=new Set([d.lo,Math.floor((d.lo+d.hi-1)/2),d.hi-1])
    let cropped=0,first
    for(let i=d.lo;i<d.hi;i++){
      const [a,b,c,f]=box(d,e.pose(i))
      if(a<X-.1||b<Y-.1||c>X+A+.1||f>Y+B+.1){cropped++;first??=i}
      if(selected.has(i))samples.push({name:d.name,i,box:[a/W,b/H,c/W,f/H]})
    }
    if(cropped)issues.push(d.name+' leaves the frame at F'+first+' in '+cropped+'/'+(d.hi-d.lo)+' frames. Reframe the shot to preserve this detail.')
  }
  if(!samples.length)return {ok:true,issues,checked:0,samples}
  const file=movie?'detail-decoded':'detail',cw=270,ch=Math.round(h*cw/w)
  let raw
  if(movie){
    const sel=samples.map(s=>'eq(n\\,'+s.i+')').join('+')
    const r=spawnSync('ffmpeg',['-v','error','-xerror','-i',movie,'-vf','select='+sel+',scale='+w+':'+h,'-fps_mode','passthrough','-pix_fmt','rgba','-f','rawvideo','-'],{maxBuffer:w*h*4*samples.length+65536})
    ok(r.status===0&&r.stdout.length===w*h*4*samples.length,'Could not decode the detail checks.')
    raw=r.stdout
  }
  const page=createCanvas(3*(cw+6)+6,Math.ceil(samples.length/3)*(ch+28)+6),g=page.getContext('2d')
  const c=createCanvas(w,h),ctx=c.getContext('2d'),im=ctx.createImageData(w,h)
  g.fillStyle='#181818';g.fillRect(0,0,page.width,page.height)
  for(const [j,s] of samples.entries()){
    const [a,b,z,t]=s.box,x=6+j%3*(cw+6),y=6+Math.floor(j/3)*(ch+28)
    if(raw){
      const size=w*h*4
      im.data.set(raw.subarray(j*size,(j+1)*size));ctx.putImageData(im,0,0)
    }else e.paint(c,s.i)
    g.drawImage(c,x,y,cw,ch)
    g.strokeStyle='#0bffc3';g.strokeRect(x+a*cw,y+b*ch,(z-a)*cw,(t-b)*ch)
    g.fillStyle='#fff';g.font='14px "PingFang SC","Hiragino Sans GB",sans-serif';g.fillText('F'+s.i+'  '+s.name,x,y+ch+18,cw-1)
    if(raw){
      e.paint(c,s.i,true,true)
      const base=ctx.getImageData(0,0,w,h).data
      let n=0,m=0,v=0,p=0,q=0,r=0
      for(let row=Math.floor(b*h);row<t*h;row++)for(let col=Math.floor(a*w);col<z*w;col++){
        const k=4*(row*w+col),u=base[k]+2*base[k+1]+base[k+2],l=im.data[k]+2*im.data[k+1]+im.data[k+2]
        n++;m+=u;v+=l;p+=u*u;q+=l*l;r+=u*l
      }
      const sd=Math.sqrt(Math.max(0,p*n-m*m)),sd2=Math.sqrt(Math.max(0,q*n-v*v))
      s.correlation=sd/n<20?null:round((n*r-m*v)/Math.max(1,sd*sd2))
      if(s.correlation!==null&&s.correlation<.22)issues.push(s.name+' F'+s.i+' differs from the photo. Check for an obstruction or shift.')
    }
    s.box=s.box.map(round)
  }
  fs.writeFileSync(path.join(dir,file+'.jpg'),page.toBuffer('image/jpeg',94),{flag:'wx'})
  return {ok:!issues.length,issues,checked:samples.length,samples}
}
module.exports=detail
// Inspect the tightest framing, even outside the named detail's exposure.
// At proof size use the intended delivery resolution, not the proxy dimensions.
function framing(plan,e,dir,[W,H]){
  const [w,h]=plan.size,cols=Math.min(3,plan.shots.length)
  const page=createCanvas(296*cols,356*Math.ceil(plan.shots.length/cols))
  const g=page.getContext('2d')
  g.fillStyle='#161616';g.fillRect(0,0,page.width,page.height)
  g.font='14px "Hiragino Sans GB","PingFang SC","Noto Sans CJK SC",sans-serif'
  const rows=plan.shots.map((s,j)=>{
    let peak=-1,frame=s.start,run=0,longest=0,last=0
    for(let i=s.start;i<s.stop;i++){
      const scale=e.pose(i).dw/s.img.width*W/w
      if(scale>peak){peak=scale;frame=i}
      run=scale>2?run+1:0
      if(run>longest){longest=run;last=i}
    }
    const p=e.pose(frame),d=s.detail
    const points=[p.marks[Math.floor(p.marks.length/2)]]
    if(d&&frame>=d.lo&&frame<d.hi){
      const [x,y,a,b]=d.rect,v=[p.x+(x+a/2)*p.dw,p.y+(y+b/2)*p.dh]
      points.push(p.spin?p.spin(v):v)
    }
    const tw=Math.min(W,280),th=Math.min(H,152)
    const x=(j%cols)*296+8,y=Math.floor(j/cols)*356+8
    points.forEach(([cx,cy],k)=>{
      const left=Math.max(0,Math.min(W-tw,Math.round(cx*W/w-tw/2)))
      const top=Math.max(0,Math.min(H-th,Math.round(cy*H/h-th/2)))
      g.save();g.beginPath();g.rect(x,y+k*156,tw,th);g.clip()
      g.translate(x-left,y+k*156-top);g.scale(W/w,H/h)
      if(p.orient)p.orient(g)
      g.imageSmoothingQuality='high';g.drawImage(s.img,p.x,p.y,p.dw,p.dh)
      g.restore()
    })
    const span=Math.round(W/peak),ratio=round(peak)
    const over2=longest?{first:last-longest+1,last,seconds:round(longest/plan.fps)}:null
    g.fillStyle='#eeeeea'
    g.fillText((j+1)+'   F'+frame+'    '+span+' px to '+W+' px  ×'+ratio,x,y+327,279)
    if(over2){g.fillStyle='#f9c173';g.fillText('>2×   F'+over2.first+' to '+last+'    '+over2.seconds+' s',x,y+345,278)}
    return {subject:s.subject,frame,sourceSpan:span,outputWidth:W,magnification:ratio,over2}
  })
  fs.writeFileSync(path.join(dir,'crop.jpg'),page.toBuffer('image/jpeg',97),{flag:'wx'})
  return rows
}
module.exports.framing=framing

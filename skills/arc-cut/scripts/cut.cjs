'use strict'
// Project owns the shots. This file owns film time, registration, ink, texture I/O and encoding.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process')
const {createCanvas,GlobalFonts,openPhoto,ok,clamp,vector}=require('./scene.cjs')
const {once}=require('node:events')
const read=f=>fs.readFileSync(f,'utf8')
const smooth=x=>(x=clamp(x),x*x*(3-2*x))
const join=path.join, local=n=>join(__dirname,n)
function run(exe,args,cwd){
 const r=cp.spawnSync(exe,args,{cwd,encoding:'utf8',maxBuffer:16<<20})
 if(r.error) throw r.error
 ok(r.status===0,r.stderr.slice(-1800)||exe+' failed')
 return r.stdout.trim()
}
function compile(tmp){
 ok(process.platform==='darwin','Metal rendering requires macOS. You can still select photos and check crops here.')
 const sdk=run('xcrun',['--show-sdk-path'])
 run('clang++',['-isystem',join(sdk,'usr/include/c++/v1'),'-std=c++17','-framework','Metal','-framework','Foundation','-O3','-fobjc-arc',local('plate.mm'),'-o','plate'],tmp)
}
function glyph(text,font){
 const east=/[\u3000-\u9fff]/.test(text)
 const family=font||(east?['Songti SC','STSong','Noto Serif CJK SC','PingFang SC','Hiragino Sans GB']:['Georgia','Baskerville','Times New Roman','DejaVu Serif']).find(x=>GlobalFonts.has(x))
 ok(family&&GlobalFonts.has(family),'The font is unavailable. Run fonts to list installed families.')
 const size=320,style='400 '+size+'px "'+family+'"'
 const test=createCanvas(1,1).getContext('2d');test.font=style
 const w=Math.ceil(test.measureText(text).width+size)
 ok(w<=12000,'Shorten this phrase.')
 const c=createCanvas(w,640),x=c.getContext('2d')
 x.font=style;x.letterSpacing=east?'0px':'-9px';x.fillStyle='white';x.fillText(text,160,440)
 const b=c.data();let l=w,r=0,t=640,d=0
 for(let p=3;p<b.length;p+=4)if(b[p]>4){let i=(p>>2)%w,j=Math.floor((p>>2)/w);l=Math.min(l,i);r=Math.max(r,i);t=Math.min(t,j);d=Math.max(d,j)}
 ok(r>l&&d>t&&t>0&&d<639&&r<w-1,'The text is empty or extends beyond the mask. Check '+text)
 const mask=createCanvas(r-l+11,d-t+11)
 mask.getContext('2d').drawImage(c,5-l,5-t)
 return {mask,family}
}
function timeline(b,pool){
 const shots=b.shots
 ok(Array.isArray(shots)&&shots.length>=2&&shots.length<=96,'The shots list must contain 2 to 96 shots.')
 const frames=[],runs=new Map(),notes=[]
 const sag=b.sag??(pool?pool.target[0][1]-pool.target[8][1]:.077)
 ok(Number.isFinite(sag)&&sag>=.06&&sag<=.2,'Set sag between 0.06 and 0.20 of frame height. Measure the drop 38% of frame width to either side of the peak.')
 for(const [s,q] of shots.entries()){
  ok(Number.isInteger(q.n)&&q.n>0&&q.n<=500&&q.name?.trim?.(),'Set name and a positive frame count n for shot '+(s+1)+'.')
  ok(['photo','mix','draw'].includes(q.kind)&&Array.isArray(q.src)&&q.src.length<=3&&(q.src.length||q.kind==='draw'),'Check kind and src for shot '+(s+1))
  ok(q.dark===undefined||typeof q.dark==="boolean",'Set dark to true or false.')
  q.start=frames.length;q.stop=q.start+q.n;q.s=s
  if(q.run){
   const prev=runs.get(q.run)
   ok(typeof q.run==='string'&&(!prev||prev.end===q.start),'Keep all shots of this action together. Check run '+q.run)
   runs.set(q.run,{a:prev?.a??q.start,end:q.stop})
  }
  for(let i=0;i<q.n;i++)frames.push(q)
 }
 ok(shots.some(q=>q.src.length&&q.kind!=='draw'),'Use at least one photographed edge or a detail derived from a photo.')
 const words=(b.words||[]).map(([at,text,first,last],i)=>({at,text,first,last}))
 if(b.end)words.push({at:b.end[0],text:b.end[1],final:true})
 let prev=0
 for(const w of words){
  ok(Number.isInteger(w.at)&&w.at>prev&&w.at<=shots.length&&typeof w.text==='string'&&w.text.trim()&&!w.text.includes('\n'),'Give each phrase a single line of text. List its starting shot in ascending order, starting at 1.')
  prev=w.at;w.a=shots[prev-1].start
  if(w.first!==undefined)ok(vector([w.first,w.last],2)&&w.first>0&&w.last>=w.first&&w.last<=.25,'Express the starting and ending text heights as fractions of frame height.')
 }
 const stop=b.end?words.at(-1).a:frames.length
 words.forEach((w,i)=>{
  w.b=words[i+1]?.a??frames.length
  if(!w.final&&(w.b-w.a<23||(words[i+1]?.at??shots.length+1)-w.at<2))notes.push('Check whether this phrase passes too quickly. '+w.text)
 })
 const pick=b.cover??Math.ceil(shots.length/2)
 ok(Number.isInteger(pick)&&pick>=1&&pick<=shots.length,'Set cover to a shot number, starting at 1.')
 const middle=q=>q.start+Math.floor(q.n/2)
 const selected=shots[pick-1]
 const cover=b.coverFrame??middle(selected)
 ok(Number.isInteger(cover)&&cover>=0&&cover<frames.length,'Set coverFrame to a frame number, starting at 0.')
 const end=b.end?Math.floor((stop+frames.length)/2):undefined
 const checks=[...new Set([...[0,4,8,12,17,24,frames.length-1].filter(i=>i<frames.length),...shots.flatMap(q=>[...require("./pace.cjs").marks(q),q.start,Math.min(q.stop-1,q.start+1),middle(q),Math.max(q.start,q.stop-2),q.stop-1]),cover,...(b.end?[end]:[])])].sort((a,b)=>a-b)
 return {shots,words,runs,frames,stop,sag,cover,end,checks,notes}
}
async function prepare(b,root,tmp,mode){
 const pool=b.pool?path.resolve(root,b.pool):null,idx=pool?JSON.parse(read(pool)):null
 const p=timeline(b,idx),seen=new Map()
 fs.mkdirSync(join(tmp,'tex'))
 let id=0
 function write(c){
  const bin=Buffer.alloc(8)
  bin.writeUInt32LE(c.width);bin.writeUInt32LE(c.height,4)
  const key=id++
  fs.writeFileSync(join(tmp,'tex',key+'.bin'),Buffer.concat([bin,c.data()]))
  return {key,w:c.width,h:c.height}
 }
 const blank=write(createCanvas(2,2))
 async function texture(src,f){
  if(src===undefined)return blank
  const row=Number.isInteger(src)?idx?.candidates.find(o=>o.id===src):null
  ok(row||typeof src==='string'&&src,'Use a photo path or a scout candidate number. Check '+src)
  const file=row?path.resolve(path.dirname(pool),row.file):path.resolve(root,src.replaceAll('{f}',String(f)))
  if(!seen.has(file)){
   const image=await openPhoto(file)
   ok(Math.max(image.width,image.height)<=16384,'Resize a working copy of '+file)
   const c=createCanvas(image.width,image.height);c.getContext('2d').drawImage(image,0,0)
   seen.set(file,write(c))
  }
  const o=seen.get(file)
  if(!row)return o
  const [cx,cy]=row.edge[8],span=row.sourceWidth
  const a=clamp(cx*o.w,span/2,o.w-span/2),h=span*9/16
  return {...o,crop:[a,clamp(cy*o.h,h*.496,o.h-h*.504),span]}
 }
 const gap=b.gap??.026
 ok(Number.isFinite(gap)&&gap>=.012&&gap<=.065,'Set gap as a fraction of frame height between 0.012 and 0.065.')
 for(const w of p.words){
  const {mask,family}=glyph(w.text,b.font)
  w.font=family;w.tex=write(mask)
 }
 const plates=new Map(),queue=[],ids=mode==='board'||mode==='sample'?p.checks:p.frames.map((_,i)=>i)
 for(const f of ids){
  const q=p.frames[f],w=p.words.find(w=>w.a<=f&&f<w.b),m=p.runs.get(q.run)||{a:q.start,end:q.stop}
  const arr=[]
  for(let i=0;i<3;i++)arr.push(await texture(q.src[i],f))
  const im=arr[0],span=Math.min(im.w,im.h*16/9)
  let crop=q.crop||im.crop||[im.w*.5,im.h*.5-.004*span*9/16,span]
  ok(vector(crop,3)&&crop[2]>0,'Set crop to [peak x, peak y, crop width] in original image pixels.')
  if(!q.scan){
   q.scan={crop,pixels:[im.w,im.h]}
   if(q.kind==='photo'){
    const [x,y,W]=crop,H=W*9/16
    ok(x-W/2>=-1&&x+W/2<=im.w+1&&y-H*.496>=-1&&y+H*.504<=im.h+1,q.name+' extends outside the photo.')
    if(W<700)p.notes.push(q.name+' needs a closer look at the edge and texture at full size.')
   }
  }
  let ht=0,base=.496-gap,fade=1,ink=q.dark?-1:1,anchor=.5
  if(w){
   const u=clamp((f-p.words[0].a)/Math.max(1,p.stop-1-p.words[0].a))
   const rate=w.tex.w/w.tex.h*9/16
   ht=w.first===undefined ? .059+.102*(.60*u+.40*u*u) : w.first+(w.last-w.first)*(f-w.a)/Math.max(1,w.b-w.a-1)
   if(w.final){
    const box=b.end[2]??[.5,.49,Math.min(.118,.51/rate)]
    ok(vector(box,3),'Use [center x, center y, text height] for the third element of end.')
    const [x,y,h]=box
    ok(h>0&&x-h*rate/2>=.01&&x+h*rate/2<=.99&&y-h/2>=.01&&y+h/2<=.99,'The title reaches the frame edge. Adjust its position or height.')
    ht=h;anchor=x;base=y+.5*h;ink=q.dark?-.25:0
    fade=smooth((f-w.a+1)/Math.min(8,(w.b-w.a)*.24))
   }else if(rate*ht>.46){
    ht=.46/rate
    if(!w.tight)p.notes.push('This phrase reached the width limit. Try a different break. '+w.text)
    w.tight=true
   }
  }
  const row=[f,q.s,q.start,q.stop,(f-q.start+.5)/q.n,f/25,(f-m.a+.5)/(m.end-m.a),(f-m.a)/25,...crop,p.sag,ht,base,fade,ink,anchor,w?.tex.key??0,...arr.map(x=>x.key)]
  queue.push(row.join(' '))
  if(p.checks.includes(f)){
   row[12]=0
   plates.set(f,row.join(' '))
  }
 }
 fs.writeFileSync(join(tmp,'queue'),queue.join('\n')+'\n')
 const part=f=>f?read(path.resolve(root,f)):''
 const source=read(local('plate.metal')).replace('// FUNCTIONS',()=>part(b.functions)).replace('// ART',()=>part(b.art))
 if(!b.art)ok(mode==='board'&&p.shots.every(q=>q.kind==='photo'),'Write the shot animation in art. For photos alone, run board to check the crops first.')
 fs.writeFileSync(join(tmp,'plate.metal'),source)
 return {...p,ids,plates}
}

async function encode(tmp,mode,movie){
 const full=mode==='render',width=full?3840:mode==='proof'?1280:960
 const dst=full?'1920:1080':width+':'+width*9/16
 const from=cp.spawn('./plate',[String(width)],{cwd:tmp,stdio:['ignore','pipe','inherit']})
 const to=cp.spawn('ffmpeg',['-nostdin','-v','error','-n','-f','rawvideo','-pixel_format','rgba','-s:v',width+'x'+width*9/16,'-r','25','-i','-','-an','-vf','scale='+dst+':out_color_matrix=bt709:flags=lanczos,format=yuv420p','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-c:v','libx264','-crf',full?'11':'15','-preset','fast','-movflags','+faststart',movie],{stdio:['pipe','ignore','inherit']})
 const closed=Promise.all([once(from,'close'),once(to,'close')])
 to.stdin.on('error',()=>from.kill())
 from.stdout.pipe(to.stdin)
 const [[a],[b]]=await closed
 ok(a===0&&b===0,'The render failed. Check the shader and video encoder.')
 return full?1920:width
}
// Expose the chosen instant again without the film's running phrase.
function still(p,tmp,folder,width){
 const w=width===1920?3840:width
 fs.writeFileSync(join(tmp,'queue'),p.clean+'\n')
 const raw=cp.spawnSync('./plate',[String(w)],{cwd:tmp,maxBuffer:w*w*3})
 ok(raw.status===0&&raw.stdout.length===w*w*9/4,'Could not render the cover frame. '+String(raw.stderr||''))
 const r=cp.spawnSync('ffmpeg',['-v','error','-n','-f','rawvideo','-pixel_format','rgba','-s',w+'x'+w*9/16,'-i','pipe:0','-vf','scale='+width+':-2:flags=lanczos','-frames:v','1','-update','1','-q:v','1',join(folder,'cover.jpg')],{input:raw.stdout})
 ok(r.status===0,String(r.stderr||'Could not export the cover.'))
}
module.exports=async function edit(input,output,mode){
 const root=path.dirname(path.resolve(input)),b=JSON.parse(read(input))
 if(mode==="pace")return console.log(JSON.stringify(require("./pace.cjs").pace(timeline(b,null)),null,2))
 const tmp=fs.mkdtempSync(join(os.tmpdir(),'arc-cut-'))
 try{
  const p=await prepare(b,root,tmp,mode)
  compile(tmp)
  const folder=path.resolve(output)
  fs.mkdirSync(folder)
  const film=join(folder,'checking.mp4'),width=await encode(tmp,mode,film)
  const data=JSON.parse(run('ffprobe',['-v','error','-show_entries','stream=width,height,avg_frame_rate,codec_name:frame=best_effort_timestamp_time','-of','json',film]))
  const {streams:[v],frames}=data
  ok(data.streams.length===1&&v.codec_name==='h264'&&v.width===width&&v.height===width*9/16&&v.avg_frame_rate==='25/1'&&frames.length===p.ids.length&&frames.every((r,j)=>Math.abs(+r.best_effort_timestamp_time-j/25)<.00001),'The decoded frame times or video format differ from the edit.')
  const selection=require('./select.cjs')(p,tmp,folder)
  still(p,tmp,folder,width)
  const report=await require('./review.cjs')(p,film,folder)
  if(p.end!==undefined){
   const i=p.end,key='end'
   run('ffmpeg',['-v','error','-nostdin','-i',film,'-vf','select=eq(n\\,'+p.ids.indexOf(i)+'),scale=in_color_matrix=bt709:out_color_matrix=bt601','-frames:v','1','-update','1','-q:v','1',join(folder,key+'.jpg')])
  }
  const name=mode==='render'?'film':mode
  fs.writeFileSync(join(folder,'report.json'),JSON.stringify({mode,idea:b.idea,video:v,frames:frames.length,frameTimesOK:true,sag:p.sag,shots:p.shots,words:p.words,selection,cover:p.cover,end:p.end,titleBox:b.end?.[2],notes:p.notes,...report},null,2))
  fs.renameSync(film,join(folder,name+'.mp4'))
  console.log(name+'.mp4',p.shots.length,'shots',p.ids.length,'frames',width,'px',p.notes)
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}

#!/usr/bin/env node
'use strict'
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),{once}=require('node:events')
const {createCanvas,GlobalFonts,openPhoto,ok}=require('./scene.cjs')
const [mode,input,output]=process.argv.slice(2)
function run(exe,args){
  const r=cp.spawnSync(exe,args,{encoding:'utf8',maxBuffer:32*1024*1024})
  if(r.error)throw r.error
  ok(!r.status,r.stderr.slice(-500)||exe+' 出错')
  return r.stdout
}
function save(file,canvas){
  fs.writeFileSync(file,canvas.toBuffer('image/jpeg',95),{flag:'wx'})
}
function files(folder){
  return fs.readdirSync(folder,{withFileTypes:true}).filter(f=>f.isFile()&&/\.(jpe?g|webp|png)$/i.test(f.name)&&!f.name.startsWith('.'))
    .map(f=>f.name).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))
}
async function inspect(folder,file){
  const list=files(folder);ok(list.length,'这个目录没有 JPG、PNG 或 WebP')
  ok(list.length<=80,'请按每批不超过 80 张拆分查看，避免占用过多内存')
  const cols=Math.min(3,list.length),canvas=createCanvas(cols*398,Math.ceil(list.length/cols)*260),g=canvas.getContext('2d')
  g.fillStyle='#181918';g.fillRect(0,0,canvas.width,canvas.height)
  g.font='16px sans-serif';g.fillStyle='#f6f6f6'
  for(const [i,name] of list.entries()){
    const x=i%cols*398,y=Math.floor(i/cols)*260
    try{
      const img=await openPhoto(path.join(folder,name)),z=Math.min(390/img.width,224/img.height)
      g.drawImage(img,x+(398-img.width*z)/2,y+(224-img.height*z)/2,img.width*z,img.height*z)
      g.fillText((i+1)+'     '+img.width+' × '+img.height,x+12,y+246)
      console.log(i+1,JSON.stringify(name),img.width,img.height)
    }catch(e){console.error(i+1,name,e.message);g.fillText((i+1)+'    ERROR',x+12,y+246)}
  }
  save(file,canvas)
}
// Sample the photograph rather than asking the uploader for pixel coordinates.
async function probe(file,axis,positions,span){
  ok(axis==='x'||axis==='y','probe 图片 x 或 y 固定位置列表 搜索起点,终点')
  const at=String(positions).split(',').map(Number),[lo,hi]=String(span).split(',').map(Number)
  ok(at.length&&at.every(x=>x>0&&x<1)&&lo>=0&&hi>lo&&hi<=1,'请用 0 到 1 的相对坐标')
  const im=await openPhoto(file),k=Math.min(1,1440/Math.max(im.width,im.height))
  const w=Math.round(k*im.width),h=Math.round(k*im.height),g=createCanvas(w,h).getContext('2d')
  g.drawImage(im,0,0,w,h)
  const p=g.getImageData(0,0,w,h).data
  const vertical=axis==='x',M=vertical?w:h,N=vertical?h:w
  const addr=(a,b)=>4*(vertical?b*w+a:a*w+b)
  const result=at.map(v=>{
    const a=Math.round(v*(M-1)),grad=[],strong=[]
    for(let b=3;b<N-3;b++){
      let s=0
      for(let u=Math.max(0,a-4);u<=Math.min(M-1,a+4);u++){
        const r=addr(u,b-2),q=addr(u,b+2)
        s+=Math.hypot(p[r]-p[q],p[r+1]-p[q+1],p[r+2]-p[q+2])
      }
      grad[b]=s/15.59
    }
    for(let b=Math.max(4,Math.round(lo*N));b<Math.min(N-4,hi*N);b++){
      if(grad[b]>16&&grad[b]>grad[b-1]&&grad[b]>=grad[b+1])strong.push(b)
    }
    const peaks=strong.sort((x,y)=>grad[y]-grad[x]).slice(0,6).sort((x,y)=>x-y)
    return {at:v,peaks:peaks.map(i=>[+((i+.5)/N).toFixed(5),Math.round(grad[i])])}
  })
  console.log(JSON.stringify(result))
}

function verify(movie,plan,out){
  const data=JSON.parse(run('ffprobe',['-v','error','-show_entries','stream=codec_name,width,height,avg_frame_rate,duration:frame=best_effort_timestamp_time','-of','json',movie]))
  const s=data.streams[0],frames=data.frames
  ok(data.streams.length===1&&s.codec_name==='h264'&&s.width===plan.size[0]&&s.height===plan.size[1],'编码规格不符')
  ok(frames.length===Math.round(plan.duration*plan.fps)&&frames.every((f,i)=>Math.abs(Number(f.best_effort_timestamp_time)-i/plan.fps)<.00003),'帧数或帧时刻异常')
  const ids=plan.inspect
  const cols=plan.size[0]<plan.size[1]?5:3
  const sel=ids.map(i=>'eq(n\\,'+i+')').join('+')
  run('ffmpeg',['-nostdin','-v','error','-xerror','-i',movie,'-vf','select='+sel+',scale='+ (cols===5?204:380)+':-2:flags=lanczos,tile='+cols+'x'+Math.ceil(ids.length/cols)+':padding=3:color=0x333333','-frames:v','1','-q:v','2',path.join(out,'frames.jpg')])
  return {video:s,decoded:frames.length,frameTimesOK:true,sheetFrames:ids}
}
async function movie(plan,engine,file,samples){
  const [w,h]=plan.size,n=Math.round(plan.duration*plan.fps),c=createCanvas(w,h)
  const cmd=['-nostdin','-v','error','-n','-f','rawvideo','-pix_fmt','rgba','-s',w+'x'+h,'-framerate',String(plan.fps),'-i','pipe:0','-an','-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-crf','16','-preset','fast','-threads','4','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-movflags','+faststart',file]
  const p=cp.spawn('ffmpeg',cmd,{stdio:['pipe','ignore','inherit']})
  const closed=once(p,'close')
  let broken
  p.stdin.on('error',e=>{broken=e})
  try{
    for(let j=0;j<(samples?.length??n);j++){
      const i=samples?samples[j]:j
      if(broken)throw broken
      engine.paint(c,i)
      if(!p.stdin.write(Buffer.from(c.data())))await once(p.stdin,'drain')
    }
  }finally{p.stdin.end()}
  ok((await closed)[0]===0&&!broken,'编码中断')
}
async function main(){

  if(mode==='doctor'){
    console.log(process.version,GlobalFonts.families.length,'fonts')
    for(const exe of ['ffmpeg','ffprobe'])console.log(run(exe,['-version']).split('\n')[0].split(' Copyright')[0])
    ok(run('ffmpeg',['-hide_banner','-encoders']).includes('libx264'),'FFmpeg 缺少 libx264')
    const tools=process.platform==='darwin'&&cp.spawnSync('xcrun',['--find','clang++']).status===0
    console.log('OK · 基础工具就绪。'+(tools?'已找到 clang++，用 board 实测 Metal。':'逐镜 Metal 路径需要 macOS 与 clang++。'))
    return
  }
  if(mode==='fonts'){console.log(GlobalFonts.families.map(x=>x.family).sort().join('\n'));return}
  if(mode==='join'){
    const [dest,...parts]=process.argv.slice(3)
    ok(parts.length>=2&&!fs.existsSync(dest),'join 新索引.json 甲/pool.json 乙/pool.json ...')
    const merged={candidates:[],fail:[]}
    for(const part of parts){
      const src=JSON.parse(fs.readFileSync(part))
      merged.ratio??=src.ratio;merged.target??=src.target
      ok(Math.abs(merged.ratio-src.ratio)<1e-6&&JSON.stringify(merged.target)===JSON.stringify(src.target),'跨批须共用一条基准弧，先重新 scout')
      const shift=merged.candidates.length
      for(const s of src.candidates)merged.candidates.push({...s,id:s.id+shift,file:path.relative(path.dirname(path.resolve(dest)),path.resolve(path.dirname(part),s.file))})
      merged.fail.push(...src.fail)
      console.log(part,'原编号 +',shift)
    }
    fs.writeFileSync(dest,JSON.stringify(merged,null,2),{flag:'wx'});return
  }
  if(mode==='scout'){
    const sag=Number(process.argv[5]||.0635)
    ok(sag>=.045&&sag<=.105,'弧高应在 .045 到 .105 之间')
    return require('./scout.cjs')(input,output,files(input),16/9,sag,.496)
  }
  if(mode==='probe')return probe(input,output,process.argv[5],process.argv[6])
  if(mode==='pace'&&input)return require('./cut.cjs')(input,null,mode)
  if(mode==='inspect')return inspect(input,output)
  ok(input&&output&&['board','sample','proof','render'].includes(mode),'film.cjs doctor | fonts | inspect 图目录 索引.jpg | scout 图目录 选图目录 [弧高] | join 索引.json A/pool.json B/pool.json | pace 剪辑.json | board、sample、proof、render 剪辑.json 新目录')
  ok(!fs.existsSync(output),'请换新目录')
  if(Object.hasOwn(JSON.parse(fs.readFileSync(input,"utf8")),"shots"))return require("./cut.cjs")(input,output,mode)
  const plan=require('./opus.cjs')(input,mode)
  const {prepare}=require('./match.cjs'),{check}=require('./check.cjs'),detail=require('./detail.cjs')
  const snapshot=JSON.stringify(plan,null,2)
  const e=await prepare(plan,path.dirname(path.resolve(input)))
  fs.mkdirSync(output,{recursive:true})
  const dst=f=>path.join(output,f)
  const r={study:plan.study,source:path.resolve(input),words:plan.groups,poster:plan.poster,
     framing:detail.framing(plan,e,output,plan.output),alignment:check(plan,e,output),detail:detail(plan,e,output)}
  fs.writeFileSync(dst('timeline.json'),snapshot)
  const record=()=>{
    r.notes=[...e.notes]
    r.shots=plan.shots.map(s=>({id:s.id,subject:s.subject,look:s.look,start:s.start,frames:s.frames,read:s.read}))
    fs.writeFileSync(dst('report.json'),JSON.stringify(r,null,2))
  }
  function pass(test){
    record()
    ok(test.ok,test.pairs.filter(c=>c.reasons.length).map(c=>c.before+' → '+c.after+' '+c.reasons.join(' ')).join('\n')+'。换取景，实弧未通过。')
  }
  // The sheet uses one scale, order and typography. The clean plate is retained for inspection.
  const [W,H]=plan.size,c=createCanvas(W,H),thumb=createCanvas(448,252)
  const sides=createCanvas(4*225,Math.ceil(plan.shots.length/2)*145),both=sides.getContext('2d')
  both.fillStyle='#161819';both.fillRect(0,0,sides.width,sides.height)
  both.fillStyle='#efefeb';both.font='12px "Hiragino Sans GB","PingFang SC",sans-serif'
  const board=createCanvas(4*322+2,Math.ceil(plan.shots.length/4)*205+2),g=board.getContext('2d')
  g.fillStyle='#191919';g.fillRect(0,0,board.width,board.height)
  g.font='13px "Hiragino Sans GB","PingFang SC",sans-serif';g.fillStyle='#e9e4dc'
  plan.shots.forEach((s,j)=>{
    const f=s.start+Math.floor(.48*s.frames),x=2+(j%4)*322,y=2+Math.floor(j/4)*205
    g.drawImage(e.paint(thumb,f),x,y,320,180)
    const xx=j%2*450,yy=Math.floor(j/2)*145
    both.drawImage(thumb,xx+224,yy,222,125)
    both.drawImage(e.paint(thumb,f,true,true),xx,yy,222,125)
    both.fillText((j+1)+'   '+s.subject+'    F'+f+'    '+s.look+'    '+r.framing[j].magnification+'×',xx+3,yy+140,436)
    g.fillText((j+1)+'    F'+s.start+'    '+s.subject+'   '+s.frames+'f   '+(s.read?.text??''),x+6,y+197,309)
  })
  save(dst('sequence.jpg'),board)
  save(dst('materials.jpg'),sides)
  for(const [i,row] of r.framing.entries()){
    if(row.magnification>2) e.notes.add('原大复看 '+(i+1)+' '+row.subject+' 放大 '+row.magnification+' 倍')
  }
  pass(r.alignment);ok(r.detail.ok,r.detail.issues.join(' '))
  for(const [j,id] of plan.poster.entries())save(dst(j?'end.jpg':'cover.jpg'),e.paint(c,id))
  record()
  if(mode==='board')return console.log('预检',r.shots.length,'镜',r.notes)
  if(mode==='sample'){
    const file=dst('sample.mp4')
    await movie(plan,e,file,e.cuts.flatMap(i=>[i-1,i]))
    pass(r.sample=check(plan,e,output,file,true))
    return console.log('压缩试切通过',e.cuts.length,'处',r.notes)
  }
  const partial=dst('checking.mp4')
  e.letters.clear()
  await movie(plan,e,partial)
  r.typeTrack=Array.from(e.letters)
  Object.assign(r,verify(partial,plan,output))
  r.cuts=check(plan,e,output,partial)
  r.decodedDetail=detail(plan,e,output,partial)
  pass(r.cuts);ok(r.decodedDetail.ok,r.decodedDetail.issues.join(' '))
  const file=dst(plan.study?'study.mp4':'film.mp4')
  fs.renameSync(partial,file)
  console.log(file,r.decoded,'帧',W,H,e.cuts.length,'剪通过',r.notes)
}
main().catch(e=>{console.error('arc-cut',e.message);process.exitCode=1})

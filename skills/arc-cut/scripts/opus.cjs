'use strict'
const fs=require('node:fs'),path=require('node:path')
const {ok}=require('./scene.cjs')
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'))
module.exports=function plan(file,mode){
 const root=path.dirname(path.resolve(file)),b=read(file),pool=path.resolve(root,b.pool),index=read(pool)
 const {order,phrase=[]}=b,title=b.silentType?'':b.title,credit=b.silentType?'':b.credit,fps=30,proof=mode==='proof'
 ok(Math.abs(index.ratio-16/9)<.001,'请用专版 scout 重选横幅素材')
 ok(Array.isArray(order)&&order.length>=2&&order.length<=32,'顺序表需 2–32 张实拍')
 const study=order.length<9||b.study===true
 const cuts=order.length
 ok(study||b.silentType||typeof title==='string'&&title.trim()&&!title.includes('\n'),'落版请用短片名或用户给的名称')
 const gap=b.gap??.022
 ok(Number.isFinite(gap)&&gap>=.015&&gap<=.06,'字与弧顶的距离为 .015 到 .06，整片共用')
 const shots=order.map(([id,subject,look='photo',frames,ink,box],j)=>{
  const entry=index.candidates.find(p=>p.id===id)
  ok(entry&&entry.edge.length===17&&subject?.trim?.(),'找不到实弧或缺少材质名称 '+id)
  ok(['photo','focus','fibre','print','prism'].includes(look),'未知材质处理 '+look)
  ok(!ink||['dark','light'].includes(ink),'字色只用 dark 或 light')
  let count=frames??([34,28,24][j]??[15,17,14,19,13,16][(j-3)%6])
  ok(Number.isInteger(count)&&count>=(j<3?14:8)&&count<=(j<3?45:31),'请保留开篇的停顿和中段的密度 '+id)
  return {file:path.relative(root,path.resolve(path.dirname(pool),entry.file)),subject,look,frames:count,edge:entry.edge,id,ink,box}
 })
 shots[0].look='rim'
 if(!study)shots.push({...shots[0],frames:credit?113:83,returning:true})
 const time=[0];for(const s of shots)time.push(time.at(-1)+s.frames)
 const groups=[]
 if(!study&&!b.silentType){
  ok(phrase.length===3,'把一句话拆成三组短语。明确无文案才用 silentType')
  for(const [j,[text,n]] of phrase.entries()){
   const end=phrase[j+1]?.[1]??cuts+1
   ok(Number.isInteger(n)&&n>=4&&end-n>=2&&end<=cuts+1&&text.trim()&&!text.includes('\n'),'每组至少横跨两镜，按镜序从 1 起写')
   const a=time[n-1],b=time[end-1]
   ok(b-a>=29,'短语不足一秒 '+text)
   groups.push({text,a,b})
  }
  const entrance=groups[0].a/time[cuts]
  ok(entrance>.29&&entrance<.68,'先有一段纯画面，再让字跨过后半段')
 }
 const size=proof?[896,504]:[1280,720]
 const cover=b.cover??Math.max(2,Math.floor(cuts*.55))
 ok(Number.isInteger(cover)&&cover>=1&&cover<=cuts,'封面序号从 1 开始')
 return {size,output:[1280,720],fps,shots,target:index.target,study,title,credit,gap,font:b.font,groups,
    poster:[Math.floor((time[cover-1]+time[cover])/2),study?time.at(-1)-1:time[cuts]+(credit?68:35)],
    inspect:[...new Set([0,...shots.map((s,i)=>time[i]+Math.floor(s.frames/2)),time.at(-1)-1])]}
}

'use strict'
const path=require('node:path'),os=require('node:os'),fs=require('node:fs')
function runtime(){
  const roots=[__dirname,process.cwd(),process.env.ARC_CUT_DEPS,process.env.PHOTO_MOTION_DEPS,
    path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')].filter(Boolean)
  try{return require(require.resolve('@napi-rs/canvas',{paths:roots}))}
  catch(e){throw Error('Cannot load @napi-rs/canvas. Check the local setup. '+e.message.split('\n')[0])}
}
const {createCanvas,loadImage,GlobalFonts}=runtime()
const ok=(x,m)=>{if(!x)throw Error(m)}
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const vector=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite)
async function openPhoto(file){
  ok(/\.(jpe?g|png|webp)$/i.test(file)&&fs.statSync(file).isFile(),'Use a local JPG, PNG or WebP file.')
  const raw=fs.readFileSync(file)
  ok((raw[0]===255&&raw[1]===216)||(raw[0]===137&&raw.toString('ascii',1,4)==='PNG')||raw.toString('ascii',8,12)==='WEBP','Unexpected image format for '+path.basename(file))
  const img=await loadImage(raw)
  ok(img.width>0&&img.height>0,'Cannot decode '+path.basename(file))
  return img
}
module.exports={createCanvas,GlobalFonts,openPhoto,ok,clamp,vector,loadImage}

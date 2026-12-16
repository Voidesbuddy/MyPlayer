// Публикация релиза без electron-builder --publish.
// Порядок важен: сначала черновик, потом файлы, и только затем публикация.
// Если что-то сорвётся на загрузке, снаружи останется черновик, а не пустой релиз.
const fs=require('fs');
const path=require('path');

const TOKEN=process.env.GH_TOKEN||process.env.GITHUB_TOKEN;
const REPO=process.env.GITHUB_REPOSITORY||'Voidesbuddy/MyPlayer';
const VERSION=require('../package.json').version;
const TAG=process.env.GITHUB_REF_NAME&&process.env.GITHUB_REF_NAME.startsWith('v')?process.env.GITHUB_REF_NAME:('v'+VERSION);
const DIR=path.join(__dirname,'..','release');

if(!TOKEN){console.error('нет GH_TOKEN/GITHUB_TOKEN');process.exit(1)}

const API='https://api.github.com';
const H={
  Authorization:'token '+TOKEN,
  'User-Agent':'MyPlayer-release',
  Accept:'application/vnd.github+json'
};

async function api(method,url,body){
  const opts={method,headers:Object.assign({},H)};
  if(body){opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(body)}
  const r=await fetch(API+url,opts);
  const text=await r.text();
  if(!r.ok)throw new Error(method+' '+url+' -> '+r.status+' '+text.slice(0,300));
  return text?JSON.parse(text):null;
}

async function uploadAsset(releaseId,file){
  const name=path.basename(file);
  const buf=fs.readFileSync(file);          // буфер, а не поток: так fetch не требует duplex
  const existing=await api('GET',`/repos/${REPO}/releases/${releaseId}/assets?per_page=100`);
  for(const a of existing||[]){
    if(a.name===name){
      await api('DELETE',`/repos/${REPO}/releases/assets/${a.id}`);
      console.log('  удалён прежний '+name);
    }
  }
  const url=`https://uploads.github.com/repos/${REPO}/releases/${releaseId}/assets?name=${encodeURIComponent(name)}`;
  const r=await fetch(url,{
    method:'POST',
    headers:{
      Authorization:'token '+TOKEN,
      'User-Agent':'MyPlayer-release',
      'Content-Type':'application/octet-stream',
      'Content-Length':String(buf.length)
    },
    body:buf
  });
  const text=await r.text();
  if(!r.ok)throw new Error('upload '+name+' -> '+r.status+' '+text.slice(0,300));
  console.log('  загружен '+name+' ('+(Math.round(buf.length/1024/1024*100)/100)+' МБ)');
}

(async()=>{
  const setup=path.join(DIR,'MyPlayer-Setup-'+VERSION+'.exe');
  const files=[setup,setup+'.blockmap',path.join(DIR,'latest.yml')];
  for(const f of files){
    if(!fs.existsSync(f)){console.error('нет файла сборки: '+f);process.exit(1)}
  }
  console.log('релиз '+TAG+' (версия '+VERSION+')');

  let rel=null;
  try{ rel=await api('GET',`/repos/${REPO}/releases/tags/${TAG}`) }
  catch(e){ if(!/\b404\b/.test(e.message))throw e }

  if(rel){
    console.log('релиз уже есть: id='+rel.id+', draft='+rel.draft+', файлов '+rel.assets.length);
    if(!rel.draft){
      // переводим в черновик, чтобы неполный набор файлов не был виден снаружи
      rel=await api('PATCH',`/repos/${REPO}/releases/${rel.id}`,{draft:true});
    }
  }else{
    rel=await api('POST',`/repos/${REPO}/releases`,{
      tag_name:TAG,name:'MyPlayer '+VERSION,draft:true,prerelease:false,
      body:'## MyPlayer '+VERSION+'\n\nСписок изменений — в истории коммитов.'
    });
    console.log('создан черновик id='+rel.id);
  }

  for(const f of files)await uploadAsset(rel.id,f);

  await api('PATCH',`/repos/${REPO}/releases/${rel.id}`,{draft:false});
  console.log('опубликован: '+TAG);
})().catch(e=>{console.error('ОШИБКА: '+e.message);process.exit(1)});
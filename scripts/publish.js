// Публикация релиза без electron-builder --publish.
// Причина: electron-builder грузит установщик и манифест параллельно, и его
// «найти или создать релиз» не атомарно — на один тег появлялось два черновика,
// а файлы разъезжались по разным. Здесь всё последовательно и предсказуемо.
const fs=require('fs');
const path=require('path');

const TOKEN=process.env.GH_TOKEN||process.env.GITHUB_TOKEN;
const REPO=process.env.GITHUB_REPOSITORY||'Voidesbuddy/MyPlayer';
const TAG=process.env.GITHUB_REF_NAME||('v'+require('../package.json').version);
const VERSION=require('../package.json').version;
const DIR=path.join(__dirname,'..','release');
const DRY=process.argv.includes('--dry');

if(!TOKEN&&!DRY){
  console.error('нет GH_TOKEN/GITHUB_TOKEN');
  process.exit(1);
}

const API='https://api.github.com';
const H={
  Authorization:'token '+TOKEN,
  'User-Agent':'MyPlayer-release',
  Accept:'application/vnd.github+json'
};

async function api(method,url,body,raw){
  const opts={method,headers:Object.assign({},H)};
  if(body&&!raw){opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(body)}
  const r=await fetch(API+url,opts);
  const text=await r.text();
  if(!r.ok)throw new Error(method+' '+url+' -> '+r.status+' '+text.slice(0,300));
  return text?JSON.parse(text):null;
}

async function uploadAsset(releaseId,file){
  const name=path.basename(file);
  const size=fs.statSync(file).size;
  // повторный релиз того же тега: старый файл с таким именем надо убрать
  const existing=await api('GET',`/repos/${REPO}/releases/${releaseId}/assets?per_page=100`);
  for(const a of existing||[]){
    if(a.name===name){
      await api('DELETE',`/repos/${REPO}/releases/assets/${a.id}`);
      console.log('  удалён старый '+name);
    }
  }
  if(DRY){console.log('  [dry] загрузил бы '+name+' ('+Math.round(size/1024)+' КБ)');return}
  const url=`https://uploads.github.com/repos/${REPO}/releases/${releaseId}/assets?name=${encodeURIComponent(name)}`;
  const r=await fetch(url,{
    method:'POST',
    headers:{Authorization:'token '+TOKEN,'User-Agent':'MyPlayer-release','Content-Type':'application/octet-stream'},
    body:fs.createReadStream(file)
  });
  const text=await r.text();
  if(!r.ok)throw new Error('upload '+name+' -> '+r.status+' '+text.slice(0,300));
  console.log('  загружен '+name+' ('+Math.round(size/1024/1024*100)/100+' МБ)');
}

(async()=>{
  const st=path.join(DIR,'MyPlayer-Setup-'+VERSION+'.exe');
  const bm=st+'.blockmap';
  const yml=path.join(DIR,'latest.yml');
  for(const f of [st,bm,yml]){
    if(!fs.existsSync(f)){console.error('нет файла сборки: '+f);process.exit(1)}
  }
  console.log('релиз '+TAG+' (версия '+VERSION+') в '+REPO+(DRY?' [dry]':''));

  let rel=null;
  try{ rel=await api('GET',`/repos/${REPO}/releases/tags/${TAG}`) }
  catch(e){ if(!/404/.test(e.message))throw e }

  if(rel){
    console.log('найден релиз id='+rel.id+', draft='+rel.draft);
    if(rel.draft&&!DRY){
      rel=await api('PATCH',`/repos/${REPO}/releases/${rel.id}`,{draft:false});
      console.log('черновик опубликован');
    }
  }else{
    if(DRY){console.log('  [dry] создал бы релиз '+TAG);rel={id:0}}
    else{
      rel=await api('POST',`/repos/${REPO}/releases`,{
        tag_name:TAG,name:'MyPlayer '+VERSION,draft:false,prerelease:false,
        body:'## MyPlayer '+VERSION+'\n\nСписок изменений — в истории коммитов.'
      });
      console.log('создан релиз id='+rel.id);
    }
  }

  for(const f of [st,bm,yml])await uploadAsset(rel.id,f);
  console.log('готово: релиз '+TAG+' опубликован');
})().catch(e=>{console.error('ОШИБКА: '+e.message);process.exit(1)});
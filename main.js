const {app,BrowserWindow,shell,session,desktopCapturer,ipcMain,Tray,Menu,nativeImage,dialog,globalShortcut,Notification,protocol,net}=require('electron');
const http=require('http'),fs=require('fs'),path=require('path');
const {pathToFileURL}=require('url');
const {Readable}=require('stream');
const {execFile}=require('child_process');
const {promisify}=require('util');
const execFileAsync=promisify(execFile);
const root=path.join(__dirname,'renderer');
// F12: свой протокол для локальных файлов — отдаём аудио из любой папки,
// не открывая рендереру доступ к файловой системе целиком.
const AUDIO_RE=/\.(mp3|flac|m4a|aac|ogg|opus|wav|wma|aiff|alac|mp4|webm)$/i;
protocol.registerSchemesAsPrivileged([{scheme:'mplayer',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true,bypassCSP:false}}]);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.png':'image/png'};
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const ICON=(()=>{
  try{const p=path.join(process.resourcesPath||'','icon.png');if(app.isPackaged&&fs.existsSync(p))return p}catch(e){}
  return path.join(root,'icon.png');
})();
// Имя приложения берётся из productName, но папку данных намеренно фиксируем:
// раньше она выводилась из package.json "name" (my-player). Если оставить как есть,
// то после появления productName она бы «переехала» и у всех пользователей
// пропала бы библиотека. Теперь путь закреплён явно и от имени не зависит.
app.setPath('userData',path.join(app.getPath('appData'),'my-player'));
let win=null,tray=null,quitting=false,trayMode=true;
// Захват экрана и системного звука разрешается только сразу после явного
// запроса рендерера (кнопка «Бит»), а не любому кадру в окне.
let captureAsk=0;
function captureAllowed(req){
  if(Date.now()-captureAsk>5000)return false;
  try{
    const f=req&&req.frame;
    if(!f)return true;                                   // метки времени достаточно
    if(win&&f===win.webContents.mainFrame)return true;
    return String(f.url||'').indexOf('http://127.0.0.1:')===0;
  }catch(e){return false}
}
const LOGDIR=path.join(process.env.LOCALAPPDATA||process.env.TEMP||'.','MyPlayer');
const LOGFILE=path.join(LOGDIR,'debug.log');
function log(s){try{fs.mkdirSync(LOGDIR,{recursive:true});fs.appendFileSync(LOGFILE,new Date().toISOString()+' '+s+'\n')}catch(e){}}
process.on('uncaughtException',e=>{
  log('UNCAUGHT '+(e&&e.stack||e));
  try{dialog.showErrorBox('Мой плеер — ошибка запуска',String((e&&e.stack)||e))}catch(x){}
});
process.on('unhandledRejection',e=>{log('REJECT '+(e&&e.stack||e))});
log('=== start packaged='+app.isPackaged+' pid='+process.pid+' argv='+process.argv.slice(0,4).join(' '));

const APP_PORT=47321;
function serve(port,cb){
  const s=http.createServer((req,res)=>{
    let p=req.url.split('?')[0];if(p==='/')p='/index.html';
    const f=path.join(root,path.normalize(p));
    if(!f.startsWith(root)){res.writeHead(403);return res.end();}
    fs.readFile(f,(e,d)=>{if(e){res.writeHead(404);return res.end();}
      res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(d);});
  });
  let tries=0;
  const die=msg=>{try{dialog.showErrorBox('Мой плеер',msg)}catch(x){}app.quit()};
  s.on('error',e=>{
    log('serve error '+e.code+' port '+port);
    try{s.close()}catch(x){}
    if(e.code==='EADDRINUSE'){
      // Порт мог остаться за только что закрытым экземпляром — пробуем ещё раз.
      // Но НИКОГДА не переезжаем на другой порт: от порта зависит origin, а с ним
      // localStorage — избранное, плейлисты, история и настройки.
      if(tries++<12){setTimeout(()=>{try{serve(port,cb)}catch(x){}},400);return}
      die('Похоже, «Мой плеер» уже запущен.\n\n'+
          'Закройте другое окно плеера (или завершите его через трей) и запустите снова.\n\n'+
          'Ваша библиотека не пострадала.');
      return;
    }
    die('Не удалось запустить локальный сервер: '+e.message);
  });
  s.listen(port,'127.0.0.1',()=>{const ap=s.address().port;log('serve listening on '+ap);cb(ap)});
}
// Поиск по каталогу YouTube Music (только названия, обложки, id).
async function yq(q,params){
  const body={context:{client:{clientName:'WEB_REMIX',clientVersion:'1.20250310.01.00',hl:'ru',gl:'DE'}},query:q};
  if(params)body.params=params;
  const r=await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false',{method:'POST',
    headers:{'Content-Type':'application/json','Origin':'https://music.youtube.com','Referer':'https://music.youtube.com/','User-Agent':UA},body:JSON.stringify(body)});
  return r.ok?await r.text():'';
}
ipcMain.handle('yt-search',async(_,q)=>{
  let t=await yq(String(q).slice(0,200),'EgWKAQIIAWoMEA4QChADEAQQCRAF').catch(()=>'');
  if(!t.includes('musicResponsiveListItemRenderer'))t=await yq(String(q).slice(0,200)).catch(()=>'');
  return t?JSON.parse(t):null;
});
// Радио YouTube Music: треки «по вайбу» вокруг заданного трека (как «Моя волна»)
function collectPanels(o,out){
  if(Array.isArray(o)){for(const x of o)collectPanels(x,out)}
  else if(o&&typeof o==='object'){
    if(o.playlistPanelVideoRenderer)out.push(o.playlistPanelVideoRenderer);
    else for(const k in o)collectPanels(o[k],out);
  }
}
function radioTracks(j){
  const found=[],out=[],seen={};
  collectPanels(j,found);
  for(const p of found){
    const vid=p.videoId;if(!vid||seen[vid])continue;seen[vid]=1;
    let title=p.title&&p.title.runs?p.title.runs.map(r=>r.text).join(''):'';
    title=title.replace(/\s*[\(\[](official|lyric|visualizer|music video|audio)[^\)\]]*[\)\]]/ig,'').trim();
    if(!title)continue;
    const by=p.longBylineText||p.shortBylineText;
    let art='';
    if(by&&by.runs){for(const r of by.runs){if(/•/.test(r.text))break;art+=r.text}}
    art=art.trim().replace(/\s+/g,' ');
    const len=p.lengthText&&p.lengthText.runs&&p.lengthText.runs[0]?p.lengthText.runs[0].text:'';
    let dur=0;const m=/^(?:(\d+):)?(\d+):(\d+)$/.exec(len||'');if(m)dur=(+m[1]||0)*3600+ +m[2]*60+ +m[3];
    const th=(p.thumbnail&&p.thumbnail.thumbnails)||[];const img=th.length?th[th.length-1].url:'';
    out.push({vid,tt:title,art,dur,img,th:img});
  }
  return out;
}
ipcMain.handle('yt-radio',async(_,vid)=>{
  try{
    const body={context:{client:{clientName:'WEB_REMIX',clientVersion:'1.20250310.01.00',hl:'ru',gl:'DE'}},
      videoId:String(vid),playlistId:'RDAMVM'+String(vid),isAudioOnly:true,enablePersistentPlaylistPanel:true};
    const r=await fetch('https://music.youtube.com/youtubei/v1/next?prettyPrint=false',{method:'POST',
      headers:{'Content-Type':'application/json','Origin':'https://music.youtube.com','Referer':'https://music.youtube.com/','User-Agent':UA},body:JSON.stringify(body)});
    if(!r.ok)return [];
    return radioTracks(await r.json());
  }catch(e){return []}
});
// ---- «Слава»: реальные просмотры трека (кэш в памяти процесса) ----
const viewCache=new Map();
const VIEW_OK_TTL=6*3600*1000,VIEW_BAD_TTL=90*1000;
// «1 844 071 307 просмотров», «1,8 млрд», «345 тыс.», «1.2M views» -> число
function parseViewText(s){
  s=String(s||'').replace(/\u00a0|\u202f/g,' ').trim().toLowerCase();
  if(!s)return 0;
  const m=/([\d][\d\s.,]*)\s*(тыс|млн|млрд|трлн|k|m|b|bn|mn)?/.exec(s);
  if(!m)return 0;
  const raw=m[1].replace(/\s/g,'');
  let num;
  if(/^\d{1,3}(\.\d{3})+$/.test(raw))num=parseFloat(raw.replace(/\./g,''));
  else if(/^\d{1,3}(,\d{3})+$/.test(raw))num=parseFloat(raw.replace(/,/g,''));
  else num=parseFloat(raw.replace(/,/g,'.'));
  if(!isFinite(num))return 0;
  const mult={тыс:1e3,k:1e3,млн:1e6,m:1e6,mn:1e6,млрд:1e9,b:1e9,bn:1e9,трлн:1e12}[m[2]]||1;
  return Math.round(num*mult);
}
// Ищем videoViewCountRenderer рекурсивно: индекс в дереве ответа не стабилен.
function findViewString(o){
  let out='';
  (function walk(x){
    if(out||!x)return;
    if(Array.isArray(x)){for(const i of x)walk(i);return}
    if(typeof x!=='object')return;
    const v=x.videoViewCountRenderer;
    if(v){
      const t=(v.viewCount&&(v.viewCount.simpleText||(v.viewCount.runs||[]).map(r=>r.text).join('')))||'';
      if(t){out=t;return}
    }
    for(const k in x)walk(x[k]);
  })(o);
  return out;
}
async function ytViews(vid){
  const now=Date.now(),hit=viewCache.get(vid);
  if(hit&&now-hit.ts<(hit.n?VIEW_OK_TTL:VIEW_BAD_TTL))return hit.n;
  const headers={'Content-Type':'application/json','Origin':'https://www.youtube.com','Referer':'https://www.youtube.com/','User-Agent':UA};
  const ctx={client:{clientName:'WEB',clientVersion:'2.20250310.01.00',hl:'ru',gl:'DE'}};
  let n=0;
  try{
    const r=await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false',{method:'POST',
      headers:headers,signal:AbortSignal.timeout(8000),body:JSON.stringify({context:ctx,videoId:vid})});
    if(r.ok)n=parseViewText(findViewString(await r.json()));
  }catch(e){log('yt-views next: '+(e&&e.message||e))}
  if(!n){
    try{
      const r=await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false',{method:'POST',
        headers:headers,signal:AbortSignal.timeout(8000),body:JSON.stringify({context:ctx,videoId:vid,contentCheckOk:true,racyCheckOk:true})});
      if(r.ok){const j=await r.json();const c=j&&j.videoDetails&&j.videoDetails.viewCount;if(c)n=Math.round(Number(c))||0}
    }catch(e){log('yt-views player: '+(e&&e.message||e))}
  }
  viewCache.set(vid,{n:n,ts:now});
  if(viewCache.size>600)viewCache.clear();
  if(n)log('yt-views '+vid+' = '+n);
  return n;
}
ipcMain.handle('yt-views',(_,vid)=>ytViews(String(vid||'').slice(0,32)));
// ---- Discord Rich Presence (в стиле Spotify) ----
const DISCORD_ID='1568733195900289196';
let rpcClient=null,rpcClientId=null,rpcReady=false,rpcBase=null,rpcLastKey='',rpcKind='',rpcType2=true,rpcNextTry=0;
function rpcDestroy(){
  try{if(rpcClient)rpcClient.destroy()}catch(e){}
  rpcClient=null;rpcClientId=null;rpcReady=false;rpcBase=null;rpcLastKey='';
}
async function rpcEnsure(id){
  if(rpcClient&&rpcClientId===id)return true;
  if(Date.now()<rpcNextTry)return false;
  rpcDestroy();
  let RPC;try{RPC=require('discord-rpc')}catch(e){log('discord-rpc module missing');return false}
  try{
    RPC.register(id);
    const c=new RPC.Client({transport:'ipc'});
    await new Promise((resolve,reject)=>{
      const to=setTimeout(()=>reject(new Error('timeout')),8000);
      c.on('ready',()=>{clearTimeout(to);resolve()});
      c.on('error',e=>{clearTimeout(to);reject(e)});
      c.login({clientId:id}).catch(e=>{clearTimeout(to);reject(e)});
    });
    rpcClient=c;rpcClientId=id;rpcReady=true;rpcNextTry=0;
    c.on('disconnected',()=>{log('rpc disconnected');rpcReady=false;rpcClient=null;rpcClientId=null;rpcBase=null;rpcLastKey=''});
    log('rpc ready for '+id);
    return true;
  }catch(e){
    log('rpc login failed: '+(e&&e.message||e));
    rpcNextTry=Date.now()+30000;   // не долбим Discord каждые 15 секунд
    try{rpcClient&&rpcClient.destroy()}catch(x){}
    rpcClient=null;rpcClientId=null;rpcReady=false;
    return false;
  }
}
// Discord требует минимум 2 символа в details/state — добиваем пробелом, а не режем смысл.
function rpcText(s,max){
  let v=String(s==null?'':s).replace(/\s+/g,' ').trim();
  if(v.length===1)v+=' ';
  return v.slice(0,max);
}
// Единая база отсчёта: прогресс-бар не «плывёт» при каждом обновлении presence.
function rpcTimestamps(t){
  const now=Date.now();
  const rate=Math.max(0.25,Math.min(4,Number(t.speed)||1));
  if(!t.playing||!(t.dur>0)){rpcBase=null;return null}
  const pos=Math.max(0,Number(t.pos)||0);
  if(rpcBase&&(rpcBase.id!==t.id||rpcBase.rate!==rate))rpcBase=null;   // другой трек или скорость
  if(rpcBase){
    const elapsed=Math.max(0,(now-rpcBase.at)/1000*rpcBase.rate);
    if(Math.abs(pos-(rpcBase.pos+elapsed))>3)rpcBase=null;   // перемотка или рассинхрон
  }
  if(!rpcBase)rpcBase={id:t.id,pos:pos,at:now,rate:rate,playing:true};
  const posNow=Math.max(0,rpcBase.pos+(now-rpcBase.at)/1000*rpcBase.rate);
  const dur=Number(t.dur)||0;
  if(posNow>=dur)return null;
  return {
    start:Math.round(rpcBase.at-rpcBase.pos/rpcBase.rate*1000),
    end:Math.round(rpcBase.at+(dur-rpcBase.pos)/rpcBase.rate*1000)
  };
}
// type:2 — «Слушает <приложение>», как у Spotify. discord-rpc@4 это поле не умеет,
// поэтому отправляем SET_ACTIVITY напрямую, с откатом на setActivity («Играет»).
async function rpcSend(act){
  if(rpcType2){
    try{
      await rpcClient.request('SET_ACTIVITY',{pid:process.pid,activity:act});
      if(rpcKind!=='listening')log('rpc: тип «Слушает» (2) поддерживается');
      rpcKind='listening';
      return 'listening';
    }catch(e){
      rpcType2=false;
      log('rpc: type=2 не принят ('+(e&&e.message||e)+') — перехожу на «Играет»');
    }
  }
  const a=act.assets||{};
  await rpcClient.setActivity({
    details:act.details,state:act.state,buttons:act.buttons,
    largeImageKey:a.large_image,largeImageText:a.large_text,
    smallImageKey:a.small_image,smallImageText:a.small_text,
    startTimestamp:act.timestamps&&act.timestamps.start,
    endTimestamp:act.timestamps&&act.timestamps.end
  });
  rpcKind='playing';
  return 'playing';
}
// Собираем активность отдельно от отправки — её можно проверить без запущенного Discord.
function rpcActivity(t){
  t=t||{};
  const playing=!!t.playing;
  const title=rpcText(t.title||'Мой плеер',128)||'Мой плеер';
  const artist=rpcText(t.artist||'Слушаю музыку',128)||'Слушаю музыку';
  const vid=/^[A-Za-z0-9_-]{5,20}$/.test(String(t.id||''))?String(t.id):'';
  const ts=rpcTimestamps({id:vid,dur:Number(t.dur)||0,pos:Number(t.pos)||0,playing:playing,speed:t.speed});
  // Кнопки, как у Spotify: ссылка на трек и поиск исполнителя.
  const buttons=[];
  if(vid)buttons.push({label:'Открыть трек',url:'https://music.youtube.com/watch?v='+vid});
  if(t.artist)buttons.push({label:'Найти исполнителя',url:'https://music.youtube.com/search?q='+encodeURIComponent(artist.slice(0,80))});
  const img=(t.thumb&&/^https?:\/\//i.test(String(t.thumb)))?String(t.thumb):'';
  // Порядок попыток: обложка -> логотип -> без кнопок -> совсем без картинок.
  const attempts=[];
  if(img)attempts.push({assets:{large_image:img,large_text:artist+' · MyPlayer',small_image:'logo',small_text:'MyPlayer'},buttons:buttons});
  attempts.push({assets:{large_image:'logo',large_text:'MyPlayer',small_image:'logo',small_text:'MyPlayer'},buttons:buttons});
  if(buttons.length)attempts.push({assets:{large_image:'logo',large_text:'MyPlayer'},buttons:[]});
  attempts.push({assets:null,buttons:[]});
  return {title:title,artist:artist,vid:vid,ts:ts,buttons:buttons,img:img,attempts:attempts,playing:playing};
}
ipcMain.handle('rpc',async(_,p)=>{
  try{
    if(!p||!p.enabled){rpcDestroy();return false}
    if(!(await rpcEnsure(DISCORD_ID)))return false;
    const A=rpcActivity(p.track);
    const key=[A.title,A.artist,A.vid,A.ts?Math.floor(A.ts.start/1000):'x',A.playing?1:0].join('|');
    for(const at of A.attempts){
      const act={type:2,details:A.title,state:A.artist,instance:false};
      if(A.ts)act.timestamps={start:A.ts.start,end:A.ts.end};
      if(at.assets)act.assets=at.assets;
      if(at.buttons&&at.buttons.length)act.buttons=at.buttons;
      try{
        const how=await rpcSend(act);
        if(key!==rpcLastKey||rpcKind!==how){
          rpcLastKey=key;
          log('rpc ok '+how+' ('+(at.assets&&A.img&&at.assets.large_image===A.img?'cover':'logo')+', кнопок: '+((at.buttons&&at.buttons.length)||0)+')');
        }
        return true;
      }catch(e){log('rpc attempt failed: '+(e&&e.message||e))}
    }
    return true;
  }catch(e){log('rpc handler error: '+(e&&e.message||e));return false}
});
// ---- yt-dlp: не носим в установщике, скачиваем при первом запуске в userData ----
const YTDLP_URL='https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';
let ytdlpPath=null,ytdlpJob=null;
function ytdlpCandidates(){
  return [
    path.join(app.getPath('userData'),'bin','yt-dlp.exe'),                                        // скачанный
    app.isPackaged?path.join(process.resourcesPath,'yt-dlp.exe'):path.join(__dirname,'bin','yt-dlp.exe'), // если всё-таки положили рядом
    path.join(process.env.APPDATA||'','Python','Python313','Scripts','yt-dlp.exe'),               // системный из Python
    path.join(process.env.APPDATA||'','Python','Scripts','yt-dlp.exe'),
    'yt-dlp'                                                                                       // из PATH
  ];
}
function findYtdlp(){
  for(const p of ytdlpCandidates()){try{fs.accessSync(p,fs.constants.X_OK);return p}catch(e){}}
  return null;
}
function ytdlpSend(msg){try{if(win&&!win.isDestroyed())win.webContents.send('ytdlp-progress',msg)}catch(e){}}
async function ensureYtdlp(){
  if(ytdlpPath&&fs.existsSync(ytdlpPath))return ytdlpPath;
  const found=findYtdlp();
  if(found){ytdlpPath=found;log('yt-dlp найден: '+found);return found}
  if(ytdlpJob)return ytdlpJob;
  ytdlpJob=(async()=>{
    const dst=path.join(app.getPath('userData'),'bin','yt-dlp.exe');
    const part=dst+'.part';
    fs.mkdirSync(path.dirname(dst),{recursive:true});
    log('yt-dlp скачиваю: '+YTDLP_URL);
    ytdlpSend({pct:0,phase:'start'});
    const r=await fetch(YTDLP_URL,{redirect:'follow',signal:AbortSignal.timeout(180000)});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const total=Number(r.headers.get('content-length'))||0;
    const chunks=[];let got=0,last=0;
    for await(const ch of r.body){
      chunks.push(ch);got+=ch.length;
      const now=Date.now();
      if(now-last>300){last=now;ytdlpSend({pct:total?Math.round(got/total*100):0,mb:+(got/1048576).toFixed(1)})}
    }
    const buf=Buffer.concat(chunks);
    if(buf.length<1024*1024)throw new Error('файл слишком мал: '+buf.length+' Б');
    fs.writeFileSync(part,buf);
    fs.renameSync(part,dst);          // появляется целиком, без полузаписанных файлов
    ytdlpPath=dst;
    log('yt-dlp скачан: '+buf.length+' Б');
    ytdlpSend({pct:100,done:true});
    return dst;
  })();
  try{return await ytdlpJob}
  catch(e){
    log('yt-dlp скачать не удалось: '+(e&&e.message||e));
    try{fs.unlinkSync(path.join(app.getPath('userData'),'bin','yt-dlp.exe.part'))}catch(x){}
    ytdlpJob=null;                     // следующая попытка — заново
    return null;
  }
}
ipcMain.handle('ytdlp-status',()=>({ready:!!findYtdlp(),path:ytdlpPath||''}));
function pickTmp(){
  const os=require('os');
  const cands=[path.join(app.getPath('userData'),'ytdlp-tmp'),path.join(process.env.LOCALAPPDATA||'','MyPlayer','ytdlp-tmp'),path.join(os.tmpdir(),'MyPlayer-ytdlp')];
  for(const d of cands){
    try{fs.mkdirSync(d,{recursive:true});const probe=path.join(d,'.w');fs.writeFileSync(probe,'1');fs.unlinkSync(probe);return d}catch(e){}
  }
  return os.tmpdir();
}
// Причина сбоя yt-dlp -> понятная подсказка в интерфейсе.
// false — отдаём трек встроенному плееру, остальное — показываем пользователю.
function classifyYtdlp(msg,killed){
  const m=String(msg||'').toLowerCase();
  if(killed)return 'timeout';
  if(/sign in to confirm|not a bot|bot check|confirm you.{0,3}re not a bot|cookies/.test(m))return 'bot';
  if(/not available in your country|blocked it in your country|geo.?restrict/.test(m))return 'region';
  if(/timed out|timeout|esockettimedout|etimedout|read timed out/.test(m))return 'timeout';
  if(/getaddrinfo|enotfound|econnrefused|econnreset|ehostunreach|proxy|tunnel connection|network is unreachable/.test(m))return 'network';
  if(/private video|video unavailable|has been removed|no longer available|account.*terminated|removed by the uploader/.test(m))return 'unavailable';
  if(/unable to extract|failed to extract|nsig|signature|player response/.test(m))return 'extract';
  return 'other';
}
const YTDLP_TIMEOUT=18000;
ipcMain.handle('yt-audio',async(_,vid)=>{
  const id=String(vid||'');
  if(!/^[A-Za-z0-9_-]{5,20}$/.test(id))return {error:'badid'};
  const bin=await ensureYtdlp();
  if(!bin)return {error:'nodlp'};
  const tmp=pickTmp();
  const env=Object.assign({},process.env,{TEMP:tmp,TMP:tmp,TMPDIR:tmp});
  const t0=Date.now();
  log('yt-audio bin='+bin+' tmp='+tmp);
  try{
    const {stdout}=await execFileAsync(bin,[
      '-f','bestaudio','-g','--no-warnings',
      'https://www.youtube.com/watch?v='+id
    ],{maxBuffer:1024*1024,env:env,cwd:tmp,windowsHide:true,timeout:YTDLP_TIMEOUT,killSignal:'SIGKILL'});
    const url=stdout.toString().trim().split('\n')[0]||'';
    log('yt-audio ok in '+(Date.now()-t0)+'ms');
    return url?{url}:{error:'empty'};
  }catch(e){
    // stderr yt-dlp информативнее, чем текст ошибки execFile
    const raw=String((e&&e.stderr)||(e&&e.message)||'');
    const kind=classifyYtdlp(raw,!!(e&&(e.killed||e.signal)));
    log('yt-audio error kind='+kind+' in '+(Date.now()-t0)+'ms: '+raw.replace(/\s+/g,' ').slice(0,300));
    return {error:kind,detail:raw.replace(/\s+/g,' ').slice(0,240)};
  }
});
// ---- настройки, влияющие на главный процесс ----
ipcMain.handle('set-tray-mode',(_,v)=>{trayMode=!!v;return trayMode});
ipcMain.handle('get-tray-mode',()=>trayMode);
ipcMain.handle('set-login',(_,v)=>{try{app.setLoginItemSettings({openAtLogin:!!v});}catch(e){}return true});
ipcMain.handle('get-login',()=>{try{return app.getLoginItemSettings().openAtLogin}catch(e){return false}});
ipcMain.handle('app-quit',()=>{quitting=true;app.quit()});
ipcMain.handle('win-minimize',()=>{if(win)win.minimize()});
ipcMain.handle('win-hide',()=>{if(win)win.hide()});
// Разрешение на захват звука компьютера выдаётся на 5 секунд после этого вызова.
ipcMain.handle('allow-capture',()=>{captureAsk=Date.now();return true});
// ---- F6: экспорт и импорт библиотеки (файл выбирает пользователь) ----
ipcMain.handle('library-export',async(_,data)=>{
  try{
    const name='MyPlayer-library-'+new Date().toISOString().slice(0,10)+'.json';
    const r=await dialog.showSaveDialog(win,{title:'Сохранить библиотеку',
      defaultPath:path.join(app.getPath('documents'),name),
      filters:[{name:'JSON',extensions:['json']}]});
    if(r.canceled||!r.filePath)return {ok:false,canceled:true};
    fs.writeFileSync(r.filePath,JSON.stringify(data,null,2),'utf8');
    log('library export -> '+r.filePath);
    return {ok:true,path:r.filePath};
  }catch(e){
    log('library export error: '+(e&&e.message||e));
    return {ok:false,error:String((e&&e.message)||e).slice(0,200)};
  }
});
ipcMain.handle('library-import',async()=>{
  try{
    const r=await dialog.showOpenDialog(win,{title:'Загрузить библиотеку',
      properties:['openFile'],filters:[{name:'JSON',extensions:['json']}]});
    if(r.canceled||!r.filePaths||!r.filePaths.length)return {ok:false,canceled:true};
    const txt=fs.readFileSync(r.filePaths[0],'utf8');
    const data=JSON.parse(txt);
    log('library import <- '+r.filePaths[0]);
    return {ok:true,data:data,path:r.filePaths[0]};
  }catch(e){
    log('library import error: '+(e&&e.message||e));
    return {ok:false,error:String((e&&e.message)||e).slice(0,200)};
  }
});
// ---- F15: кнопки и прогресс в панели задач ----
function thumbImg(name){
  try{
    const p=app.isPackaged?path.join(process.resourcesPath,'tray',name):path.join(__dirname,'build','tray',name);
    const i=nativeImage.createFromPath(p);
    return i.isEmpty()?null:i;
  }catch(e){return null}
}
function updateThumbar(playing){
  try{
    if(!win||win.isDestroyed())return;
    const mk=(file,channel,tip)=>{
      const icon=thumbImg(file);
      if(!icon)return null;
      return {tooltip:tip,icon:icon,click:()=>{if(win&&!win.isDestroyed())win.webContents.send(channel)}};
    };
    const buttons=[
      mk('prev.png','media-prev','Предыдущий'),
      mk(playing?'pause.png':'play.png','media-play-pause',playing?'Пауза':'Играть'),
      mk('next.png','media-next','Следующий')
    ].filter(Boolean);
    win.setThumbarButtons(buttons);
  }catch(e){log('thumbar: '+(e&&e.message||e))}
}
ipcMain.handle('taskbar',(_,p)=>{
  try{
    if(!win||win.isDestroyed())return false;
    const t=p||{};
    if(typeof t.progress==='number')win.setProgressBar(t.progress<0?-1:Math.max(0,Math.min(1,t.progress)));
    if(t.playing!==undefined)updateThumbar(!!t.playing);
    return true;
  }catch(e){log('taskbar: '+(e&&e.message||e));return false}
});
// ---- F16: уведомление при смене трека ----
async function notifyCover(url,id){
  try{
    if(!url||!/^https?:\/\//i.test(String(url)))return null;
    const key=String(id||'x').replace(/[^A-Za-z0-9_-]/g,'').slice(0,40)||'x';
    const dst=path.join(app.getPath('userData'),'notify-'+key+'.jpg');
    if(fs.existsSync(dst))return dst;
    const r=await fetch(url,{signal:AbortSignal.timeout(8000)});
    if(!r.ok)return null;
    const b=Buffer.from(await r.arrayBuffer());
    if(b.length<512||b.length>4*1024*1024)return null;
    fs.writeFileSync(dst,b);
    return dst;
  }catch(e){log('notify cover: '+(e&&e.message||e));return null}
}
ipcMain.handle('notify-track',async(_,p)=>{
  try{
    if(!Notification.isSupported())return false;
    const t=p||{};
    const icon=await notifyCover(t.thumb,t.id);
    const n=new Notification({
      title:String(t.title||'Мой плеер').slice(0,120),
      body:String(t.artist||'Мой плеер').slice(0,120),
      icon:icon||ICON,
      silent:true
    });
    n.on('click',()=>showWin());
    n.show();
    return true;
  }catch(e){log('notify: '+(e&&e.message||e));return false}
});
// ---- F12: локальная медиатека ----
function walkAudio(dir,out,limit){
  let list;
  try{list=fs.readdirSync(dir,{withFileTypes:true})}catch(e){return}
  for(const d of list){
    if(out.length>=limit)return;
    const full=path.join(dir,d.name);
    if(d.isDirectory()){
      if(/^(node_modules|\$RECYCLE\.BIN|System Volume Information)$/i.test(d.name))continue;
      walkAudio(full,out,limit);
    }else if(AUDIO_RE.test(d.name)){
      out.push(full);
    }
  }
}
ipcMain.handle('pick-music-folder',async()=>{
  try{
    const r=await dialog.showOpenDialog(win,{title:'Папка с музыкой',properties:['openDirectory']});
    if(r.canceled||!r.filePaths||!r.filePaths.length)return {ok:false,canceled:true};
    const files=[];
    walkAudio(r.filePaths[0],files,5000);
    log('music folder: '+r.filePaths[0]+' -> '+files.length+' файлов');
    return {ok:true,folder:r.filePaths[0],files:files};
  }catch(e){
    log('pick folder: '+(e&&e.message||e));
    return {ok:false,error:String((e&&e.message)||e).slice(0,200)};
  }
});
ipcMain.handle('scan-music-folder',(_,dir)=>{
  try{
    if(!dir||typeof dir!=='string'||!fs.existsSync(dir))return {ok:false,error:'нет папки'};
    const files=[];
    walkAudio(dir,files,5000);
    return {ok:true,folder:dir,files:files};
  }catch(e){return {ok:false,error:String((e&&e.message)||e).slice(0,200)}}
});
// ---- импорт плейлиста YouTube по ссылке (--flat-playlist: без скачивания) ----
const PLAYLIST_LIMIT=300;
ipcMain.handle('playlist-import',async(_,url)=>{
  const u=String(url||'').trim();
  if(!/^https?:\/\//i.test(u)||!/youtube\.com|youtu\.be/i.test(u))return {ok:false,error:'badurl'};
  const bin=await ensureYtdlp();
  if(!bin)return {ok:false,error:'nodlp'};
  const tmp=pickTmp();
  const env=Object.assign({},process.env,{TEMP:tmp,TMP:tmp,TMPDIR:tmp});
  const t0=Date.now();
  try{
    const {stdout}=await execFileAsync(bin,[
      '--flat-playlist','--dump-single-json','--no-warnings',
      '-I','1:'+PLAYLIST_LIMIT, u
    ],{maxBuffer:64*1024*1024,env:env,cwd:tmp,windowsHide:true,timeout:120000,killSignal:'SIGKILL'});
    const j=JSON.parse(stdout.toString());
    const entries=Array.isArray(j.entries)?j.entries:[];
    const tracks=[],seen={};
    for(const e of entries){
      if(!e||!e.id)continue;
      const vid=String(e.id);
      if(!/^[A-Za-z0-9_-]{5,20}$/.test(vid)||seen[vid])continue;
      seen[vid]=1;
      const th='https://i.ytimg.com/vi/'+vid+'/mqdefault.jpg';
      tracks.push({
        vid:vid,
        tt:String(e.title||vid).slice(0,200),
        art:String(e.uploader||e.channel||e.artist||e.creator||'').slice(0,120),
        dur:Math.round(Number(e.duration)||0),
        th:th,img:th
      });
    }
    log('playlist import: "'+String(j.title||'').slice(0,60)+'" -> '+tracks.length+' треков за '+(Date.now()-t0)+'ms');
    if(!tracks.length)return {ok:false,error:'empty'};
    return {ok:true,title:String(j.title||'').slice(0,120),count:tracks.length,tracks:tracks};
  }catch(e){
    const raw=String((e&&e.stderr)||(e&&e.message)||'');
    const kind=classifyYtdlp(raw,!!(e&&(e.killed||e.signal)));
    log('playlist import error kind='+kind+': '+raw.replace(/\s+/g,' ').slice(0,300));
    return {ok:false,error:kind,detail:raw.replace(/\s+/g,' ').slice(0,240)};
  }
});

function showWin(){
  if(!win)return;
  if(win.isMinimized())win.restore();
  win.show();win.focus();
}
// ---- медиа-клавиши клавиатуры и наушников (работают и без фокуса на окне) ----
function mediaKey(accel,channel){
  try{
    const ok=globalShortcut.register(accel,()=>{
      log('media key '+accel);
      if(win&&!win.isDestroyed())win.webContents.send(channel);
    });
    if(!ok)log('media key занят другой программой: '+accel);
  }catch(e){log('media key ошибка '+accel+': '+(e&&e.message||e))}
}
function registerMediaKeys(){
  mediaKey('MediaPlayPause','media-play-pause');
  mediaKey('MediaNextTrack','media-next');
  mediaKey('MediaPreviousTrack','media-prev');
  mediaKey('MediaStop','media-stop');
}
function createTray(){
  if(tray)return;
  let img=nativeImage.createFromPath(ICON);
  if(img.isEmpty()){try{img=nativeImage.createFromPath(path.join(process.resourcesPath||'','icon.png'))}catch(e){}}
  log('icon path='+ICON+' empty='+(img&&img.isEmpty()));
  try{
    tray=new Tray(img);
  }catch(e){
    log('tray failed: '+(e&&e.message||e));
    trayMode=false;
    return;
  }
  const menu=Menu.buildFromTemplate([
    {label:'Открыть плеер',click:showWin},
    {label:'Настройки…',click:()=>{showWin();if(win)win.webContents.send('open-settings')}},
    {type:'separator'},
    {label:'Выйти',click:()=>{quitting=true;app.quit()}}
  ]);
  tray.setToolTip('Мой плеер');
  tray.setContextMenu(menu);
  tray.on('click',showWin);
  tray.on('double-click',showWin);
  log('tray created');
}

// ---- автообновление с GitHub Releases ----
let updaterReady=false;
function updaterSend(msg){try{if(win&&!win.isDestroyed())win.webContents.send('update-state',msg)}catch(e){}}
function setupUpdater(){
  if(!app.isPackaged){log('обновления: пропуск, режим разработки');return}
  let up;
  try{up=require('electron-updater').autoUpdater}catch(e){log('electron-updater не найден: '+(e&&e.message||e));return}
  try{
    up.autoDownload=true;
    up.autoInstallOnAppQuit=true;
    up.logger={info:m=>log('upd '+m),warn:m=>log('upd ! '+m),error:m=>log('upd ERR '+m),debug:()=>{}};
    up.on('checking-for-update',()=>{log('upd: проверяю');updaterSend({state:'checking'})});
    up.on('update-available',i=>{log('upd: доступно '+i.version);updaterSend({state:'available',version:i.version})});
    up.on('update-not-available',()=>{log('upd: обновлений нет');updaterSend({state:'none'})});
    up.on('download-progress',p=>{updaterSend({state:'downloading',pct:Math.round(p.percent||0)})});
    up.on('update-downloaded',i=>{log('upd: скачано '+i.version);updaterSend({state:'downloaded',version:i.version})});
    up.on('error',e=>{log('upd: ошибка '+(e&&e.message||e));updaterSend({state:'error',message:String(e&&e.message||e).slice(0,200)})});
    updaterReady=true;
    setTimeout(()=>{up.checkForUpdates().catch(e=>log('upd: check '+((e&&e.message)||e)))},4000);
    // плюс перепроверка раз в 6 часов — на случай, если плеер не закрывают сутками
    setInterval(()=>{up.checkForUpdates().catch(e=>log('upd: check '+((e&&e.message)||e)))},6*60*60*1000);
    log('upd: обновления включены, версия '+app.getVersion());
  }catch(e){log('upd: setup '+((e&&e.message)||e))}
}
ipcMain.handle('update-info',()=>({packaged:app.isPackaged,ready:updaterReady,version:app.getVersion()}));
ipcMain.handle('update-check',async()=>{
  if(!updaterReady)return {ok:false,reason:'off'};
  try{
    const r=await require('electron-updater').autoUpdater.checkForUpdates();
    return {ok:true,version:(r&&r.updateInfo&&r.updateInfo.version)||''};
  }catch(e){return {ok:false,reason:String((e&&e.message)||e).slice(0,200)}}
});
ipcMain.handle('update-install',()=>{
  try{require('electron-updater').autoUpdater.quitAndInstall();return true}catch(e){log('upd: install '+((e&&e.message)||e));return false}
});

// Один экземпляр: две копии делят один кэш Chromium — отсюда были ошибки 0x5 и
// несоздававшийся трей. Если лок получить не удалось, продолжаем без него, чтобы
// приложение никогда не выходило молча без окна (так уже случалось на части систем).
const singleLock=app.requestSingleInstanceLock();
if(singleLock){
  app.on('second-instance',()=>{log('second instance -> показываю окно');showWin()});
}else{
  log('single-instance lock не получен — продолжаю без него');
}
app.whenReady().then(()=>{
  log('app ready');
  // F12: отдаём файлы по mplayer://local/?p=<путь>
  // Content-Length и Range обязательны: без них Chromium считает поток безразмерным
  // и сообщает длительность Infinity, из-за чего полоса показывала «-Infinity:NaN».
  try{
    const AUDIO_MIME={'.mp3':'audio/mpeg','.flac':'audio/flac','.m4a':'audio/mp4','.aac':'audio/aac','.ogg':'audio/ogg','.opus':'audio/ogg','.wav':'audio/wav','.wma':'audio/x-ms-wma','.aiff':'audio/aiff','.alac':'audio/mp4','.mp4':'audio/mp4','.webm':'audio/webm'};
    protocol.handle('mplayer',(req)=>{
      try{
        const u=new URL(req.url);
        const p=decodeURIComponent(u.searchParams.get('p')||'');
        if(!p||!AUDIO_RE.test(p))return new Response('forbidden',{status:403});
        let st;
        try{st=fs.statSync(p)}catch(e){return new Response('not found',{status:404})}
        if(!st.isFile())return new Response('not found',{status:404});
        const size=st.size;
        const base={
          'Content-Type':AUDIO_MIME[path.extname(p).toLowerCase()]||'application/octet-stream',
          'Accept-Ranges':'bytes',
          'Cache-Control':'no-store'};
        const range=req.headers.get('range');
        if(range){
          const m=/^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
          if(m&&(m[1]||m[2])){
            let start,end;
            if(m[1]){start=parseInt(m[1],10);end=m[2]?parseInt(m[2],10):size-1}
            else{start=Math.max(0,size-parseInt(m[2],10));end=size-1}
            if(!isFinite(start)||start<0||start>=size||end<start)
              return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
            if(end>=size)end=size-1;
            return new Response(Readable.toWeb(fs.createReadStream(p,{start:start,end:end})),{
              status:206,
              headers:Object.assign({},base,{
                'Content-Range':'bytes '+start+'-'+end+'/'+size,
                'Content-Length':String(end-start+1)})});
          }
        }
        return new Response(Readable.toWeb(fs.createReadStream(p)),{
          status:200,
          headers:Object.assign({},base,{'Content-Length':String(size)})});
      }catch(e){log('mplayer: '+(e&&e.message||e));return new Response('error',{status:500})}
    });
  }catch(e){log('protocol handle: '+(e&&e.message||e))}
  createTray();
  serve(APP_PORT,port=>{
      session.defaultSession.webRequest.onHeadersReceived({urls:['https://*.googleusercontent.com/*','https://*.ytimg.com/*']},(d,cb)=>{
        const h=d.responseHeaders||{};for(const k of Object.keys(h))if(k.toLowerCase()==='access-control-allow-origin')delete h[k];
        h['Access-Control-Allow-Origin']=['*'];cb({responseHeaders:h});});
      // «Бит»: слушаем звук компьютера только для анализа (ничего не сохраняется).
      // Захват выдаётся лишь по свежему запросу нашего же рендерера из главного кадра.
      session.defaultSession.setDisplayMediaRequestHandler((req,cb)=>{
        if(!captureAllowed(req)){log('display-media отклонён');cb({});return}
        captureAsk=0;
        desktopCapturer.getSources({types:['screen']}).then(src=>cb({video:src[0],audio:'loopback'})).catch(()=>cb({}));
      },{useSystemPicker:false});
      try{
        win=new BrowserWindow({width:1280,height:800,minWidth:900,minHeight:620,backgroundColor:'#0b0a0c',autoHideMenuBar:true,title:'Мой плеер',icon:ICON,show:false,
          webPreferences:{autoplayPolicy:'no-user-gesture-required',preload:path.join(__dirname,'preload.js')}});
      }catch(e){
        log('window create failed '+(e&&e.stack||e));
        try{dialog.showErrorBox('Мой плеер','Не удалось создать окно: '+(e&&e.message||e))}catch(x){}
        app.quit();return;
      }
      log('window created');
      registerMediaKeys();
      updateThumbar(false);
      setupUpdater();
      win.once('ready-to-show',()=>{log('ready-to-show');if(win)win.show()});
      setTimeout(()=>{if(win&&!win.isVisible()){log('force show timeout');win.show()}},6000);
      win.webContents.on('did-finish-load',()=>log('did-finish-load'));
      win.webContents.on('did-fail-load',(e,code,desc,url)=>log('did-fail-load '+code+' '+desc+' '+url));
      win.webContents.on('render-process-gone',(e,d)=>log('render-process-gone '+JSON.stringify(d)));
      win.webContents.setUserAgent(UA);
      win.setMenuBarVisibility(false);
      win.webContents.setWindowOpenHandler(({url})=>{
        // Наружу отдаём только http/https: file:// и служебные схемы (ms-*, search-*) не должны уходить в систему.
        if(/^https?:\/\//i.test(String(url||'')))shell.openExternal(url);
        else log('openExternal отклонён: '+String(url).slice(0,120));
        return{action:'deny'};
      });
      win.on('close',e=>{
        if(!quitting&&trayMode&&tray){e.preventDefault();win.hide();log('hidden to tray')}
      });
      win.on('closed',()=>{win=null;log('window closed')});
      win.loadURL('http://127.0.0.1:'+port+'/index.html').catch(e=>{log('loadURL failed '+(e&&e.message||e));if(win)win.show()});
    });
}).catch(e=>{
  log('startup failed '+(e&&e.stack||e));
  try{dialog.showErrorBox('Мой плеер — ошибка запуска',String((e&&e.stack)||e))}catch(x){}
  app.quit();
});
app.on('before-quit',()=>{quitting=true;try{globalShortcut.unregisterAll()}catch(e){}});
app.on('window-all-closed',()=>{ if(quitting||!trayMode) app.quit(); });

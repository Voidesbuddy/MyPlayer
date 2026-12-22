(function(){
var $=function(i){return document.getElementById(i)},au=$('au');
function ld(n,d){try{return JSON.parse(localStorage.getItem(n))||d}catch(e){return d}}
function sv(n,v){try{localStorage.setItem(n,JSON.stringify(v))}catch(e){}}
var fav=ld('fav',[]),pls=ld('pls',{}),Sr=[],Q=[],qi=-1,cur=null,mode='',L=[],plain=false,offs=0,act=-1,seq=0,view='s',openPl=null,sMsg='Введите название песни или исполнителя',
 yt=null,ytS=-1,pend=null,bpm=120,beatOff=0,pu=0,avgB=0,ac=[210,30,45],acHue=350,ctx,an,fd,an2,fd2,loopOn=false,taps=[],audioSeq=0,lastSwitch=0,loading=false,stallT1=0,stallT2=0,startedSeq=-1,pendingKind='',
 repeatMode=0,shuffle=false,played={},playedFor=null;
function resetPlayed(){played={};playedFor=Q}
// Следующий индекс: с перемешиванием берём случайный непрослушанный,
// без него — по порядку. Повтор всей очереди включается в конце.
function nextIndex(){
 if(!Q.length)return -1;
 if(playedFor!==Q)resetPlayed();
 if(Q.length===1)return (shuffle||repeatMode===1)?0:-1;
 if(shuffle){
  played[qi]=1;
  var pool=[],i;
  for(i=0;i<Q.length;i++)if(!played[i]&&i!==qi)pool.push(i);
  if(!pool.length){
   if(repeatMode!==1)return -1;
   for(i=0;i<Q.length;i++)if(i!==qi)pool.push(i);
   if(!pool.length)return qi;
  }
  return pool[Math.floor(Math.random()*pool.length)];
 }
 if(qi+1<Q.length)return qi+1;
 return repeatMode===1?0:-1;
}
var bars=$('bars');for(var i=0;i<26;i++)bars.appendChild(document.createElement('i'));
function esc(t){return String(t).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function fmt(s){s=+s;if(!isFinite(s)||s<0)s=0;s=Math.floor(s);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
function flash(m){var d=$('tst');d.textContent=m;d.style.opacity=1;d.style.transform='translateX(-50%) translateY(0)';clearTimeout(flash.t);flash.t=setTimeout(function(){d.style.opacity=0;d.style.transform='translateX(-50%) translateY(8px)'},2800)}
function mini(t){return{vid:t.vid,tt:t.tt,art:t.art,img:t.img,th:t.th,dur:t.dur,p:t.p,loc:t.loc}}
// ---- F12: локальные файлы ----
var LOC=ld('local',[]),locFolder=ld('locFolder','');
var NOART='data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44"><rect width="44" height="44" fill="#2a2a2d"/><text x="22" y="31" font-size="21" text-anchor="middle" fill="#ff7a7e">♪</text></svg>');
function hstr(s){var h=0;s=String(s);for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return Math.abs(h).toString(36)}
function locFromPath(p){
 var name=String(p).replace(/^.*[\\\/]/,'').replace(/\.[^.]+$/,'');
 var parts=name.split(' - ');
 var art=parts.length>1?parts[0].trim():'';
 var tt=(parts.length>1?parts.slice(1).join(' - '):name).replace(/_/g,' ').trim();
 return {vid:'lp:'+hstr(p),tt:tt||name,art:art,p:p,th:'',img:'',dur:0,loc:true};
}
function addLocFiles(files){
 var seen={};LOC.forEach(function(t){seen[t.p]=1});
 var add=0;
 (files||[]).forEach(function(p){if(!p||seen[p])return;seen[p]=1;LOC.push(locFromPath(p));add++});
 if(add){sv('local',LOC);flash('Добавлено треков: '+add)}else flash('Новых файлов не найдено');
 if(view==='l')panel();
}
function addFolder(){
 if(!window.api||!window.api.pickMusicFolder){flash('Доступно только в приложении');return}
 flash('Выберите папку…');
 window.api.pickMusicFolder().then(function(r){
  if(!r||!r.ok){if(!(r&&r.canceled))flash('Не удалось прочитать папку');return}
  locFolder=r.folder||'';sv('locFolder',locFolder);
  addLocFiles(r.files);
 }).catch(function(){flash('Не удалось прочитать папку')});
}
function rescanFolder(){
 var f=ld('locFolder','')||locFolder;
 if(!f){flash('Папка ещё не выбрана — нажмите «Добавить папку»');return}
 if(!window.api||!window.api.scanMusicFolder){flash('Доступно только в приложении');return}
 window.api.scanMusicFolder(f).then(function(r){
  if(!r||!r.ok){flash('Папка недоступна');return}
  addLocFiles(r.files);
 }).catch(function(){flash('Не удалось обновить')});
}
function clearLoc(){
 if(!LOC.length){flash('Список и так пуст');return}
 if(!confirm('Убрать все локальные файлы из библиотеки? Сами файлы на диске не удаляются.'))return;
 LOC=[];sv('local',[]);if(view==='l')panel();flash('Список локальных файлов очищен');
}
// ---- настройки ----
var DEF={blur:5,size:100,vol:70,autoaccent:true,accent:'#ff3b4e',cover:true,fx:true,viz:true,snow:true,smooth:true,anim:true,next:true,tray:true,login:false,rec:true,autorec:true,rpc:true,rpccover:true,speed:1,preservePitch:false,views:true,shuffle:false,repeat:0,resume:true,notify:true,taskbar:true,ny:true};
var S=Object.assign({},DEF,ld('settings',{}));
if(!S.rpcMigrated){S.rpc=true;S.rpcMigrated=true;try{sv('settings',S)}catch(e){}}
function saveS(){sv('settings',S)}
var RATES=[0.5,0.75,1,1.25,1.5,1.75,2];
function rateLabel(r){r=+r||1;return String(Math.round(r*100)/100).replace('.',',')+'×'}
function applyRate(){
 var r=Math.max(0.25,Math.min(4,+S.speed||1));
 var pp=!!S.preservePitch;
 try{au.playbackRate=r;au.preservesPitch=pp;au.mozPreservesPitch=pp;au.webkitPreservesPitch=pp}catch(e){}
 try{if(window.YT&&yt&&yt.setPlaybackRate)yt.setPlaybackRate(r)}catch(e){}
 var b=$('rate');if(b)b.textContent=rateLabel(r);
}
function setRate(r){S.speed=Math.max(0.25,Math.min(4,+r||1));saveS();applyRate()}
function hex2rgb(h){h=String(h||'').replace('#','');if(h.length===3)h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];var n=parseInt(h,16)||0;return[(n>>16)&255,(n>>8)&255,n&255]}
function applyS(){
 var r=document.documentElement.style;
 r.setProperty('--ln-blur',S.blur+'px');r.setProperty('--ln-scale',(S.size/100));
 document.body.classList.toggle('no-viz',!S.viz);document.body.classList.toggle('no-snow',!S.snow);document.body.classList.toggle('no-fx',!S.fx);document.body.classList.toggle('no-cover',!S.cover);document.body.classList.toggle('no-anim',!S.anim);
 au.volume=(+S.vol||70)/100;
 var vs=$('vol');if(vs){vs.value=S.vol;vs.style.setProperty('--v',S.vol+'%')}
 if(S.autoaccent){setAc(ac)}else{setAc(hex2rgb(S.accent))}
 if(window.api){try{window.api.setTrayMode(!!S.tray);window.api.setLogin(!!S.login)}catch(e){}}
 try{applyRate()}catch(e){}
 try{rpcPush(true)}catch(e){}
}
function fillS(){
 $('s-blur').value=S.blur;$('s-size').value=S.size;$('s-vol').value=S.vol;
 $('s-autoaccent').checked=!!S.autoaccent;$('s-accent').value=S.accent;
 $('s-cover').checked=!!S.cover;$('s-fx').checked=!!S.fx;$('s-viz').checked=!!S.viz;$('s-snow').checked=!!S.snow;
 $('s-smooth').checked=!!S.smooth;$('s-anim').checked=!!S.anim;$('s-next').checked=!!S.next;$('s-rec').checked=!!S.rec;$('s-views').checked=S.views!==false;$('s-autorec').checked=!!S.autorec;$('s-tray').checked=!!S.tray;$('s-login').checked=!!S.login;$('s-rpc').checked=!!S.rpc;$('s-rpccover').checked=S.rpccover!==false;$('s-speed').value=S.speed||1;$('s-pitch').checked=!!S.preservePitch;$('s-resume').checked=S.resume!==false;$('s-notify').checked=S.notify!==false;$('s-taskbar').checked=S.taskbar!==false;$('s-ny').checked=S.ny!==false;
 if(window.api&&window.api.updateInfo)window.api.updateInfo().then(function(i){var e=$('s-ver');if(e)e.textContent='v '+((i&&i.version)||'?')}).catch(function(){});
}
$('gear').onclick=function(){$('stg').hidden=false;fillS()};
$('s-close').onclick=function(){$('stg').hidden=true};
$('stg').onclick=function(e){if(e.target.id==='stg')$('stg').hidden=true};
addEventListener('keydown',function(e){if(e.key==='Escape')$('stg').hidden=true});
$('s-blur').oninput=function(){S.blur=+this.value;saveS();applyS()};
$('s-size').oninput=function(){S.size=+this.value;saveS();applyS()};
$('s-vol').oninput=function(){S.vol=+this.value;saveS();applyS()};
$('s-autoaccent').onchange=function(){S.autoaccent=this.checked;saveS();applyS()};
$('s-accent').oninput=function(){S.accent=this.value;saveS();applyS()};
$('s-cover').onchange=function(){S.cover=this.checked;saveS();applyS()};
$('s-fx').onchange=function(){S.fx=this.checked;saveS();applyS()};
$('s-viz').onchange=function(){S.viz=this.checked;saveS();applyS()};
$('s-snow').onchange=function(){S.snow=this.checked;saveS();applyS()};
$('s-smooth').onchange=function(){S.smooth=this.checked;saveS();applyS()};
$('s-anim').onchange=function(){S.anim=this.checked;saveS();applyS()};
$('s-next').onchange=function(){S.next=this.checked;saveS()};
$('s-rec').onchange=function(){S.rec=this.checked;saveS()};
$('s-views').onchange=function(){S.views=this.checked;saveS();fameRefresh();flash(S.views?'Просмотры включены':'Просмотры выключены — «Слава» считает по-старому')};
$('s-autorec').onchange=function(){S.autorec=this.checked;saveS()};
$('s-clearhist').onclick=function(){sv('hist',[]);Recs=[];recMsg='';histStat();fireRender();flash('История прослушивания очищена')};
// ---- F5: восстановление сессии (трек, позиция, очередь) ----
var pendingResume=0;
function saveSession(){
 try{
  if(!cur||!cur.tt)return;
  sv('sess',{t:mini(cur),pos:Math.max(0,T()||0),q:Q.map(mini),qi:qi,ts:Date.now()});
 }catch(e){}
}
// Позицию из прошлого запуска применяем один раз, когда поток реально пошёл.
function applyResume(){
 if(!(pendingResume>0))return;
 var p=pendingResume;pendingResume=0;
 seek(p);flash('Продолжаю с '+fmt(p));
}
function restoreSession(){
 if(S.resume===false)return false;
 var d=ld('sess',null);
 if(!d||!d.t||!d.t.tt)return false;
 if(d.ts&&Date.now()-d.ts>30*24*3600e3)return false;      // старше месяца не поднимаем
 Q=(d.q&&d.q.length?d.q:[d.t]).slice();
 qi=(typeof d.qi==='number'&&d.qi>=0&&d.qi<Q.length)?d.qi:0;
 cur=Q[qi]||d.t;
 pendingResume=+d.pos||0;
 mode='';                                                // поток не грузим: ждём нажатия «играть»
 meta(cur.tt,cur.art||'');$('em').hidden=true;
 favUI();viewsShow(cur.vid);fireRender();bgset(cur);
 if(cur.vid)getLyrics(cur.art,cur.tt,cur.dur);
 flash('Продолжить: '+cur.tt+(pendingResume>6?' — с '+fmt(pendingResume):''));
 return true;
}
addEventListener('beforeunload',saveSession);
setInterval(function(){if(playing())saveSession()},10000);
$('s-resume').onchange=function(){S.resume=this.checked;saveS();if(!this.checked)sv('sess',null)};
$('s-notify').onchange=function(){S.notify=this.checked;saveS()};
$('s-taskbar').onchange=function(){S.taskbar=this.checked;saveS();taskbarPush()};
$('s-ny').onchange=function(){nyToggle(this.checked)};
// ---- F15: прогресс трека на иконке в панели задач ----
function taskbarPush(){
 if(!window.api||!window.api.taskbar)return;
 var d=D(),c=T(),p=-1;
 if(S.taskbar!==false&&playing()&&d>0)p=Math.min(1,c/d);
 try{window.api.taskbar({progress:p,playing:playing()})}catch(e){}
}
setInterval(taskbarPush,1000);
// ---- F16: уведомление при смене трека ----
var lastNotify=0;
function notifyTrack(t){
 if(!t||S.notify===false)return;
 if(!window.api||!window.api.notifyTrack)return;
 if(document.hasFocus())return;                 // окно на виду — уведомление только мешает
 var now=Date.now();
 if(now-lastNotify<3000)return;                 // не спамим при быстром переключении
 lastNotify=now;
 try{window.api.notifyTrack({id:t.vid||'',title:t.tt||'',artist:t.art||'',thumb:t.th||t.img||''})}catch(e){}
}
// ---- F10: таймер сна с плавным затуханием ----
var sleepAt=0,sleepT=null,sleepVol=null,sleepIdx=0;
var SLEEP_STEPS=[15,30,60,120,0];
function sleepLabel(){
 if(!sleepAt)return 'выкл';
 var left=Math.max(0,Math.round((sleepAt-Date.now())/1000));
 return Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
}
function sleepPaint(){var e=$('s-sleepv');if(e)e.textContent=sleepLabel()}
function sleepStop(){
 if(sleepT){clearInterval(sleepT);sleepT=null}
 sleepAt=0;
 if(sleepVol!=null){try{au.volume=sleepVol}catch(e){}sleepVol=null}
 sleepPaint();
}
function sleepArm(min){
 sleepStop();
 if(!min){flash('Таймер сна выключен');return}
 sleepAt=Date.now()+min*60000;
 sleepVol=(+S.vol||70)/100;
 sleepT=setInterval(function(){
  var left=(sleepAt-Date.now())/1000;
  sleepPaint();
  if(left<=20&&left>0){try{au.volume=Math.max(0,sleepVol*(left/20))}catch(e){}}   // затухание
  if(left<=0){
   try{au.pause()}catch(e){}
   if(mode==='yt'){try{yt.pauseVideo()}catch(e){}}
   sleepStop();rpcPush(true);
   flash('Таймер сна: воспроизведение остановлено');
  }
 },1000);
 flash('Сон через '+min+' мин');
}
$('s-sleep').onclick=function(){
 var v=SLEEP_STEPS[sleepIdx];
 sleepIdx=(sleepIdx+1)%SLEEP_STEPS.length;
 sleepArm(v);
 this.textContent=SLEEP_STEPS[sleepIdx]?SLEEP_STEPS[sleepIdx]+' мин':'выкл';
};
sleepPaint();
// ---- F6: экспорт и импорт библиотеки ----
$('s-export').onclick=function(){
 if(!window.api||!window.api.libraryExport){flash('Доступно только в приложении');return}
 window.api.libraryExport({app:'MyPlayer',format:1,exportedAt:new Date().toISOString(),
  fav:fav,pls:pls,hist:ld('hist',[]),views:ld('views',{}),settings:S}).then(function(r){
  if(r&&r.ok)flash('Библиотека сохранена');
  else if(r&&r.canceled)flash('Экспорт отменён');
  else flash('Не удалось сохранить библиотеку');
 }).catch(function(){flash('Не удалось сохранить библиотеку')});
};
$('s-import').onclick=function(){
 if(!window.api||!window.api.libraryImport){flash('Доступно только в приложении');return}
 window.api.libraryImport().then(function(r){
  if(!r||!r.ok){if(!(r&&r.canceled))flash('Не удалось прочитать файл');return}
  var d=r.data||{};
  if(!Array.isArray(d.fav)&&!d.pls&&!Array.isArray(d.hist)){flash('Это не файл библиотеки MyPlayer');return}
  if(!confirm('Заменить текущие избранное, плейлисты, историю и настройки данными из файла?'))return;
  if(Array.isArray(d.fav))sv('fav',d.fav);
  if(d.pls&&typeof d.pls==='object')sv('pls',d.pls);
  if(Array.isArray(d.hist))sv('hist',d.hist);
  if(d.views&&typeof d.views==='object')sv('views',d.views);
  if(d.settings&&typeof d.settings==='object')sv('settings',Object.assign({},DEF,d.settings));
  flash('Библиотека загружена — перезапускаю');
  setTimeout(function(){location.reload()},900);
 }).catch(function(){flash('Не удалось прочитать файл')});
};
// ---- Discord Rich Presence ----
var lastRpc=0;
function rpcPush(force){
 if(!window.api||!window.api.rpcSet)return;
 if(!S.rpc){try{window.api.rpcSet({enabled:false})}catch(e){};return}
 var now=Date.now();if(!force&&now-lastRpc<1200)return;lastRpc=now;
 var t=cur;
 var p={enabled:true,track:{
   id:(t&&t.vid)||'',
   title:(t&&t.tt)||'Мой плеер',artist:(t&&t.art)||'Слушаю музыку',
   thumb:(S.rpccover!==false&&t&&(t.img||t.th))||'',dur:D()||0,pos:T()||0,playing:playing(),speed:+S.speed||1}};
 try{var pr=window.api.rpcSet(p);if(pr&&pr.catch)pr.catch(function(){})}catch(e){}
}
setInterval(function(){if(S.rpc&&playing())rpcPush(true)},15000);
$('s-rpc').onchange=function(){S.rpc=this.checked;saveS();applyS();rpcPush(true)};
$('s-rpccover').onchange=function(){S.rpccover=this.checked;saveS();rpcPush(true)};
$('s-speed').oninput=function(){S.speed=+this.value;saveS();applyRate()};
$('s-pitch').onchange=function(){S.preservePitch=this.checked;saveS();applyRate()};
function rateMenu(){var m=$('rmenu');var cur=+S.speed||1;m.innerHTML=RATES.map(function(r){return '<button data-r="'+r+'" class="'+(Math.abs(r-cur)<0.001?'on':'')+'">'+rateLabel(r)+'</button>'}).join('')}
$('rate').onclick=function(ev){
 ev.stopPropagation();
 var m=$('rmenu');
 if(!m.hidden){m.hidden=true;return}
 rateMenu();
 m.hidden=false;m.style.visibility='hidden';
 var r=this.getBoundingClientRect(),mw=m.offsetWidth||120,mh=m.offsetHeight||200;
 m.style.left=Math.max(8,Math.min(window.innerWidth-mw-8,r.left+r.width/2-mw/2))+'px';
 var top=r.bottom+6;
 if(top+mh>window.innerHeight-8)top=Math.max(8,r.top-mh-6);
 m.style.top=top+'px';
 m.style.visibility='';
};
$('rmenu').onclick=function(e){var b=e.target.closest('[data-r]');if(!b)return;var r=+b.dataset.r;setRate(r);flash('Скорость: '+rateLabel(r));$('rmenu').hidden=true};
$('s-tray').onchange=function(){S.tray=this.checked;saveS();applyS()};
// ---- обновления ----
var updReadyVer='';
// ---- плашка обновления ----
function updPlate(state,pct,version){
 var el=$('upd');if(!el)return;
 el.hidden=false;
 var wrap=$('updWrap'),bar=$('updBar'),go=$('updGo');
 if(go)go.hidden=(state!=='downloaded');
 if(wrap)wrap.hidden=(state==='downloaded');
 if(state==='downloaded'){
  $('updT').textContent='Обновление '+version+' готово';
  $('updM').textContent='Перезапустите плеер, чтобы применить';
  if(go)go.textContent='Перезапустить';
 }else{
  $('updT').textContent='Доступно обновление'+(version?' '+version:'');
  $('updM').textContent='Скачиваю в фоне — можно продолжать слушать';
  if(bar)bar.style.width=Math.max(0,Math.min(100,pct||0))+'%';
 }
}
function updPlateHide(){var el=$('upd');if(el)el.hidden=true}
if($('updX'))$('updX').onclick=updPlateHide;
if($('updGo'))$('updGo').onclick=function(){
 if(!window.api||!window.api.installUpdate){flash('Обновление можно поставить только в установленной версии');return}
 flash('Перезапускаюсь для установки обновления…');
 window.api.installUpdate();
};
if(window.api&&window.api.onUpdateState)window.api.onUpdateState(function(s){
 if(!s)return;
 if(s.state==='available'){
   updReadyVer=s.version||updReadyVer;
   updPlate('available',0,s.version);
   flash('Доступно обновление '+s.version+' — скачиваю…');
 }
 else if(s.state==='downloading')updPlate('downloading',s.pct,s.version||updReadyVer);
 else if(s.state==='downloaded'){
   updReadyVer=s.version||updReadyVer;
   var b=$('s-upd');if(b)b.textContent='Перезапустить';
   updPlate('downloaded',100,updReadyVer);
   flash('Обновление '+updReadyVer+' готово — плашка сверху');
 }else if(s.state==='none')flash('У вас последняя версия');
 else if(s.state==='error')flash('Не удалось проверить обновления');
});
if($('s-upd'))$('s-upd').onclick=function(){
 if(updReadyVer){if(window.api&&window.api.installUpdate)window.api.installUpdate();return}
 if(!window.api||!window.api.checkUpdate){flash('Обновления доступны только в установленной версии');return}
 var b=this;b.disabled=true;
 window.api.checkUpdate().then(function(r){
  b.disabled=false;
  if(r&&r.ok)flash('Проверяю обновления…');
  else flash((r&&r.reason==='off')?'Обновления только в установленной версии':'Не удалось проверить обновления');
 }).catch(function(){b.disabled=false;flash('Не удалось проверить обновления')});
};
$('s-login').onchange=function(){S.login=this.checked;saveS();applyS()};
$('s-reset').onclick=function(){S=Object.assign({},DEF);saveS();applyS();fillS()};
if(window.api&&window.api.onOpenSettings)window.api.onOpenSettings(function(){$('stg').hidden=false;fillS()});
// Первый запуск: пока качается yt-dlp, показываем прогресс и не даём сторожу сдаться
if(window.api&&window.api.onYtdlpProgress)window.api.onYtdlpProgress(function(p){
 var tx=$('ldt');
 if(tx&&loading&&p&&!p.done)tx.textContent='Первый запуск: скачиваю yt-dlp… '+(p.pct?p.pct+'%':((p.mb||0)+' МБ'));
 if(loading)armStall(audioSeq,(p&&p.done)?STALL_GIVE:45000,STALL_HINT);
 if(loading)loadAt=Date.now();          // качается yt-dlp — не считаем это зависанием
});
// Медиа-клавиши из главного процесса (работают и когда окно не в фокусе)
if(window.api&&window.api.onMediaKey)window.api.onMediaKey(function(k){
 if(k==='play-pause'){tog();return}
 if(k==='next'){var b=$('fw');if(b)b.click();return}
 if(k==='prev'){var b=$('bk');if(b)b.click();return}
 if(k==='stop'){try{au.pause()}catch(e){}if(mode==='yt'){try{yt.pauseVideo()}catch(e){}}mediaUpdate()}
});
applyS();
if(window.api&&window.api.getLogin){window.api.getLogin().then(function(v){if(!!v!==!!S.login){S.login=!!v;saveS();fillS()}}).catch(function(){})}
// ---- перемешивание и повтор очереди ----
shuffle=!!S.shuffle;repeatMode=Math.max(0,Math.min(2,+S.repeat||0));
var REP_LABEL=['Повтор выключен','Повтор всей очереди','Повтор одного трека'];
function repaintModes(){
 var b=$('shuf');if(b){b.classList.toggle('on',shuffle);b.title=shuffle?'Перемешивание включено':'Перемешать очередь'}
 var r=$('rep');
 if(r){r.textContent=repeatMode===2?'↻1':'↻';r.classList.toggle('on',repeatMode>0);r.title=REP_LABEL[repeatMode]}
}
$('shuf').onclick=function(){
 shuffle=!shuffle;S.shuffle=shuffle;saveS();resetPlayed();repaintModes();
 flash(shuffle?'Перемешивание включено':'Перемешивание выключено');
};
$('rep').onclick=function(){
 repeatMode=(repeatMode+1)%3;S.repeat=repeatMode;saveS();resetPlayed();repaintModes();
 flash(REP_LABEL[repeatMode]);
};
// ---- история прослушивания и рекомендации ----
var Recs=[],recMsg='';
function addHist(t){if(!t||!t.vid)return;var h=ld('hist',[]);var i=-1;for(var k=0;k<h.length;k++)if(h[k].vid===t.vid){i=k;break}
 if(i>-1){var x=h.splice(i,1)[0];x.n=(x.n||1)+1;x.ts=Date.now();h.unshift(x)}
 else h.unshift({vid:t.vid,tt:t.tt,art:t.art,img:t.img,th:t.th,dur:t.dur,n:1,ts:Date.now(),lp:0,sec:0,done:0});
 if(h.length>300)h.length=300;sv('hist',h)}
function generateRecs(cb){
 var h=ld('hist',[]),f=ld('fav',[]);var seeds=[];
 h.forEach(function(x,i){seeds.push({art:x.art,w:(x.n||1)*2+Math.max(0,20-i)*.3})});
 f.forEach(function(x){seeds.push({art:x.art,w:6})});
 var arts=[];seeds.forEach(function(s){if(s.art&&arts.indexOf(s.art)<0)arts.push(s.art)});
 arts=arts.slice(0,3);
 if(!arts.length){cb([]);return}
 var raw=[],left=arts.length;
 function fin(){
  var seen={},hist={};h.forEach(function(x){hist[x.vid]=1});var fs={};f.forEach(function(x){fs[x.vid]=1});
  var out=[];
  raw.forEach(function(r){var t=r.t;if(!t||seen[t.vid]||hist[t.vid])return;seen[t.vid]=1;
   var sc=Math.random()*1.5;
   if(fs[t.vid])sc+=3;
   if(t.art&&r.seed&&String(t.art).toLowerCase().indexOf(String(r.seed).toLowerCase())>-1)sc+=2.5;
   out.push({t:t,s:sc})});
  out.sort(function(a,b){return b.s-a.s});
  cb(out.slice(0,25).map(function(x){return x.t}))}
 arts.forEach(function(a){
  (window.api?window.api.ytSearch(a):Promise.reject()).then(function(j){
   var l=j?parseYT(j):[];l.forEach(function(t){raw.push({t:t,seed:a})})
  }).catch(function(){}).then(function(){if(--left===0)fin()})
 })
}
function lastSeed(){if(cur&&cur.vid)return cur.vid;var h=ld('hist',[]);for(var i=0;i<h.length;i++)if(h[i].vid)return h[i].vid;return null}
function vibeRecs(cb){
 var seed=lastSeed();
 if(!seed||!window.api||!window.api.ytRadio){cb([]);return}
 window.api.ytRadio(seed).then(function(list){
  list=(list||[]).filter(function(t){return t&&t.vid&&!(cur&&cur.vid===t.vid)});
  var hist={};ld('hist',[]).slice(0,40).forEach(function(x){if(x.vid)hist[x.vid]=1});
  var fresh=list.filter(function(t){return !hist[t.vid]});
  cb(fresh.length?fresh:list);
 }).catch(function(){cb([])})
}
function recRefresh(quiet){
 if(!S.rec){if(!quiet)flash('Рекомендации выключены в настройках');return}
 if(!quiet){recMsg='Подбираю по вайбу…';view='r';panel()}
 vibeRecs(function(list){
  if(list.length){Recs=list;recMsg='';if(!quiet){view='r';panel()}return}
  generateRecs(function(l2){Recs=l2;recMsg=l2.length?'':'Пока нет истории прослушивания. Включите пару треков — подборка появится.';if(!quiet){view='r';panel()}})
 })
}
function startWave(){
 if(!S.rec){flash('Рекомендации выключены в настройках');return}
 flash('Моя волна: подбираю треки по звучанию…');
 vibeRecs(function(list){
  if(!list.length){flash('Не удалось подобрать треки — начните с любого трека');return}
  Recs=list;Q=list.slice();view='r';playQ(0);panel();
 })
}
// ---- «Слава»: реальные просмотры трека (кэш в main и в localStorage) ----
var VW=ld('views',{}),viewTarget=null,viewShown=0,viewVid='',fameMode='none';
var VTIER=[[0,'Малоизвестный'],[1e3,'Дебют'],[1e4,'Заметный трек'],[1e5,'Популярное'],[1e6,'Хит'],[1e7,'Большой хит'],[1e8,'Суперхит'],[5e8,'Легенда']];
function viewTier(n){var r=VTIER[0][1];VTIER.forEach(function(x){if(n>=x[0])r=x[1]});return r}
function vwGet(vid){var e=VW[vid];return e&&Date.now()-(e.ts||0)<6*3600e3?e.n:null}
function vwSet(vid,n){VW[vid]={n:n,ts:Date.now()};
 var k=Object.keys(VW);
 if(k.length>400){k.sort(function(a,b){return (VW[a].ts||0)-(VW[b].ts||0)});for(var i=0;i<k.length-400;i++)delete VW[k[i]]}
 sv('views',VW)}
function famePaint(num,foot,sub){
 var el=$('fan');el.textContent=num;
 el.classList.toggle('long',String(num).length>11);el.classList.toggle('small',String(num).length>9&&String(num).length<=11);
 var s=$('fanSub');if(s&&sub)s.textContent=sub;
 if(foot!=null)$('fl').textContent=foot;
}
// vid есть и просмотры включены -> настоящие просмотры; иначе старое поведение карточки
function viewsShow(vid){
 viewVid=vid||'';viewShown=0;viewTarget=null;
 if(!vid||vid.indexOf('lp:')===0){fameMode='none';famePaint('—','Локальный файл','');return}
 if(!S.views){fameMode='legacy';famePaint('—','В рекомендациях','слушателей');return}
 var c=vwGet(vid);
 if(c!=null){
  if(c>0){fameMode='views';viewTarget=c;famePaint('0',viewTier(c),'просмотров')}
  else{fameMode='none';famePaint('—','Просмотры недоступны','просмотров')}
  return;
 }
 fameMode='loading';famePaint('…','Считаю просмотры…','просмотров');
 if(!window.api||!window.api.ytViews)return;
 window.api.ytViews(vid).then(function(n){
  if(viewVid!==vid)return;
  n=+n||0;vwSet(vid,n);
  if(n){fameMode='views';viewTarget=n;famePaint('0',viewTier(n),'просмотров')}
  else{fameMode='none';famePaint('—','Просмотры недоступны','просмотров')}
 }).catch(function(){if(viewVid===vid){fameMode='none';famePaint('—','Просмотры недоступны','просмотров')}});
}
function fameRefresh(){viewsShow(cur&&cur.vid?cur.vid:'')}
function fameFrame(p){
 if(fameMode==='views'){
  if(viewTarget!=null){
   if(viewShown<viewTarget)viewShown=Math.min(viewTarget,viewShown+Math.max(1,(viewTarget-viewShown)*.18));
   famePaint(fmtN(viewShown),null,null);
  }
 }else if(fameMode==='legacy'){
  famePaint(fmtN(124500*Math.pow(9.08,Math.pow(p,1.1))),pick(lb,p),null);
 }
}
// ---- «Огонёк»: чем чаще слушаешь трек, тем жарче пламя; в центре — стрик по дням ----
// lp — засчитанные прослушивания (≥25 с и ≥половины трека), done — дослушано до конца,
// sec — суммарно секунд, days — дни, когда трек слушали подряд, best — рекорд стрика.
var LP={},SEC={},DONE={},DAYS={},BEST={},fireLastKey='',sess={vid:'',sec:0,counted:false,pos:0,skip:false};
var FT=[[0,'Искра'],[.1,'Уголёк'],[.28,'Разгорается'],[.5,'Ровное пламя'],[.72,'Жаркое пламя'],[.88,'Костёр'],[.96,'Пожар']];
function sessStart(vid){sess={vid:vid||'',sec:0,counted:false,pos:0,skip:false}}
function plural(n,a,b,c){n=Math.abs(n)%100;var n1=n%10;if(n>10&&n<20)return c;if(n1>1&&n1<5)return b;if(n1===1)return a;return c}
function dayKey(ts){var d=new Date(ts);return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2)}
function streakOf(vid){
 var d=DAYS[vid]||[];if(!d.length)return 0;
 var set={};for(var i=0;i<d.length;i++)set[d[i]]=1;
 var cur=new Date(),n=0;
 // если сегодня трек ещё не включали — стрик не сбрасываем, считаем со вчерашнего дня
 if(!set[dayKey(cur.getTime())])cur.setDate(cur.getDate()-1);
 for(var g=0;g<3660;g++){if(!set[dayKey(cur.getTime())])break;n++;cur.setDate(cur.getDate()-1)}
 return n;
}
function histStat(){
 var h=ld('hist',[]),ch=false;LP={};SEC={};DONE={};DAYS={};BEST={};
 h.forEach(function(x){
  if(!x||!x.vid)return;
  if(x.lp==null){x.lp=Math.min(8,Math.round((x.n||0)*.5));x.sec=x.sec||0;x.done=x.done||0;ch=true}
  if(!Array.isArray(x.days)){x.days=[];ch=true}
  LP[x.vid]=x.lp||0;SEC[x.vid]=x.sec||0;DONE[x.vid]=x.done||0;DAYS[x.vid]=x.days;BEST[x.vid]=x.best||0;
 });
 if(ch)sv('hist',h);
}
function fireLevel(vid){
 if(!vid)return 0;
 var lp=(LP[vid]||0)+(DONE[vid]||0)*.75;
 var v=100*(1-Math.exp(-lp/8))+Math.min(12,streakOf(vid)*2);
 if(isFavVid(vid))v+=10;
 return Math.max(0,Math.min(100,Math.round(v)));
}
function fireCaption(vid){
 if(!vid)return cur?'Свой файл — статистика не ведётся':'Ещё не слушал';
 var lp=LP[vid]||0,dn=DONE[vid]||0,sec=SEC[vid]||0,st=streakOf(vid),best=BEST[vid]||0;
 if(!lp&&!dn)return 'Ещё не слушал';
 var a=[lp+' '+plural(lp,'прослушивание','прослушивания','прослушиваний')];
 if(sec>=60)a.push(Math.round(sec/60)+' мин');
 if(best>=2&&best>st)a.push('рекорд '+best+' дн.');
 return a.join(' · ');
}
function fireRender(){
 var vid=(cur&&cur.vid)||'';
 var v=fireLevel(vid),st=vid?streakOf(vid):0;
 var k=vid+'|'+v+'|'+st;
 if(k===fireLastKey)return;
 fireLastKey=k;
 var r=document.documentElement.style;
 var hue=Math.round(16+v*.36),lig=Math.round(50+v*.13);
 r.setProperty('--fire','hsl('+hue+',96%,'+lig+'%)');
 r.setProperty('--fire-scale',(0.45+v/100*.75).toFixed(3));
 r.setProperty('--fire-glow','hsla('+hue+',96%,58%,'+(0.22+v/100*.5).toFixed(2)+')');
 $('rg').style.strokeDashoffset=213.6*(1-v/100);
 $('lp').textContent=vid?(st>0?st+' дн.':'—'):'—';
 $('pl').textContent=vid?pick(FT,v/100):(cur?'Свой файл':'Искра');
 $('pl').classList.toggle('hot',v>=88);
 var c=$('lcap');if(c)c.textContent=fireCaption(vid);
}
function creditPlay(vid,sec){
 if(!vid)return;
 var h=ld('hist',[]),i=-1;
 for(var k=0;k<h.length;k++)if(h[k]&&h[k].vid===vid){i=k;break}
 if(i<0)return;
 h[i].lp=(h[i].lp||0)+1;h[i].sec=(h[i].sec||0)+sec;h[i].last=Date.now();
 h[i].days=Array.isArray(h[i].days)?h[i].days.slice(-180):[];
 var dk=dayKey(Date.now());
 if(h[i].days[h[i].days.length-1]!==dk)h[i].days.push(dk);
 sv('hist',h);
 LP[vid]=h[i].lp;SEC[vid]=h[i].sec;DAYS[vid]=h[i].days;
 var st=streakOf(vid);
 if(st>(h[i].best||0)){h[i].best=st;BEST[vid]=st;sv('hist',h)}
 fireRender();
 flash('🔥 засчитано прослушивание · '+fireCaption(vid));
}
function markDone(){
 var vid=cur&&cur.vid;if(!vid||sess.vid!==vid||!sess.counted)return;
 var h=ld('hist',[]),i=-1;
 for(var k=0;k<h.length;k++)if(h[k]&&h[k].vid===vid){i=k;break}
 if(i<0)return;
 h[i].done=(h[i].done||0)+1;sv('hist',h);DONE[vid]=h[i].done;fireRender();
}
// Учёт прослушивания считаем по дельте позиции трека, а не по кадрам отрисовки:
// свёрнутое в трей окно душит requestAnimationFrame и таймеры, а музыка играет.
setInterval(function(){
 var vid=(cur&&cur.vid)||'';
 if(!vid||sess.vid!==vid)return;
 var p=T();
 if(!playing()){sess.pos=p;sess.skip=false;return}
 var d=p-sess.pos;sess.pos=p;
 if(d>0&&d<=90&&!sess.skip)sess.sec+=d;   // перемотку и паузы в счёт не берём
 sess.skip=false;
 if(!sess.counted){
  var need=Math.max(25,Math.min(60,(D()||0)*.5));
  if(sess.sec>=need){sess.counted=true;creditPlay(vid,Math.round(sess.sec))}
 }
},1000);
// ---- поиск по каталогу (InnerTube search) ----
function walk(o,f){if(Array.isArray(o))o.forEach(function(x){walk(x,f)});else if(o&&typeof o==='object'){if(o.musicResponsiveListItemRenderer)f(o.musicResponsiveListItemRenderer);else for(var k in o)walk(o[k],f)}}
function fk(o,key){if(o&&typeof o==='object'){if(o[key])return o[key];for(var k in o){var r=fk(o[k],key);if(r)return r}}return null}
function sz(u,n){return/=w\d+-h\d+/.test(u)?u.replace(/=w\d+-h\d+.*$/,'=w'+n+'-h'+n+'-l90-rj'):u}
function parseYT(j){var out=[],seen={};walk(j,function(it){var vid=(it.playlistItemData&&it.playlistItemData.videoId)||fk(it,'videoId');if(!vid||seen[vid])return;
 var fc=it.flexColumns||[];function runs(n){var c=fc[n]&&fc[n].musicResponsiveListItemFlexColumnRenderer;return c&&c.text&&c.text.runs||[]}
 var tt=runs(0).map(function(r){return r.text}).join('');if(!tt)return;
 var parts=[[]];runs(1).forEach(function(r){if(r.text.trim()==='•')parts.push([]);else parts[parts.length-1].push(r.text)});
 parts=parts.map(function(p){return p.join('').trim()}).filter(Boolean);
 var dur=0,m=(parts[parts.length-1]||'').match(/^(?:(\d+):)?(\d+):(\d+)$/);if(m){dur=(+m[1]||0)*3600+ +m[2]*60+ +m[3];parts.pop()}
 if(/^(Песня|Song|Видео|Video|Эпизод|Episode)$/i.test(parts[0]||''))parts.shift();
 var art=parts[0]||'',th=fk(it,'thumbnails')||[];th=th.length?th[th.length-1].url:'';
 seen[vid]=1;out.push({vid:vid,tt:tt,art:art,dur:dur,img:sz(th,600),th:sz(th,120)})});return out}
function search(v){if(!v)return;view='s';sMsg='Ищу…';Sr=[];panel();console.log('[DEBUG] search:',v);
  (window.api?window.api.ytSearch(v):Promise.reject()).then(function(j){console.log('[DEBUG] ytSearch result:',j?JSON.stringify(j).slice(0,200):'null');Sr=j?parseYT(j):[];console.log('[DEBUG] parsed tracks:',Sr.length);sMsg=Sr.length?'':'Ничего не найдено';panel()}).catch(function(e){console.log('[DEBUG] ytSearch error:',e);sMsg='Не удалось выполнить поиск. Проверьте интернет и попробуйте ещё раз.';panel()})}
var tm;$('q').oninput=function(){clearTimeout(tm);var v=this.value.trim();if(v.length<2)return;tm=setTimeout(function(){search(v)},500)};
$('q').onkeydown=function(e){
 if(e.key==='Escape'){$('res').classList.remove('open');return}
 if(e.key==='Enter'){
  clearTimeout(tm);
  var v=this.value.trim();
  if(isPlaylistUrl(v)){importPlaylist(v);return}   // вставили ссылку на плейлист — импортируем
  search(v);
 }
};
$('q').onfocus=function(){panel()};$('libB').onclick=function(){view='f';openPl=null;panel()};
// ---- панель: поиск / избранное / плейлисты ----
function rows(a,src,rm){return a.map(function(t,i){return'<div class="it'+(cur&&cur.vid===t.vid?' cur':'')+'" data-s="'+src+'" data-i="'+i+'"><img src="'+esc(t.th||NOART)+'" alt=""><div><b>'+esc(t.tt)+'</b><span>'+esc(t.art)+(t.dur?' · '+fmt(t.dur):'')+'</span></div>'+(rm?'<u data-x="'+i+'" title="Убрать">✕</u>':'')+'</div>'}).join('')}
// ---- очередь: свой список с действиями ----
function queueRows(){
 if(!Q.length)return '<div class="msg">Очередь пуста. Запустите трек из поиска, избранного или плейлиста.</div>';
 var h='<div class="qh">Треков: '+Q.length+(repeatMode===1?' · повтор всей очереди':'')+(shuffle?' · перемешивание':'')+'</div>';
 return h+Q.map(function(t,i){
  return '<div class="it'+(i===qi?' cur':'')+'" data-s="q" data-i="'+i+'">'+
   '<img src="'+esc(t.th)+'" alt=""><div><b>'+esc(t.tt)+'</b><span>'+esc(t.art)+(t.dur?' · '+fmt(t.dur):'')+'</span></div>'+
   (i!==qi?'<u data-qn="'+i+'" title="Играть следующим">↑</u>':'')+
   '<u data-qx="'+i+'" title="Убрать из очереди">✕</u></div>';
 }).join('');
}
function qRemove(i){
 if(i<0||i>=Q.length)return;
 var was=Q[i];
 Q.splice(i,1);
 if(i<qi)qi--;else if(i===qi&&qi>=Q.length)qi=Q.length-1;
 resetPlayed();
 if(view==='q')panel();
 flash('Убрано из очереди: '+(was&&was.tt||''));
}
function qNextUp(i){
 if(i<0||i>=Q.length||i===qi)return;
 var it=Q.splice(i,1)[0];
 if(i<qi)qi--;
 Q.splice(Math.min(qi+1,Q.length),0,it);
 resetPlayed();
 if(view==='q')panel();
 flash('Следующим: '+(it&&it.tt||''));
}
function panel(){var r=$('res');r.classList.add('open');var h='<div class="tabs">'+[['s','Поиск','Поиск по каталогу'],['r','Волна','Для вас — подбор по звучанию'],['f','♥','Избранное'],['p','Списки','Плейлисты'],['l','Файлы','Локальные файлы'],['q','Очередь','Очередь воспроизведения']].map(function(x){return'<b data-v="'+x[0]+'" class="'+(view===x[0]?'on':'')+'" title="'+x[2]+'">'+x[1]+'</b>'}).join('')+'</div>';
 if(view==='s')h+=sMsg?'<div class="msg">'+sMsg+'</div>':rows(Sr,'s');
 else if(view==='r')h+='<div class="np"><button data-wave="1">Моя волна ▶</button><button data-rec="1">Обновить</button></div>'+(Recs.length?rows(Recs,'r'):'<div class="msg">'+esc(recMsg||'Слушайте треки — подберу похожие по звучанию')+'</div>');
 else if(view==='f')h+=fav.length?rows(fav,'f',1):'<div class="msg">Здесь будут любимые треки. Нажмите ☆ у играющего трека.</div>';
 else if(view==='l')h+='<div class="np"><button data-addfolder="1">Добавить папку</button>'+(LOC.length?'<button data-rescan="1">Обновить</button><button data-clearloc="1">Очистить</button>':'')+'</div>'+(LOC.length?rows(LOC,'l',1):'<div class="msg">Локальных файлов пока нет. Нажмите «Добавить папку» — приложение просканирует её и покажет треки здесь. Их можно добавлять в плейлисты и в избранное.</div>');
 else if(view==='q')h+=queueRows();
 else if(openPl&&pls[openPl])h+='<div class="it" data-back="1"><div><b>← Все плейлисты</b><span>'+esc(openPl)+' · '+pls[openPl].length+' тр.</span></div><u data-del="1">Удалить</u></div>'+(pls[openPl].length?rows(pls[openPl],'p',1):'<div class="msg">Плейлист пуст. Добавляйте треки кнопкой + у плеера.</div>');
 else h+=Object.keys(pls).map(function(n){return'<div class="it" data-p="'+esc(n)+'"><div><b>'+esc(n)+'</b><span>'+pls[n].length+' тр.</span></div></div>'}).join('')+'<div class="np"><input id="npn" placeholder="Новый плейлист" maxlength="40"><button id="npb">Создать</button></div>'+'<div class="np"><input id="npurl" placeholder="Ссылка на плейлист YouTube" autocomplete="off"><button id="npimp">Импорт</button></div>';
 r.innerHTML=h;}
function mkPl(v){var n=(v||'').trim().slice(0,40);if(!n)return null;if(!pls[n])pls[n]=[];sv('pls',pls);return n}
// ---- импорт плейлиста YouTube по ссылке ----
function isPlaylistUrl(v){
 v=String(v||'').trim();
 if(!/^https?:\/\//i.test(v))return false;
 if(!/youtube\.com|youtu\.be/i.test(v))return false;
 return /[?&]list=/i.test(v)||/\/playlist/i.test(v);
}
function plErr(k){
 if(k==='badurl')return 'Нужна ссылка на плейлист YouTube';
 if(k==='nodlp')return 'Не удалось получить yt-dlp — проверьте интернет';
 if(k==='region')return 'Плейлист недоступен в вашей стране — включите VPN';
 if(k==='network')return 'Нет связи — проверьте интернет и VPN';
 if(k==='timeout')return 'Сервис не ответил вовремя — попробуйте ещё раз';
 if(k==='empty')return 'В плейлисте не нашлось треков';
 return 'Не удалось прочитать плейлист — проверьте ссылку и VPN';
}
function importPlaylist(url){
 if(!window.api||!window.api.playlistImport){flash('Импорт доступен только в приложении');return}
 if(!isPlaylistUrl(url)){flash('Нужна ссылка на плейлист YouTube');return}
 flash('Читаю плейлист…');
 window.api.playlistImport(String(url).trim()).then(function(r){
  if(!r||!r.ok){flash(plErr(r&&r.error));return}
  var tracks=r.tracks||[];
  if(!tracks.length){flash('В плейлисте не нашлось треков');return}
  var name=String(r.title||'Плейлист YouTube').trim().slice(0,40)||'Плейлист YouTube';
  if(pls[name]&&pls[name].length){var n=2;while(pls[name+' ('+n+')'])n++;name=name+' ('+n+')'}
  pls[name]=tracks.map(function(t){return{vid:t.vid,tt:t.tt,art:t.art,th:t.th,img:t.img||t.th,dur:t.dur}});
  sv('pls',pls);view='p';openPl=null;panel();
  flash('Импортировано: '+tracks.length+' треков в «'+name+'»');
 }).catch(function(){flash('Не удалось прочитать плейлист')});
}
$('res').onkeydown=function(e){
 if(e.key!=='Enter')return;
 if(e.target.id==='npn'){mkPl(e.target.value);panel();return}
 if(e.target.id==='npurl'){importPlaylist(e.target.value);return}
};
$('res').onclick=function(e){var t=e.target,v=t.closest('[data-v]');
 if(v){view=v.dataset.v;openPl=null;if(view==='r'&&!Recs.length){recRefresh();return}panel();return}
 if(t.closest('[data-rec]')){recRefresh();return}
 if(t.closest('[data-wave]')){startWave();return}
 if(t.closest('#npb')){mkPl($('npn').value);panel();return}
 if(t.closest('#npimp')){importPlaylist($('npurl')?$('npurl').value:'');return}
 if(t.closest('[data-del]')){delete pls[openPl];sv('pls',pls);openPl=null;panel();return}
 if(t.closest('[data-back]')){openPl=null;panel();return}
 if(t.closest('[data-addfolder]')){addFolder();return}
 if(t.closest('[data-rescan]')){rescanFolder();return}
 if(t.closest('[data-clearloc]')){clearLoc();return}
 var qn=t.closest('[data-qn]');if(qn){qNextUp(+qn.dataset.qn);return}
 var qx=t.closest('[data-qx]');if(qx){qRemove(+qx.dataset.qx);return}
 var x=t.closest('[data-x]');if(x){var xi=+x.dataset.x;
  if(view==='f'){fav.splice(xi,1);sv('fav',fav)}
  else if(view==='l'){LOC.splice(xi,1);sv('local',LOC)}
  else{pls[openPl].splice(xi,1);sv('pls',pls)}
  panel();favUI();return}
 var p=t.closest('[data-p]');if(p){openPl=p.dataset.p;panel();return}
 var it=t.closest('.it[data-i]');
 if(it){
  var s=it.dataset.s,i=+it.dataset.i;
  if(s==='q'){if(Q[i])playQ(i)}                     // очередь уже в Q — не копируем
  else{Q=(s==='s'?Sr:s==='r'?Recs:s==='f'?fav:s==='l'?LOC:pls[openPl]).slice();playQ(i)}
  $('res').classList.remove('open');
 }};
document.addEventListener('click',function(e){var p=e.composedPath();if(p.indexOf($('res'))<0&&p.indexOf($('q').parentNode)<0)$('res').classList.remove('open');if(p.indexOf($('pm'))<0&&p.indexOf($('more'))<0)$('pm').hidden=true;if(p.indexOf($('rmenu'))<0&&p.indexOf($('rate'))<0)$('rmenu').hidden=true});
function isFavVid(vid){return !!vid&&fav.some(function(t){return t.vid===vid})}
function isFav(){return !!(cur&&cur.vid&&isFavVid(cur.vid))}
function favUI(){var b=$('star'),f=isFav();b.classList.toggle('on',f);b.textContent=f?'★':'☆';fireRender()}
$('star').onclick=function(){if(!cur||!cur.vid){flash('Выберите трек из поиска');return}if(isFav())fav=fav.filter(function(t){return t.vid!==cur.vid});else fav.unshift(mini(cur));sv('fav',fav);favUI();if($('res').classList.contains('open')&&view==='f')panel()};
function pmRender(){var h='';Object.keys(pls).forEach(function(n){var has=pls[n].some(function(t){return t.vid===cur.vid});h+='<button data-n="'+esc(n)+'">'+(has?'✓ ':'')+esc(n)+'</button>'});h+='<div class="np"><input id="pmn" placeholder="Новый плейлист" maxlength="40"><button id="pmb">+</button></div>';$('pm').innerHTML=h}
function toPl(n){var a=pls[n],j=-1;a.forEach(function(t,i){if(t.vid===cur.vid)j=i});if(j>-1)a.splice(j,1);else a.push(mini(cur));sv('pls',pls);pmRender()}
$('more').onclick=function(){if(!cur||!cur.vid){flash('Выберите трек из поиска');return}pmRender();$('pm').hidden=!$('pm').hidden};
$('pm').onclick=function(e){var b=e.target.closest('[data-n]');if(b)return toPl(b.dataset.n);if(e.target.closest('#pmb')){var n=mkPl($('pmn').value);if(n)toPl(n)}};
$('pm').onkeydown=function(e){if(e.key==='Enter'&&e.target.id==='pmn'){var n=mkPl(e.target.value);if(n)toPl(n)}};
// ---- воспроизведение: встроенный плеер / свой файл ----
function meta(t,a){$('ti').textContent=t;$('ar').textContent=a;document.title=t+' — '+a;mediaMeta()}
function T(){
 if(mode==='yt')return yt&&yt.getCurrentTime?yt.getCurrentTime():0;
 if(!mode)return pendingResume||0;        // восстановленная сессия: показываем сохранённую позицию
 return au.currentTime||0;
}
function D(){
 var d;
 if(mode==='yt')d=(yt&&yt.getDuration&&yt.getDuration())||(cur&&cur.dur);
 else if(!mode)d=cur&&cur.dur;
 else{
  d=au.duration;
  if(!isFinite(d)||d<=0)d=cur&&cur.dur;
 }
 return isFinite(d)&&d>0?d:0;
}
function playing(){if(mode==='yt')return ytS===1;return !au.paused&&!au.ended}
function seek(t){t=Math.max(0,t);sess.skip=true;if(mode==='yt'){yt&&yt.seekTo&&yt.seekTo(t,true)}else au.currentTime=t;rpcPush(true)}
function tog(){if(!$('sfl').hidden){retryStream();return}if(busy()){flash('Дождитесь загрузки потока');return}if(!mode&&cur){playQ(qi>=0?qi:0);return}if(mode==='yt'){if(yt&&yt.getPlayerState)ytS===1?yt.pauseVideo():yt.playVideo()}else au.paused?au.play().catch(function(){}):au.pause();rpcPush(true)}
function icon(){$('ppi').innerHTML=playing()?'<path d="M6 4h4v16H6zm8 0h4v16h-4z"/>':'<path d="M6 4l14 8-14 8z"/>';mediaUpdate();try{taskbarPush()}catch(e){}}
// ---- системный оверлей Windows и медиа-клавиши (mediaSession) ----
function mediaMeta(){
 if(!navigator.mediaSession)return;
 var t=cur||{},art=[];
 if(t.img)art.push({src:t.img,sizes:'512x512',type:'image/jpeg'});
 if(t.th&&t.th!==t.img)art.push({src:t.th,sizes:'120x120',type:'image/jpeg'});
 try{
  navigator.mediaSession.metadata=new MediaMetadata({
    title:t.tt||'Мой плеер',artist:t.art||'Мой плеер',album:'Мой плеер',artwork:art});
 }catch(e){}
}
function mediaUpdate(){
 if(!navigator.mediaSession)return;
 try{navigator.mediaSession.playbackState=playing()?'playing':'paused'}catch(e){}
}
function mediaSetup(){
 if(!navigator.mediaSession||!navigator.mediaSession.setActionHandler)return;
 var ms=navigator.mediaSession;
 function set(a,fn){try{ms.setActionHandler(a,fn)}catch(e){}}
 set('play',function(){if(!playing())tog()});
 set('pause',function(){if(playing())tog()});
 set('previoustrack',function(){var b=$('bk');if(b)b.click()});
 set('nexttrack',function(){var b=$('fw');if(b)b.click()});
 set('seekbackward',function(d){seek(T()-((d&&d.seekOffset)||10))});
 set('seekforward',function(d){seek(T()+((d&&d.seekOffset)||10))});
 set('seekto',function(d){if(d&&d.seekTime!=null)seek(d.seekTime)});
 set('stop',function(){try{au.pause()}catch(e){}if(mode==='yt'){try{yt.pauseVideo()}catch(e){}}mediaUpdate()});
}
// ---- блокировка интерфейса на время загрузки потока ----
function busy(){return loading}
var loadAt=0;
function setLoading(on,text){
  loading=!!on;
  if(loading)loadAt=Date.now();
  document.body.classList.toggle('loading',loading);
  var ld=$('ld');if(ld)ld.hidden=!loading;
  var tx=$('ldt');if(tx&&text)tx.textContent=text;
  var b=$('pp');if(b)b.setAttribute('aria-busy',loading?'true':'false');
}
// ---- сторож загрузки: не ждём бесконечно ----
var STALL_HINT=8000,STALL_GIVE=30000,STALL_AFTER_FAIL=9000;
// Встроенный плеер живёт в iframe и может не ответить вовсе. Держим его отдельно
// и коротко: если за 9 секунд не заиграл — снимаем блокировку, чтобы можно было
// выбрать другой трек, не перезапуская приложение.
var STALL_IFRAME=9000;
// Абсолютный предел на любую загрузку: если какой-то путь потерял свой таймер,
// интерфейс всё равно разблокируется.
var LOAD_MAX=120000;
function markStarted(){startedSeq=audioSeq;clearTimeout(stallT1);clearTimeout(stallT2);stallT1=stallT2=0}
function armStall(my,giveMs,hintMs){
 clearTimeout(stallT1);clearTimeout(stallT2);stallT1=stallT2=0;
 stallT1=setTimeout(function(){
  if(my!==audioSeq||startedSeq===my)return;
  var tx=$('ldt');if(tx&&loading)tx.textContent='Долго не отвечает — возможно, мешает VPN или прокси…';
 },hintMs||STALL_HINT);
 stallT2=setTimeout(function(){
  if(my!==audioSeq||startedSeq===my)return;
  streamFail(pendingKind||'slow');
 },giveMs||STALL_GIVE);
}
// Последняя линия обороны: если загрузка висит дольше LOAD_MAX, снимаем блокировку
// независимо от того, какой путь её поставил.
setInterval(function(){
 if(!loading)return;
 if(Date.now()-loadAt<LOAD_MAX)return;
 streamFail(pendingKind||'slow');
},1000);
function cancelLoad(){
 clearTimeout(stallT1);clearTimeout(stallT2);stallT1=stallT2=0;
 audioSeq++;                       // отменяем все незавершённые колбэки загрузки
 setLoading(false);
 try{au.pause()}catch(e){}
 try{au.removeAttribute('src');au.load()}catch(e){}
 try{if(yt&&yt.stopVideo)yt.stopVideo()}catch(e){}
}
function streamFail(kind){
 cancelLoad();
 var vid=(cur&&cur.vid)||'';
 var title='Поток не загрузился',msg='Загрузка идёт слишком долго. Выключите VPN или прокси и попробуйте снова.';
 if(kind==='region'){title='Трек недоступен в вашей стране';msg='Включите VPN и попробуйте снова.'}
 else if(kind==='unavailable'){title='Трек недоступен';msg='Возможно, он удалён или закрыт для встраивания.'}
 else if(kind==='badid'){title='Некорректная ссылка';msg='Выберите трек из поиска заново.'}
 else if(kind==='extract'){title='Не удалось разобрать поток';msg='Попробуйте встроенный плеер или обновите yt-dlp.'}
 else if(kind==='nodlp'){title='Не удалось получить yt-dlp';msg='Без него остаётся только встроенный плеер. Проверьте интернет и нажмите «Повторить».'}
 else if(kind==='file'){title='Файл не открылся';msg='Возможно, он перемещён, переименован или удалён с диска. Обновите папку в разделе «Файлы».'}
 else if(kind==='iframe'){title='Встроенный плеер не загрузился';msg='Интерфейс разблокирован: выберите другой трек или нажмите «Повторить». Обычно помогает VPN или повторная попытка.'}
 else if(kind==='bot'){msg='Сервис считает соединение подозрительным. Выключите VPN или прокси и попробуйте снова.'}
 else if(kind==='network'){msg='Нет связи с сервисом. Проверьте интернет, выключите VPN или прокси и попробуйте снова.'}
 else if(kind==='timeout'){msg='Сервис не ответил вовремя. Выключите VPN или прокси и попробуйте снова.'}
 $('sflt').textContent=title;$('sflm').textContent=msg;
 $('sflif').hidden=!vid;
 $('sfl').hidden=false;
 flash(kind==='region'?'Включите VPN и повторите':'Выключите VPN или прокси и повторите');
}
function retryStream(){
 $('sfl').hidden=true;pendingKind='';
 cancelLoad();                     // без этого playQ упрётся в состояние загрузки
 if(qi>=0&&qi<Q.length&&Q[qi]){playQ(qi);return}
 if(cur&&cur.vid){Q=[cur];playQ(0);return}
 flash('Нечего перезапускать');
}
function tryIframe(){
 $('sfl').hidden=true;
 var vid=(cur&&cur.vid)||'';
 if(!vid){flash('Выберите трек из поиска');return}
 cancelLoad();
 startYT(vid);armStall(audioSeq,STALL_AFTER_FAIL);
}
$('sflretry').onclick=retryStream;
$('sflif').onclick=tryIframe;
function busyWait(){if(!loading)return false;flash('Дождитесь загрузки потока');return true}
function startYT(vid){
  var my=audioSeq;
  mode='yt';try{au.pause()}catch(e){}pend=vid;
  setLoading(true,'Загружаю встроенный плеер…');
  // Сторож ставится здесь, а не у вызывающего: раньше пути без armStall
  // оставляли интерфейс заблокированным навсегда.
  armStall(my,STALL_IFRAME,5000);
  if(!window.YT){
    var s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';
    s.onerror=function(){if(my!==audioSeq)return;pendingKind='iframe';streamFail('iframe')};
    document.head.appendChild(s);window.onYouTubeIframeAPIReady=function(){if(my!==audioSeq)return;mk()};return;
  }
  if(YT.Player){mk();return}
  var n=0;(function tryMk(){
    if(my!==audioSeq)return;
    if(yt)return;
    if(YT.Player){mk();return}
    if(n++<24)setTimeout(tryMk,250);else{pendingKind='iframe';streamFail('iframe')}
  })();
}
function playQ(i){
  if(busy()){flash('Дождитесь загрузки потока');return}
  console.log('[DEBUG] playQ index:',i,'Q len:',Q.length);
  var t=Q[i];if(!t)return;
  var my=++audioSeq;lastSwitch=Date.now();qi=i;cur=t;addHist(t);sessStart(t.vid);
  // полностью сбрасываем предыдущий поток, чтобы он не играл фоном
  au.onloadedmetadata=null;au.oncanplay=null;
  try{au.pause()}catch(e){}
  try{au.removeAttribute('src');au.load()}catch(e){}
  if(yt&&yt.pauseVideo)yt.pauseVideo();
  setLoading(true,'Загружаю поток…');
  $('sfl').hidden=true;pendingKind='';armStall(my);
  $('em').hidden=true;meta(t.tt,t.art);rpcPush(true);act=-1;offs=offsGet(trackKey(t));$('of').textContent=offs?offs.toFixed(0):'0';beatOff=0;favUI();viewsShow(t.vid);fireRender();bgset(t);getLyrics(t.art,t.tt,t.dur);applyRate();saveSession();notifyTrack(t);
 if($('res').classList.contains('open'))panel();
 // F12: локальный файл играем через свой протокол, без yt-dlp и интернета
 if(t.loc){
  mode='file';
  au.oncanplay=function(){if(my!==audioSeq)return;if(loading)setLoading(false)};
  au.onloadedmetadata=function(){if(my!==audioSeq)return;if(isFinite(au.duration)&&au.duration>0&&!t.dur)t.dur=au.duration;rpcPush(true)};
  au.ondurationchange=function(){if(my!==audioSeq)return;if(isFinite(au.duration)&&au.duration>0&&Math.abs((t.dur||0)-au.duration)>0.5){t.dur=au.duration;if(cur===t)rpcPush(true)}};
  au.src='mplayer://local/?p='+encodeURIComponent(t.p);
  au.load();
  au.play().catch(function(){if(my!==audioSeq)return;streamFail('file')});
  markStarted();
  return;
 }
 var bin=window.api&&window.api.ytAudio;
 if(!bin){startYT(t.vid);return}
 bin(t.vid).then(function(r){
  if(my!==audioSeq)return;
  if(r&&r.error){
   pendingKind=r.error;
   // Это либо не лечится встроенным плеером, либо причина внешняя (VPN/сеть/регион) —
   // сразу говорим пользователю, а не ждём ещё один таймаут.
   if(r.error==='badid'||r.error==='unavailable'||r.error==='region'||
      r.error==='bot'||r.error==='network'||r.error==='timeout'){streamFail(r.error);return}
   // Проблема самого yt-dlp — встроенный плеер вполне может сработать.
   startYT(t.vid);armStall(my,STALL_AFTER_FAIL);return;
  }
  if(!r||!r.url){pendingKind='empty';startYT(t.vid);armStall(my,STALL_AFTER_FAIL);return}
   if(my!==audioSeq)return;
   mode='yt-audio';au.src=r.url;au.load();
   au.oncanplay=function(){if(my!==audioSeq)return;if(loading)setLoading(false)};
   // длительность становится известна только здесь — повторяем presence с прогресс-баром
   au.onloadedmetadata=function(){if(my!==audioSeq)return;rpcPush(true)};
   setLoading(true,'Буферизация…');
  au.play().catch(function(){if(my!==audioSeq)return;pendingKind='slow';startYT(t.vid);armStall(my,STALL_AFTER_FAIL)});
  clearTimeout(playQ._wd);playQ._wd=setTimeout(function(){
   if(my!==audioSeq||mode!=='yt-audio'||!cur||cur.vid!==t.vid)return;
   if(au.currentTime<0.5){pendingKind=pendingKind||'slow';startYT(t.vid);armStall(my,STALL_AFTER_FAIL)}
  },4500);
 }).catch(function(){if(my!==audioSeq)return;pendingKind=pendingKind||'network';startYT(t.vid);armStall(my,STALL_AFTER_FAIL)})}
function mk(){if(yt)return;yt=new YT.Player('yt',{width:'100%',height:'100%',videoId:pend,playerVars:{autoplay:1,controls:0,rel:0,modestbranding:1,playsinline:1,fs:0,iv_load_policy:3,origin:location.origin},events:{
 onReady:function(){yt.setVolume(+$('vol').value);applyRate();yt.playVideo()},
 onStateChange:function(e){ytS=e.data;icon();rpcPush(true);if(ytS===1){markStarted();applyResume()}if(ytS===0&&mode==='yt'){markDone();autoNext()}},
 onError:function(){flash('Этот трек нельзя встроить, включаю следующий');setTimeout(nextQ,1000)}}})}
function nextQ(){
 var ni=nextIndex();
 if(ni>=0){playQ(ni);return}
 if(Q.length>1){resetPlayed();playQ(shuffle?Math.floor(Math.random()*Q.length):0)}
}
function autoNext(){
 if(!S.next)return;
 // повтор одного трека: просто начинаем его заново, не пересоздавая запись в истории
 if(repeatMode===2){seek(0);if(mode==='yt'){try{yt.playVideo()}catch(e){}}else au.play().catch(function(){});return}
 var ni=nextIndex();
 if(ni>=0){playQ(ni);return}
 if(!S.autorec)return;
 function go(list){
   if(!list||!list.length)return;
   Q=Q.concat(list);
   if(qi+1<Q.length)playQ(qi+1);
 }
 vibeRecs(function(list){
  if(list.length)go(list);
  else generateRecs(go);
 });
}
// ---- свой файл ----
$('fileB').onclick=function(){$('fa').click()};$('fa').onchange=function(e){handle(e.target.files)};
function handle(fs){var a=null,l=null,v=null;$('sfl').hidden=true;clearTimeout(stallT1);clearTimeout(stallT2);stallT1=stallT2=0;Array.prototype.forEach.call(fs,function(f){if(/\.lrc$/i.test(f.name))l=f;else if(f.type.indexOf('audio')===0)a=f;else if(f.type.indexOf('video')===0||/\.(mp4|webm|mov|mkv|m4v|ogv)$/i.test(f.name))v=f});
 if(v){var cvv=$('cvv');cvv.src=URL.createObjectURL(v);cvv.classList.add('on');cvv.play().catch(function(){});flash('Видео-фон в квадрате включён')}
 if(a){var n=a.name.replace(/\.[^.]+$/,'').replace(/_/g,' '),p=n.split(' - '),art=p.length>1?p[0]:'',tt=p.length>1?p.slice(1).join(' - '):n;
  if(yt&&yt.pauseVideo)yt.pauseVideo();audioSeq++;lastSwitch=Date.now();mode='file';qi=-1;Q=[];cur={vid:'',tt:tt,art:art,dur:0};sessStart('');var e=$('em');e.hidden=false;e.style.backgroundImage='none';e.textContent='♪ '+tt;meta(tt,art||'Свой файл');favUI();viewsShow('');fireRender();bgset({th:'',tt:tt});beatOff=0;
  au.src=URL.createObjectURL(a);act=-1;offs=offsGet(trackKey(cur));$('of').textContent=offs?offs.toFixed(0):'0';au.onloadedmetadata=function(){if(!l&&isFinite(au.duration))getLyrics(art,tt,au.duration,art?'':tt);if(isFinite(au.duration)&&au.duration>0&&cur&&Math.abs((cur.dur||0)-au.duration)>0.5){cur.dur=au.duration;rpcPush(true)}};au.play().catch(function(){})}
 if(l)l.text().then(function(t){showL(parseLrc(t),false)})}
addEventListener('dragover',function(e){e.preventDefault()});addEventListener('drop',function(e){e.preventDefault();handle(e.dataTransfer.files)});
au.onplay=function(){icon();markStarted();applyResume();rpcPush(true);applyRate();if(mode==='file'&&!ctx)try{ctx=new AudioContext();an=ctx.createAnalyser();an.fftSize=512;ctx.createMediaElementSource(au).connect(an);an.connect(ctx.destination);fd=new Uint8Array(an.frequencyBinCount)}catch(e){an=null}if(ctx&&ctx.state==='suspended')ctx.resume().catch(function(){})};
au.onpause=function(){icon();rpcPush(true);saveSession()};au.onseeking=function(){sess.skip=true};au.onended=function(){icon();markDone();if(mode!=='yt')autoNext()};
au.onerror=function(){console.log('[DEBUG] audio error code:',au.error&&au.error.code);if(mode==='yt-audio'&&cur&&cur.vid){flash('Поток не открылся, включаю встроенный плеер');startYT(cur.vid)}};
document.addEventListener('pointerdown',function(){if(ctx&&ctx.state==='suspended')ctx.resume().catch(function(){})},{passive:true});
// ---- текст (LRCLIB) ----
function parseLrc(t){
 var o=[],off=0;
 t.split(/\r?\n/).forEach(function(r){
  var mo=/^\[offset:\s*([+-]?\d+)\s*\]/i.exec(r.trim());
  if(mo){off=(+mo[1]||0)/1000;return}
  var m=r.match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/);
  if(!m)return;
  var rest=m[3],times=[[+m[1],+m[2]]],mm;
  // несколько меток на одну строку: [00:12.00][00:56.00]припев
  while((mm=/^\[(\d+):(\d+(?:\.\d+)?)\]/.exec(rest))){
   times.push([+mm[1],+mm[2]]);
   rest=rest.slice(mm[0].length);
  }
  var txt=rest.trim();
  if(!txt)return;
  times.forEach(function(tm){o.push({t:tm[0]*60+tm[1],s:txt})});
 });
 if(off)o.forEach(function(x){x.t=Math.max(0,x.t+off)});   // [offset:] сдвигает весь текст
 o.sort(function(a,b){return a.t-b.t});
 return o;
}
// ---- F11: варианты текста и память сдвига на трек ----
var lyrVar=[],lyrVarIdx=0;
function lyrVarPaint(){
 var w=$('lv'),b=$('lvBtn');
 if(!w||!b)return;
 if(lyrVar.length<2){w.hidden=true;return}
 w.hidden=false;b.textContent='Вариант '+(lyrVarIdx+1)+'/'+lyrVar.length;
}
function trackKey(t){
 t=t||cur||{};
 return t.vid?('v:'+t.vid):('t:'+(t.tt||'')+'|'+(t.art||''));
}
function offsGet(k){var m=ld('offsets',{});return +m[k]||0}
function offsSet(k,v){
 var m=ld('offsets',{});
 if(!v)delete m[k];else m[k]=+v;
 var ks=Object.keys(m);
 if(ks.length>400){for(var i=0;i<ks.length-400;i++)delete m[ks[i]]}
 sv('offsets',m);
}
function showL(arr,isPlain,note){L=arr;plain=isPlain;$('ly').classList.toggle('plain',isPlain);$('nd').hidden=isPlain||!arr.length;
 $('lyin').innerHTML=arr.length?arr.map(function(l,i){return'<div class="ln" data-i="'+i+'">'+esc(l.s)+'</div>'}).join(''):'<div class="sm">'+esc(note||'Текст не найден')+'</div>';act=-1;$('ly').scrollTop=0;
 var ns=$('lyin').children;for(var n=0;n<ns.length;n++)ns[n].style.animationDelay=(Math.min(n,14)*0.04)+'s'}
function getLyrics(a,t,d,q){var my=++seq;lyrVar=[];lyrVarIdx=0;lyrVarPaint();if(!q)showL([],false,'Ищу текст…');
 var urls=[];if(q){urls.push('https://lrclib.net/api/search?q='+encodeURIComponent(q))}
 else{urls.push('https://lrclib.net/api/search?track_name='+encodeURIComponent(t)+'&artist_name='+encodeURIComponent(a));if(a&&t)urls.push('https://lrclib.net/api/search?q='+encodeURIComponent(a+' '+t));if(t)urls.push('https://lrclib.net/api/search?q='+encodeURIComponent(t))}
 var ui=0;
 function next(){if(my!==seq)return;if(ui>=urls.length){lyrVar=[];lyrVarPaint();showL([],false,'Текст не найден');return}
  fetch(urls[ui++]).then(function(r){return r.json()}).then(function(list){if(my!==seq)return;list=list||[];
   var s=list.filter(function(x){return x.syncedLyrics});if(d&&s.length)s.sort(function(x,y){return Math.abs(x.duration-d)-Math.abs(y.duration-d)});
   if(s.length){
    // F11: держим все синхронные варианты, чтобы можно было переключиться
    lyrVar=s.slice(0,8).map(function(x){return x.syncedLyrics});lyrVarIdx=0;lyrVarPaint();
    showL(parseLrc(lyrVar[0]),false);return;
   }
   var p=list.filter(function(x){return x.plainLyrics})[0];
   if(p){lyrVar=[];lyrVarPaint();var lines=p.plainLyrics.split(/\r?\n/).filter(Boolean);var dur=d||180;var step=dur/Math.max(lines.length,1);showL(lines.map(function(x,ix){return{t:ix*step,s:x}}),true);return}
   next()}).catch(function(){next()})}
 next()}
$('lyin').ondblclick=function(e){if(Date.now()-lastSwitch<800)return;var n=e.target.closest('.ln');if(!n||plain)return;offs=L[n.dataset.i].t-T();$('of').textContent=offs.toFixed(0);offsSet(trackKey(),offs);act=-1;flash('Текст синхронизирован и запомнен')};
$('m1').onclick=function(){offs-=1;$('of').textContent=offs.toFixed(0);offsSet(trackKey(),offs)};$('p1').onclick=function(){offs+=1;$('of').textContent=offs.toFixed(0);offsSet(trackKey(),offs)};
$('of').onclick=function(){offs=0;$('of').textContent='0';offsSet(trackKey(),0);act=-1;flash('Сдвиг текста сброшен')};
// F11: переключение между вариантами текста с LRCLIB
$('lvBtn').onclick=function(){
 if(lyrVar.length<2)return;
 lyrVarIdx=(lyrVarIdx+1)%lyrVar.length;
 offs=offsGet(trackKey());$('of').textContent=offs?offs.toFixed(0):'0';act=-1;
 showL(parseLrc(lyrVar[lyrVarIdx]),false);lyrVarPaint();
 flash('Текст: вариант '+(lyrVarIdx+1)+' из '+lyrVar.length);
};
// ---- такт: «Бит» (звук компьютера только для анализа) и «Тап» ----
function setBpm(v){bpm=v;$('bpm').textContent=Math.round(v)}
$('tap').onclick=function(){var n=performance.now();if(taps.length&&n-taps[taps.length-1]>2000)taps=[];taps.push(n);beatOff=T();if(taps.length>=3)setBpm(Math.max(50,Math.min(220,60000/((taps[taps.length-1]-taps[0])/(taps.length-1)))))};
$('loop').onclick=function(){var b=$('loop');
 if(loopOn){loopOn=false;b.classList.remove('on');b.textContent='Бит';flash('Бит выключен');return}
 ((window.api&&window.api.allowCapture)?window.api.allowCapture().catch(function(){}):Promise.resolve()).then(function(){return navigator.mediaDevices.getDisplayMedia({video:true,audio:true})}).then(function(s){s.getVideoTracks().forEach(function(t){t.stop()});
  if(!s.getAudioTracks().length){flash('Не удалось подхватить звук');return}
  var c=new AudioContext();an2=c.createAnalyser();an2.fftSize=512;c.createMediaStreamSource(s).connect(an2);fd2=new Uint8Array(an2.frequencyBinCount);
  loopOn=true;b.classList.add('on');b.textContent='Бит ✓';flash('Фон бьётся по реальному звуку. Ничего не записывается.')}).catch(function(){flash('Не удалось подхватить звук')})};
// ---- фон под обложку ----
function h2r(h){var f=function(n){var k=(n+h/30)%12;return Math.round(255*(.5-.4*Math.max(-1,Math.min(k-3,9-k,1))))};return[f(0),f(8),f(4)]}
function hashC(s){var h=0;s=String(s||'x');for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))%360;return h2r(h)}
function boost(c){var m=(c[0]+c[1]+c[2])/3;c=c.map(function(v){return Math.max(0,Math.min(255,m+(v-m)*1.7))});var mx=Math.max(c[0],c[1],c[2],1),f=Math.min(3,230/mx);return c.map(function(v){return Math.round(v*f)})}
function rgb2hue(c){var r=c[0]/255,g=c[1]/255,b=c[2]/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b),df=mx-mn,h=0;if(df){if(mx===r)h=((g-b)/df)%6;else if(mx===g)h=(b-r)/df+2;else h=(r-g)/df+4;h*=60;if(h<0)h+=360}return h}
function setAc(c){if(S&&S.autoaccent===false)c=hex2rgb(S.accent);ac=c;acHue=rgb2hue(c);var r=document.documentElement.style;r.setProperty('--ac',c.join(' '));r.setProperty('--red','rgb('+c.join(',')+')')}
function bgset(t){var b=$('bg');b.style.opacity=0;setTimeout(function(){b.style.backgroundImage=t.th?'url('+t.th+')':'none';b.style.opacity=t.th?.8:0},350);var cvi=$('cvi');if(cvi){if(t.img||t.th){cvi.style.backgroundImage='url("'+(t.img||t.th)+'")';cvi.classList.add('on')}else{cvi.classList.remove('on')}}
 var key=t.vid||t.tt;if(!t.th){setAc(hashC(key));return}
 var im=new Image();im.crossOrigin='anonymous';im.onerror=function(){setAc(hashC(key))};
 im.onload=function(){try{var c=document.createElement('canvas');c.width=c.height=24;var x=c.getContext('2d');x.drawImage(im,0,0,24,24);var d=x.getImageData(0,0,24,24).data,r=0,g=0,bl=0,w=0;
  for(var i=0;i<d.length;i+=4){var mx=Math.max(d[i],d[i+1],d[i+2]),mn=Math.min(d[i],d[i+1],d[i+2]),wt=(mx-mn+10)*(mx+20);r+=d[i]*wt;g+=d[i+1]*wt;bl+=d[i+2]*wt;w+=wt}
  setAc(boost([r/w,g/w,bl/w]))}catch(e){setAc(hashC(key))}};im.src=t.th}
// ---- управление ----
$('pp').onclick=tog;$('bk').onclick=function(){T()>3||qi<1?seek(0):playQ(qi-1)};$('fw').onclick=function(){Q.length>1?nextQ():seek(T()+10)};
$('seek').oninput=function(e){seek(e.target.value/1000*D());e.target.style.setProperty('--v',(e.target.value/10)+'%')};
var skEl=$('seek');skEl.addEventListener('pointerdown',function(){skEl._drag=true});addEventListener('pointerup',function(){skEl._drag=false});
$('vol').oninput=function(e){var v=+e.target.value;au.volume=v/100;if(yt&&yt.setVolume)yt.setVolume(v);e.target.style.setProperty('--v',v+'%');S.vol=v;saveS()};
$('lyb').onclick=function(e){e.currentTarget.classList.toggle('on');$('app').classList.toggle('nolyr')};
addEventListener('keydown',function(e){if(e.target.tagName==='INPUT'&&e.target.type!=='range')return;if(e.code==='Space'){e.preventDefault();tog()}if(e.code==='ArrowRight')seek(T()+5);if(e.code==='ArrowLeft')seek(T()-5);if(e.code==='BracketLeft'){var i0=RATES.indexOf(+S.speed);setRate(RATES[Math.max(0,(i0<0?2:i0)-1)]);flash('Скорость: '+rateLabel(S.speed))}if(e.code==='BracketRight'){var i1=RATES.indexOf(+S.speed);setRate(RATES[Math.min(RATES.length-1,(i1<0?2:i1)+1)]);flash('Скорость: '+rateLabel(S.speed))}});
// ---- анимации ----
var vc=$('vis'),vx=vc.getContext('2d'),NB=56,sm=[];for(var b=0;b<NB;b++)sm.push(0);
var lb=[[0,'В рекомендациях'],[.38,'В топе'],[.8,'Топ-1']];
function pick(a,p){var r=a[0][1];a.forEach(function(x){if(p>=x[0])r=x[1]});return r}
function fmtN(n){return Math.round(n).toLocaleString('ru-RU').replace(/[\u00a0\u202f]/g,' ')}
function frame(ts){ts=ts||0;var c=T(),d=D(),p=d?Math.max(0,Math.min(1,c/d)):0,pl=playing(),root=document.documentElement.style;
 var w=Math.floor(vc.clientWidth*devicePixelRatio),h=Math.floor(vc.clientHeight*devicePixelRatio);
 if(vc.width!==w||vc.height!==h){vc.width=w;vc.height=h}
 var A=loopOn?an2:(mode==='file'&&pl?an:null),F=loopOn?fd2:fd,real=false,bass=0;
 if(A&&F&&ts-(frame._an||0)>=50){frame._an=ts;A.getByteFrequencyData(F);var s=0;for(var k=1;k<=4;k++)s+=F[k];bass=s/4/255;real=bass>0||F[10]>0;avgB+=(bass-avgB)*.02}
 var ph=(((c-beatOff)*bpm/60)%1+1)%1,kick=pl?Math.exp(-ph*5):0,tg=real?Math.max(0,Math.min(1,(bass-avgB*.85)*3.2+bass*.25)):kick;
 pu+=(tg-pu)*(tg>pu?.6:.12);
 if(ts-(frame._ui||0)>=100){frame._ui=ts;root.setProperty('--p',p.toFixed(4));root.setProperty('--pulse',pu.toFixed(3));
  $('cur').textContent=fmt(c);$('rem').textContent='-'+fmt(d-c);
  var sk=$('seek');if(!sk._drag){sk.value=p*1000;sk.style.setProperty('--v',p*100+'%')}
  fameFrame(p);
  var bs=bars.children,nn=bs.length;for(var q=0;q<nn;q++){bs[q].style.height=Math.min(100,(18+q*2.6+Math.sin(q*1.7)*8)*(.6+p*.6))+'%';bs[q].className=q>nn-1-Math.ceil(p*8+2)?'r':''}
  fireRender()}
  if(ts-(frame._viz||0)>=33){frame._viz=ts;vx.clearRect(0,0,w,h);var bw=w/NB,col=ac.join(',');
  for(var j=0;j<NB;j++){var v=real?F[1+Math.floor(j*1.4)]/255:pl?(.25+.3*Math.sin(ts/260+j*.5)*Math.sin(ts/610+j*.21)+.45*kick*(1-j/NB))*(.7+.3*Math.sin(ts/380)):0;
   v=Math.max(0,v);sm[j]+=(v-sm[j])*.3;var bh=sm[j]*h*.9+2;vx.fillStyle='rgba('+col+','+(.35+sm[j]*.6)+')';vx.fillRect(j*bw+bw*.2,h-bh,bw*.6,bh)}}
 if(L.length){var cc=c+offs,i=-1;for(var m=0;m<L.length;m++)if(cc>=L[m].t)i=m;
  var ns=$('lyin').children;
  if(i!==act){act=i;for(var n=0;n<ns.length;n++)ns[n].className='ln'+(n===i?' act':n<i?' past':'');if(i>=0){if(plain){ns[i].scrollIntoView({block:'center',behavior:S.smooth?'smooth':'auto'})}else{var lh=$('ly').clientHeight||1;var y=-(ns[i].offsetTop+ns[i].offsetHeight/2-lh/2);$('lyin').style.transform='translateY('+y+'px)'}}}}
 requestAnimationFrame(frame)}
requestAnimationFrame(frame);
var cv=$('snow'),cx=cv.getContext('2d'),P=[];function rs(){cv.width=innerWidth;cv.height=innerHeight;act=-1}rs();addEventListener('resize',rs);
for(var s=0;s<50;s++)P.push({x:Math.random(),y:Math.random(),r:Math.random()*1.6+.4,v:Math.random()*.0004+.0001,a:Math.random()*.5+.2});
(function sn(ts){ts=ts||0;if(!S.snow||ts-(sn._t||0)<45){requestAnimationFrame(sn);return}sn._t=ts;cx.clearRect(0,0,cv.width,cv.height);P.forEach(function(o){o.y+=o.v*(1+pu*5);if(o.y>1)o.y=0;cx.fillStyle='rgba(255,255,255,'+Math.min(1,o.a+pu*.3)+')';cx.beginPath();cx.arc(o.x*cv.width,o.y*cv.height,o.r*(1+pu*.9),0,7);cx.fill()});requestAnimationFrame(sn)})();
// ---- живая сцена в «квадрате» ----
var cvf=$('cvfx'),cfx=cvf&&cvf.getContext('2d'),orbs=[],spk=[];
for(var oi=0;oi<4;oi++)orbs.push({x:Math.random(),y:Math.random(),r:.16+Math.random()*.22,h:Math.random()*360,vx:(Math.random()-.5)*.014,vy:(Math.random()-.5)*.014,sp:.15+Math.random()*.3});
for(var si=0;si<12;si++)spk.push({x:Math.random(),y:Math.random(),r:Math.random()*1.7+.4,ph:Math.random()*6.28,sp:.3+Math.random()*.9});
function coverFX(ts){ts=ts||0;if(!cfx)return;if(!S.fx){cfx.clearRect(0,0,cvf.width,cvf.height);requestAnimationFrame(coverFX);return}if(ts-(coverFX._t||0)<45){requestAnimationFrame(coverFX);return}coverFX._t=ts;var cw=cvf.clientWidth,ch=cvf.clientHeight;if(!cw||!ch){requestAnimationFrame(coverFX);return}
 if(cvf.width!==Math.floor(cw*devicePixelRatio)||cvf.height!==Math.floor(ch*devicePixelRatio)){cvf.width=Math.floor(cw*devicePixelRatio);cvf.height=Math.floor(ch*devicePixelRatio)}
 var W=cvf.width,H=cvf.height,t=ts/1000,pl=playing();
 cfx.clearRect(0,0,W,H);cfx.globalCompositeOperation='lighter';
 for(var i=0;i<orbs.length;i++){var o=orbs[i];o.x+=o.vx*(pl?1.6:1);o.y+=o.vy*(pl?1.6:1);
  if(o.x<-.3)o.x=1.3;if(o.x>1.3)o.x=-.3;if(o.y<-.3)o.y=1.3;if(o.y>1.3)o.y=-.3;
  var rad=(o.r+.04*Math.sin(t*o.sp+o.h))*(1+pu*.4)*Math.max(W,H);
  var hue=(acHue+o.h+(pl?t*10:0))%360;
  var g=cfx.createRadialGradient(o.x*W,o.y*H,0,o.x*W,o.y*H,rad);
  g.addColorStop(0,'hsla('+hue.toFixed(0)+',85%,62%,'+(0.15+pu*.17).toFixed(3)+')');g.addColorStop(1,'hsla('+hue.toFixed(0)+',85%,50%,0)');
  cfx.fillStyle=g;cfx.beginPath();cfx.arc(o.x*W,o.y*H,rad,0,7);cfx.fill()}
 for(var j=0;j<spk.length;j++){var s=spk[j];if(pl)s.y-=s.sp*.0012;if(s.y<0){s.y=1;s.x=Math.random()}
  var a=.18+.45*Math.abs(Math.sin(t*s.sp+s.ph));
  cfx.fillStyle='rgba(255,255,255,'+(a*(0.6+pu*.4)).toFixed(3)+')';cfx.beginPath();cfx.arc(s.x*W,s.y*H,s.r*(1+pu*.7),0,7);cfx.fill()}
 cfx.globalCompositeOperation='source-over';requestAnimationFrame(coverFX)}
if(cvf)requestAnimationFrame(coverFX);
// ---- отклик кнопок: волна при нажатии ----
document.addEventListener('pointerdown',function(e){
 var b=e.target&&e.target.closest?e.target.closest('button'):null;if(!b)return;
 var d=document.createElement('span');d.className='ripple';
 var r=b.getBoundingClientRect();
 d.style.left=(e.clientX-r.left)+'px';d.style.top=(e.clientY-r.top)+'px';
 b.appendChild(d);setTimeout(function(){try{d.remove()}catch(x){}},520);
},{passive:true});
histStat();
favUI();fireRender();repaintModes();mediaSetup();mediaUpdate();
restoreSession();
// ---- новогодний режим ----
var nyColors=['#e63946','#ffb703','#2a9d8f','#f4a261','#e76f51','#ffd166'];
var NYSVG='http://www.w3.org/2000/svg';
function nyGarland(){
 var g=$('garland');if(!g)return;
 if(!document.body.classList.contains('newyear')){g.innerHTML='';return}
 g.innerHTML='';
 var w=innerWidth,n=Math.max(14,Math.round(w/48)+1);
 var pts=[],i;
 for(i=0;i<n;i++){
  var x=(i/(n-1))*w;
  var y=11+6*Math.abs(Math.sin(i*1.9));
  pts.push({x:x,y:y});
 }
 var svg=document.createElementNS(NYSVG,'svg');svg.setAttribute('height','40');
 var d='';
 for(i=0;i<n-1;i++){
  var a=pts[i],b=pts[i+1],mx=(a.x+b.x)/2,my=Math.max(a.y,b.y)+22;
  d+='M'+a.x.toFixed(1)+' '+a.y.toFixed(1)+' Q'+mx.toFixed(1)+' '+my.toFixed(1)+' '+b.x.toFixed(1)+' '+b.y.toFixed(1)+' ';
 }
 var path=document.createElementNS(NYSVG,'path');path.setAttribute('d',d);
 svg.appendChild(path);g.appendChild(svg);
 for(i=0;i<n;i++){
  var p=pts[i],el=document.createElement('i');
  if(i%5===2){                              // шары висят между лампочками
   el.className='o';
   el.style.setProperty('--c',nyColors[(i*3)%nyColors.length]);
   el.style.left=(p.x-10)+'px';el.style.top=(p.y+2)+'px';
   el.style.animation='swing '+(2.4+(i%3)*.4)+'s ease-in-out infinite';
   el.style.animationDelay=(-i*0.21)+'s';
  }else{
   el.style.color=nyColors[i%nyColors.length];
   el.style.left=(p.x-7)+'px';el.style.top=(p.y-2)+'px';
   el.style.animation='swing 2.6s ease-in-out infinite, glow 1.5s ease-in-out infinite alternate';
   el.style.animationDelay='0s, '+((i*0.19)%1.5).toFixed(2)+'s';
  }
  g.appendChild(el);
 }
}
// фоновая графика: боке, звёзды и крупный снег
var NX=$('nyfx'),ncx=NX&&NX.getContext('2d'),nyOrbs=[],nyFlakes=[],nyStars=[];
(function(){
 var i,c=['#ffb703','#e63946','#2a9d8f','#ffd166','#f4a261','#fff3cf'];
 for(i=0;i<26;i++)nyOrbs.push({x:Math.random(),y:Math.random(),r:.05+Math.random()*.11,
  c:c[i%c.length],a:.10+Math.random()*.14,vx:(Math.random()-.5)*.00016,vy:-(.00006+Math.random()*.00014),
  ph:Math.random()*6.28,sp:.4+Math.random()*.8});
 for(i=0;i<46;i++)nyStars.push({x:Math.random(),y:Math.random()*.7,s:.6+Math.random()*1.1,ph:Math.random()*6.28,sp:.8+Math.random()*1.6});
 for(i=0;i<80;i++)nyFlakes.push({x:Math.random(),y:Math.random(),r:.7+Math.random()*2.2,
  vy:.00022+Math.random()*.0006,sw:Math.random()*6.28,sws:.4+Math.random()*1.1,a:.35+Math.random()*.55});
})();
function nyFxSize(){
 if(!NX)return;
 var dpr=window.devicePixelRatio||1;
 NX.width=Math.floor(innerWidth*dpr);NX.height=Math.floor(innerHeight*dpr);
 NX.style.width=innerWidth+'px';NX.style.height=innerHeight+'px';
 if(ncx)ncx.setTransform(dpr,0,0,dpr,0,0);
}
nyFxSize();addEventListener('resize',nyFxSize);
(function nyFx(ts){
 requestAnimationFrame(nyFx);
 if(!NX||!ncx)return;
 var on=document.body.classList.contains('newyear');
 if(!on){if(nyFx._on){ncx.clearRect(0,0,innerWidth,innerHeight);nyFx._on=false}return}
 nyFx._on=true;
 ts=ts||0;if(ts-(nyFx._t||0)<33||document.hidden)return;
 var dt=Math.min(80,ts-(nyFx._t||0));nyFx._t=ts;
 var W=innerWidth,H=innerHeight,t=ts/1000;
 ncx.clearRect(0,0,W,H);
 // боке
 ncx.globalCompositeOperation='lighter';
 for(var i=0;i<nyOrbs.length;i++){
  var o=nyOrbs[i];o.x+=o.vx*dt;o.y+=o.vy*dt;
  if(o.y<-.2){o.y=1.1;o.x=Math.random()}
  if(o.x<-.2)o.x=1.2;if(o.x>1.2)o.x=-.2;
  var rad=o.r*Math.max(W,H)*(1+Math.sin(t*o.sp+o.ph)*.12+pu*.25);
  var al=o.a*(.75+.25*Math.sin(t*o.sp*1.3+o.ph))*(1+pu*.6);
  var gx=o.x*W,gy=o.y*H;
  var grad=ncx.createRadialGradient(gx,gy,0,gx,gy,rad);
  grad.addColorStop(0,nyHexA(o.c,al));grad.addColorStop(.45,nyHexA(o.c,al*.45));grad.addColorStop(1,nyHexA(o.c,0));
  ncx.fillStyle=grad;ncx.beginPath();ncx.arc(gx,gy,rad,0,7);ncx.fill();
 }
 // звёзды
 ncx.globalCompositeOperation='source-over';
 for(i=0;i<nyStars.length;i++){
  var st=nyStars[i],sa=.25+.65*Math.abs(Math.sin(t*st.sp+st.ph));
  ncx.fillStyle='rgba(255,244,214,'+sa.toFixed(3)+')';
  ncx.beginPath();ncx.arc(st.x*W,st.y*H,st.s,0,7);ncx.fill();
 }
 // снег (уважает настройку «Снег на фоне»)
 if(S.snow){
  for(i=0;i<nyFlakes.length;i++){
   var f=nyFlakes[i];f.y+=f.vy*dt*(1+pu*3);f.sw+=f.sws*dt*.001;
   if(f.y>1.05){f.y=-.05;f.x=Math.random()}
   var fx=f.x*W+Math.sin(f.sw)*18, fy=f.y*H;
   ncx.fillStyle='rgba(240,248,255,'+Math.min(1,f.a+pu*.2).toFixed(3)+')';
   ncx.beginPath();ncx.arc(fx,fy,f.r*(1+pu*.4),0,7);ncx.fill();
  }
 }
})(0);
function nyHexA(hex,a){
 var n=parseInt(hex.slice(1),16);
 return 'rgba('+((n>>16)&255)+','+((n>>8)&255)+','+(n&255)+','+Math.max(0,Math.min(1,a)).toFixed(3)+')';
}
function nyToggle(on){
 S.ny=!!on;saveS();
 document.body.classList.toggle('newyear',S.ny);
 nyGarland();
 flash(S.ny?'Новогодний режим включён':'Обычный вид');
 if(S.ny&&!S.snow){S.snow=true;saveS();document.body.classList.remove('no-snow')}
 // синхронизируем галочку в настройках, если она открыта
 var cb=$('s-ny');if(cb)cb.checked=!!S.ny;
}
// режим включён по умолчанию; отключается галочкой в настройках
if(S.ny!==false){S.ny=true;saveS();nyToggle(true)}else nyToggle(false);
addEventListener('resize',nyGarland);
// напоминание после обновления: режим включён по умолчанию, выключить можно в настройках
$('nypopOk').onclick=function(){$('nypop').hidden=true};
$('nypopOff').onclick=function(){$('nypop').hidden=true;nyToggle(false);flash('Новогодний режим отключён — включить можно в настройках')};
(function nyNotice(){
 if(!window.api||!window.api.updateInfo)return;
 window.api.updateInfo().then(function(i){
  var ver=(i&&i.version)||'';
  if(!ver)return;
  if(ld('nyVer','')===ver)return;      // в этой версии уже смотрели
  sv('nyVer',ver);
  // после обновления новогодний режим снова включён по умолчанию
  S.ny=true;saveS();nyToggle(true);
  var p=$('nypop');if(p)p.hidden=false;
 }).catch(function(){});
})();
})();

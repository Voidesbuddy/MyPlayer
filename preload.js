const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('api',{
  ytSearch:q=>ipcRenderer.invoke('yt-search',q),
  ytAudio:vid=>ipcRenderer.invoke('yt-audio',vid),
  ytRadio:vid=>ipcRenderer.invoke('yt-radio',vid),
  ytViews:vid=>ipcRenderer.invoke('yt-views',vid),
  rpcSet:p=>ipcRenderer.invoke('rpc',p),
  setTrayMode:v=>ipcRenderer.invoke('set-tray-mode',v),
  getTrayMode:()=>ipcRenderer.invoke('get-tray-mode'),
  setLogin:v=>ipcRenderer.invoke('set-login',v),
  getLogin:()=>ipcRenderer.invoke('get-login'),
  quit:()=>ipcRenderer.invoke('app-quit'),
  minimize:()=>ipcRenderer.invoke('win-minimize'),
  hide:()=>ipcRenderer.invoke('win-hide'),
  allowCapture:()=>ipcRenderer.invoke('allow-capture'),
  onOpenSettings:cb=>ipcRenderer.on('open-settings',()=>{if(cb)cb()})
});

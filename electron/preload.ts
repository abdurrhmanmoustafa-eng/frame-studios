import { contextBridge, ipcRenderer, webUtils } from 'electron';
contextBridge.exposeInMainWorld('studio', {
  call: (name: string, args?: any) => ipcRenderer.invoke('call', name, args).then((r: any) => { if (r && r.__error) throw new Error(r.__error); return r; }),
  on: (cb: (ev: string, data: any) => void) => { const h = (_e: any, ev: string, d: any) => cb(ev, d); ipcRenderer.on('ev', h); return () => ipcRenderer.off('ev', h); },
  pathFor: (f: File) => webUtils.getPathForFile(f),
});

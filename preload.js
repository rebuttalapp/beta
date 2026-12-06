const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  cfg: () => ipcRenderer.invoke('cfg:get'),
  setKey: k => ipcRenderer.invoke('cfg:set', k),
  asr: pcm => ipcRenderer.invoke('asr', pcm),
  analyze: o => ipcRenderer.invoke('analyze', o),
  save: (b, n) => ipcRenderer.invoke('save', b, n),
  onStatus: f => ipcRenderer.on('asr:status', (e, m) => f(m))
});

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getStats: () => ipcRenderer.invoke('stats:get'),
  getCatalog: () => ipcRenderer.invoke('catalog:get'),
  run: (id, arg) => ipcRenderer.invoke('action:run', id, arg),
});

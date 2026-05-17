const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  invoke: (command, args) => ipcRenderer.invoke(command, args),
  send: (channel, data) => ipcRenderer.send(channel, data),
  open: (options) => ipcRenderer.invoke('dialog_open', options)
});

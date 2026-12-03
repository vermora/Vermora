const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('vm', {
  settings: () => ipcRenderer.invoke('settings:get'),
  setSettings: p => ipcRenderer.invoke('settings:set', p),
  pickFolder: () => ipcRenderer.invoke('folder:pick'),
  openFolder: p => ipcRenderer.invoke('folder:open', p),
  memory: () => ipcRenderer.invoke('memory:read'),
  sessions: () => ipcRenderer.invoke('sessions:list'),
  getSession: id => ipcRenderer.invoke('sessions:get', id),
  saveSession: s => ipcRenderer.invoke('sessions:save', s),
  deleteSession: id => ipcRenderer.invoke('sessions:delete', id),
  tool: (name, args, id) => ipcRenderer.invoke('tool:run', { name, args, id }),
  inside: p => ipcRenderer.invoke('tool:inside', p),
  kill: id => ipcRenderer.invoke('tool:kill', id),
  onOutput: cb => ipcRenderer.on('tool:output', (_, d) => cb(d)),
});

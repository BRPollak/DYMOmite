const { contextBridge, ipcRenderer } = require('electron')

// The desktop origin and in-memory browser session change on each launch.
contextBridge.exposeInMainWorld('dymomite', {
  loadRoll: () => ipcRenderer.sendSync('roll:load'),
  saveRoll: roll => ipcRenderer.sendSync('roll:save', roll),
})

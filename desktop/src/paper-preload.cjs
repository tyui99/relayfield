const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('paperExport',{cards:(score,dim,scaled)=>ipcRenderer.invoke('paper:cards',score,dim,scaled),save:bytes=>ipcRenderer.invoke('paper:save',bytes)});

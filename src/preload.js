const { contextBridge, ipcRenderer } = require("electron");


function Electron() {
	contextBridge.exposeInMainWorld("Electron", {
		getAccentColor: () => ipcRenderer.invoke('electron:system.accent-color')
	});
}

function Chrysalis() {
	contextBridge.exposeInMainWorld("Chrysalis", {
		library: {
			metadata: {
				get: (id) => ipcRenderer.invoke('metadata:get', id)
			},
			getFiles: (directory, type, recursive) => ipcRenderer.invoke('electron:file.scan', directory, type, recursive)
		},
		player: {

		}
	});
}

Electron();
Chrysalis();
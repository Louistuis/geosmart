// GeoSmart: appended to GeoGebra's own preload.js by patch.sh.
// A narrow bridge for the page. The API key only goes in (when the user types
// it into Settings) and is never handed back to the page. Only GeoGebra's own
// app: page gets the bridge; main checks the sender frame on every call too.
if (typeof location === 'object' && location.protocol === 'app:') {
    const { contextBridge: gsBridge, ipcRenderer: gsIpc } = require('electron');
    gsBridge.exposeInMainWorld('geosmartHost', {
        getSettings: () => gsIpc.invoke('geosmart:getSettings'),
        setSettings: (partial) => gsIpc.invoke('geosmart:setSettings', partial),
        setKey: (provider, key) => gsIpc.invoke('geosmart:setKey', provider, key),
        clearKey: (provider) => gsIpc.invoke('geosmart:clearKey', provider),
        testKey: (provider, key) => gsIpc.invoke('geosmart:testKey', provider, key),
        ask: (text, context, images) => gsIpc.invoke('geosmart:ask', { text, context, images }),
        stop: () => gsIpc.invoke('geosmart:stop'),
        newChat: () => gsIpc.invoke('geosmart:newChat'),
        chatgptSignIn: () => gsIpc.invoke('geosmart:chatgptSignIn'),
        chatgptSignOut: () => gsIpc.invoke('geosmart:chatgptSignOut'),
        chatgptCancel: () => gsIpc.invoke('geosmart:chatgptCancel'),
        truncate: (runIds) => gsIpc.invoke('geosmart:truncate', runIds),
        openExternal: (url) => gsIpc.invoke('geosmart:openExternal', url),
        answer: (id, value) => gsIpc.invoke('geosmart:answer', id, value),
        capabilities: () => gsIpc.invoke('geosmart:capabilities'),
        settingsOpen: (open) => gsIpc.invoke('geosmart:settingsOpen', !!open),
        onEvent: (fn) => gsIpc.on('geosmart:event', (_e, ev) => fn(ev)),
        onMenu: (fn) => gsIpc.on('geosmart:menu', (_e, action) => fn(action)),
        testShot: (name) => gsIpc.invoke('geosmart:shot', name),
        testQuit: () => gsIpc.invoke('geosmart:quit'),
    });
}

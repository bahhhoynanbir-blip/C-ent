'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const call = (ch) => async (...a) => {
  const r = await ipcRenderer.invoke(ch, ...a);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};
const on = (ch) => (cb) => { const f = (_e, p) => cb(p); ipcRenderer.on(ch, f); return () => ipcRenderer.removeListener(ch, f); };

contextBridge.exposeInMainWorld('dz', {
  state: call('app:state'), setSettings: call('settings:set'),
  win: { min: call('win:min'), max: call('win:max'), close: call('win:close') },
  openUrl: call('open:url'), openFolder: call('open:folder'),
  pickImage: call('pick:image'), pickJava: call('pick:java'), pickModJar: call('pick:modjar'),
  auth: { offline: call('auth:offline'), start: call('auth:start'), wait: call('auth:wait'), cancel: call('auth:cancel'), logout: call('auth:logout') },
  skin: call('skin:get'),
  servers: { list: call('servers:list'), save: call('servers:save'), remove: call('servers:remove'), reveal: call('servers:reveal') },
  worlds: call('worlds:list'),
  keys: { get: call('keys:get'), set: call('keys:set'), reset: call('keys:reset'), code: call('keys:code') },
  lib: { search: call('lib:search'), install: call('lib:install'), list: call('lib:list'), toggle: call('lib:toggle'), remove: call('lib:remove'), catalog: call('lib:catalog') },
  play: call('play:start'), stop: call('play:stop'),
  onProgress: on('play:progress'), onLog: on('play:log'), onExit: on('play:exit'), onStarted: on('play:started'), onWarn: on('play:warn'),
});

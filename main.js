'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { P, ensure } = require('./src/paths');
const store = require('./src/store');
const auth = require('./src/auth');
const mojang = require('./src/mojang');
const javaMod = require('./src/java');
const mods = require('./src/mods');
const library = require('./src/library');
const servers = require('./src/servers');
const launch = require('./src/launch');
const options = require('./src/options');
const { download } = require('./src/util');

let win = null;
let game = null;          // çalışan oyun süreci
let busy = false;         // kurulum/başlatma sürüyor
let loginToken = 0;       // iptal için
let userStopped = false;

const send = (ch, payload) => { if (win && !win.isDestroyed()) win.webContents.send(ch, payload); };
const bundledDir = () => (app.isPackaged ? path.join(process.resourcesPath, 'bundled-mods') : path.join(__dirname, 'bundled-mods'));

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 760, minWidth: 1000, minHeight: 620,
    frame: false, backgroundColor: '#0b0816', show: false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
}

function handle(name, fn) {
  ipcMain.handle(name, async (_e, ...args) => {
    try { return { ok: true, data: await fn(...args) }; }
    catch (e) { return { ok: false, error: e && e.message ? e.message : String(e) }; }
  });
}

// ------------------------------------------------------------ genel
handle('app:state', () => ({
  version: app.getVersion(),
  account: auth.publicAccount(auth.loadAccount()),
  settings: store.getSettings(),
  running: !!game, busy,
  bundled: fs.existsSync(bundledDir()) ? fs.readdirSync(bundledDir()).filter(f => /\.jar$/i.test(f)) : [],
}));
handle('settings:set', patch => store.setSettings(patch || {}));
handle('win:min', () => win.minimize());
handle('win:max', () => (win.isMaximized() ? win.unmaximize() : win.maximize()));
handle('win:close', () => win.close());
handle('open:url', url => { if (/^https:\/\//.test(url)) shell.openExternal(url); });
handle('open:folder', which => shell.openPath(which === 'mods' ? P.mods : which === 'logs' ? P.logs : P.game));

handle('pick:image', async () => {
  const r = await dialog.showOpenDialog(win, { filters: [{ name: 'Resim', extensions: ['png', 'jpg', 'jpeg', 'webp'] }], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const dest = path.join(P.root, 'background' + path.extname(r.filePaths[0]).toLowerCase());
  ensure();
  fs.copyFileSync(r.filePaths[0], dest);
  store.setSettings({ background: dest });
  return dest;
});
handle('pick:java', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  store.setSettings({ javaPath: r.filePaths[0] });
  return r.filePaths[0];
});
handle('pick:modjar', async () => {
  const r = await dialog.showOpenDialog(win, { filters: [{ name: 'Mod', extensions: ['jar'] }], properties: ['openFile', 'multiSelections'] });
  if (r.canceled) return 0;
  ensure();
  for (const f of r.filePaths) mods.addLocal(f);
  return r.filePaths.length;
});

// ------------------------------------------------------------ hesap
let pending = null;
handle('auth:start', async () => {
  const s = store.getSettings();
  const dev = await auth.startDeviceLogin(s.clientId);
  pending = { dev, id: ++loginToken, clientId: s.clientId };
  shell.openExternal(dev.verification_uri).catch(() => {});
  return { code: dev.user_code, url: dev.verification_uri, seconds: dev.expires_in };
});
handle('auth:wait', async () => {
  if (!pending) throw new Error('Önce giriş başlat');
  const mine = pending;
  const tokens = await auth.pollDeviceLogin(mine.clientId, mine.dev, () => loginToken !== mine.id);
  const acc = await auth.finishLogin(tokens);
  pending = null;
  return acc;
});
handle('auth:offline', name => auth.offlineLogin(name));
handle('auth:cancel', () => { loginToken++; pending = null; });
handle('auth:logout', () => auth.logout());
handle('skin:get', async () => {
  const a = auth.loadAccount();
  if (!a || !a.skinUrl) return null;
  const file = path.join(P.root, 'skin.png');
  try { await download(a.skinUrl, file); } catch { /* önbellek */ }
  if (!fs.existsSync(file)) return null;
  return { dataUrl: 'data:image/png;base64,' + fs.readFileSync(file).toString('base64'), model: a.skinModel };
});

// ------------------------------------------------------------ sunucular, dünyalar, tuşlar
handle('servers:list', () => servers.list());
handle('servers:save', s => servers.save(s));
handle('servers:remove', id => servers.remove(id));
handle('servers:reveal', id => servers.reveal(id));
handle('worlds:list', () => servers.worlds());
handle('keys:get', () => options.getKeys());
handle('keys:set', c => options.setKeys(c));
handle('keys:reset', () => options.resetKeys());
handle('keys:code', ({ code, button }) => (code ? options.codeToKey(code) : options.mouseToKey(button)));

// ------------------------------------------------------------ kütüphane
handle('lib:search', args => library.search({ ...args, gameVersion: store.getSettings().gameVersion, curseforgeKey: store.getSettings().curseforgeKey }));
handle('lib:install', async args => {
  const s = store.getSettings();
  return library.install({ ...args, gameVersion: s.gameVersion, curseforgeKey: s.curseforgeKey });
});
handle('lib:list', () => library.list());
handle('lib:toggle', ({ file, enabled }) => mods.setEnabled(file, enabled));
handle('lib:remove', file => library.remove(file));
handle('lib:catalog', () => mods.CATALOG);

// ------------------------------------------------------------ oyna
handle('play:stop', () => { if (game) { userStopped = true; game.kill(); } });

handle('play:start', async (quick = {}) => {
  if (busy || game) throw new Error('Oyun zaten çalışıyor veya hazırlanıyor');
  busy = true;
  userStopped = false;
  try {
    ensure();
    const s = store.getSettings();
    const prog = (stage, done, total, text) => send('play:progress', { stage, done, total, text });

    prog('auth', 0, 1, 'Hesap doğrulanıyor');
    const account = await auth.getLaunchAccount(s.clientId);
    prog('version', 0, 1, 'Sürüm bilgisi alınıyor');
    const ver = await mojang.resolveVersion(s.gameVersion);
    const install = await mojang.installGame(ver, prog);
    const javaMajor = (ver.javaVersion && ver.javaVersion.majorVersion) || 21;
    const java = await javaMod.ensureJava(s, javaMajor, prog);
    const warnings = await mods.syncMods(s, bundledDir(), prog);
    if (warnings.length) send('play:warn', warnings);

    if (quick.server) servers.touch(quick.server);
    const args = launch.buildArgs({ ver, account, settings: s, install, quick });
    send('play:progress', { stage: 'run', done: 1, total: 1, text: 'Oyun başlatılıyor' });
    game = launch.start(java, args, { DENEZO_LAUNCHER: servers.gameEnv(s) },
      line => send('play:log', line),
      code => {
        game = null;
        send('play:exit', { code, stopped: userStopped });
        if (win && !win.isDestroyed() && !win.isVisible()) win.show();
      });
    send('play:started', {});
    if (s.closeOnLaunch) win.minimize();
    return true;
  } finally {
    busy = false;
  }
});

app.whenReady().then(() => { ensure(); createWindow(); });
app.on('window-all-closed', () => { if (game) game.kill(); app.quit(); });

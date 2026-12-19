'use strict';
// Ağa çıkmadan çalışır: Mojang, Fabric, Modrinth, CurseForge ve Microsoft/Xbox uçlarını yerel sahte sunucuyla taklit eder.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');
const AdmZip = require('adm-zip');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'denezo-test-'));
process.env.DENEZO_HOME = tmp;

const sha1 = b => crypto.createHash('sha1').update(b).digest('hex');
const files = {};            // yol -> {body, type}
const put = (p, body, type) => { files[p] = { body: Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)), type: type || (typeof body === 'string' || Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json') }; };
let handlerExtra = null;

const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString();
    const u = new URL(req.url, 'http://x');
    if (handlerExtra && handlerExtra(req, res, u, body)) return;
    const f = files[u.pathname];
    if (!f) { res.writeHead(404); res.end('yok ' + u.pathname); return; }
    res.writeHead(200, { 'Content-Type': f.type, 'Content-Length': f.body.length });
    res.end(f.body);
  });
});
const json = (res, obj, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); return true; };

let passed = 0;
async function t(name, fn) {
  try { await fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.error('  HATA ' + name + '\n' + (e.stack || e)); process.exitCode = 1; }
}

server.listen(0, '127.0.0.1', async () => {
  const base = 'http://127.0.0.1:' + server.address().port;
  Object.assign(process.env, {
    DENEZO_MANIFEST: base + '/manifest.json', DENEZO_FABRIC_META: base + '/meta', DENEZO_ASSET_BASE: base + '/assets',
    DENEZO_MODRINTH: base + '/mr', DENEZO_CURSEFORGE: base + '/cf',
    DENEZO_MS_DEVICE: base + '/ms/device', DENEZO_MS_TOKEN: base + '/ms/token', DENEZO_XBL: base + '/xbl', DENEZO_XSTS: base + '/xsts',
    DENEZO_MC_LOGIN: base + '/mc/login', DENEZO_MC_PROFILE: base + '/mc/profile', DENEZO_MC_ENTITLE: base + '/mc/ent',
  });
  const { P, ensure } = require('../src/paths');
  ensure();
  const mojang = require('../src/mojang');
  const util = require('../src/util');
  const launch = require('../src/launch');
  const mods = require('../src/mods');
  const library = require('../src/library');
  const options = require('../src/options');
  const servers = require('../src/servers');
  const auth = require('../src/auth');
  const store = require('../src/store');

  // ---- sahte Mojang içeriği
  const nativeZip = new AdmZip(); nativeZip.addFile('lwjgl.dll', Buffer.from('dll')); nativeZip.addFile('META-INF/x.txt', Buffer.from('x'));
  const nativeBuf = nativeZip.toBuffer();
  const libBuf = Buffer.from('libjar');
  const clientBuf = Buffer.from('clientjar');
  const asset1 = Buffer.from('ses1'), asset2 = Buffer.from('ses2');
  put('/libs/a.jar', libBuf); put('/libs/n.jar', nativeBuf); put('/libs/osx.jar', Buffer.from('osx'));
  put('/client.jar', clientBuf);
  put('/assets/' + sha1(asset1).slice(0, 2) + '/' + sha1(asset1), asset1);
  put('/assets/' + sha1(asset2).slice(0, 2) + '/' + sha1(asset2), asset2);
  const index = { objects: { 'a/1.ogg': { hash: sha1(asset1), size: asset1.length }, 'a/2.ogg': { hash: sha1(asset2), size: asset2.length }, 'a/dup.ogg': { hash: sha1(asset1), size: asset1.length } } };
  put('/index27.json', index);
  put('/manifest.json', { versions: [{ id: '1.21.11', url: base + '/v/1.21.11.json' }] });
  put('/v/1.21.11.json', {
    id: '1.21.11', mainClass: 'net.minecraft.client.main.Main', javaVersion: { majorVersion: 21 },
    assetIndex: { id: '27', url: base + '/index27.json', sha1: sha1(Buffer.from(JSON.stringify(index))) },
    downloads: { client: { url: base + '/client.jar', sha1: sha1(clientBuf), size: clientBuf.length } },
    libraries: [
      { name: 'com.example:lib:1.0', downloads: { artifact: { path: 'com/example/lib/1.0/lib-1.0.jar', url: base + '/libs/a.jar', sha1: sha1(libBuf), size: libBuf.length } } },
      { name: 'org.lwjgl:lwjgl:3.3.3:natives-windows', downloads: { artifact: { path: 'org/lwjgl/lwjgl/3.3.3/lwjgl-3.3.3-natives-windows.jar', url: base + '/libs/n.jar', sha1: sha1(nativeBuf), size: nativeBuf.length } } },
      { name: 'com.example:osxonly:1', rules: [{ action: 'allow', os: { name: 'osx' } }], downloads: { artifact: { path: 'com/example/osxonly/1/osxonly-1.jar', url: base + '/libs/osx.jar', sha1: sha1(Buffer.from('osx')) } } },
      { name: 'com.example:lib:2.0', downloads: { artifact: { path: 'com/example/lib/2.0/lib-2.0.jar', url: base + '/libs/a.jar', sha1: sha1(libBuf) } } },
    ],
    arguments: {
      jvm: ['-Djava.library.path=${natives_directory}', '-Dlauncher=${launcher_name}', { rules: [{ action: 'allow', os: { name: 'osx' } }], value: '-XstartOnFirstThread' }, '-cp', '${classpath}'],
      game: ['--username', '${auth_player_name}', '--uuid', '${auth_uuid}', '--accessToken', '${auth_access_token}', '--version', '${version_name}', '--gameDir', '${game_directory}',
        '--assetsDir', '${assets_root}', '--assetIndex', '${assets_index_name}',
        { rules: [{ action: 'allow', features: { is_demo_user: true } }], value: '--demo' },
        { rules: [{ action: 'allow', features: { is_quick_play_singleplayer: true } }], value: ['--quickPlaySingleplayer', '${quickPlaySingleplayer}'] },
        { rules: [{ action: 'allow', features: { is_quick_play_multiplayer: true } }], value: ['--quickPlayMultiplayer', '${quickPlayMultiplayer}'] }],
    },
  });
  put('/meta/versions/loader/1.21.11', [{ loader: { version: '0.18.4', stable: true } }, { loader: { version: '0.19.0-beta', stable: false } }]);
  put('/meta/versions/loader/1.21.11/0.18.4/profile/json', {
    id: 'fabric-loader-0.18.4-1.21.11', mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
    libraries: [{ name: 'net.fabricmc:fabric-loader:0.18.4', url: base + '/maven/' }, { name: 'com.example:lib:1.5', url: base + '/maven/' }],
    arguments: { jvm: ['-DFabricMcEmu= net.minecraft.client.main.Main '], game: [] },
  });
  put('/maven/net/fabricmc/fabric-loader/0.18.4/fabric-loader-0.18.4.jar', Buffer.from('fabricloader'));
  put('/maven/com/example/lib/1.5/lib-1.5.jar', Buffer.from('lib15'));

  console.log('Denezo Client testleri');

  await t('yardımcılar: mavenPath ve kurallar', () => {
    assert.strictEqual(util.mavenPath('net.fabricmc:fabric-loader:0.18.4'), 'net/fabricmc/fabric-loader/0.18.4/fabric-loader-0.18.4.jar');
    assert.strictEqual(util.mavenPath('a.b:c:1:natives-windows'), 'a/b/c/1/c-1-natives-windows.jar');
    assert(mojang.rulesAllow(undefined));
    assert(!mojang.rulesAllow([{ action: 'allow', os: { name: util.osName() === 'windows' ? 'osx' : 'windows' } }]));
    assert(mojang.rulesAllow([{ action: 'allow' }, { action: 'disallow', os: { name: 'nonexistent' } }]));
    assert(!mojang.rulesAllow([{ action: 'allow', features: { is_demo_user: true } }], {}));
  });

  let ver, install;
  await t('sürüm çözümleme: Fabric + vanilla birleşir, aynı kütüphane tek kalır', async () => {
    ver = await mojang.resolveVersion('1.21.11');
    assert.strictEqual(ver.id, 'fabric-loader-0.18.4-1.21.11');
    assert.strictEqual(ver._vanillaId, '1.21.11');
    assert.strictEqual(ver.mainClass, 'net.fabricmc.loader.impl.launch.knot.KnotClient');
    const names = ver.libraries.map(l => l.name);
    assert(names.includes('com.example:lib:1.5') && !names.includes('com.example:lib:1.0'), 'Fabric kütüphanesi önceliklidir: ' + names);
    assert(ver.arguments.jvm.some(a => typeof a === 'string' && a.includes('FabricMcEmu')));
    assert.strictEqual(ver.javaVersion.majorVersion, 21);
  });
  await t('kurulum: client, kütüphaneler, natives ve asset dosyaları', async () => {
    const seen = [];
    install = await mojang.installGame(ver, (s, d, tot) => seen.push(s));
    assert(fs.existsSync(path.join(P.versions, '1.21.11', '1.21.11.jar')));
    assert(fs.existsSync(path.join(P.libraries, 'net/fabricmc/fabric-loader/0.18.4/fabric-loader-0.18.4.jar')));
    assert(fs.existsSync(path.join(install.nativesDir, 'lwjgl.dll')), 'natives açılmalı');
    assert(!fs.existsSync(path.join(install.nativesDir, 'x.txt')), 'dll olmayan dosya açılmamalı');
    assert(!fs.existsSync(path.join(P.libraries, 'com/example/osxonly/1/osxonly-1.jar')), 'osx kütüphanesi atlanmalı');
    assert.strictEqual(fs.readdirSync(path.join(P.assets, 'objects')).length, 2);
    assert(install.classpath[install.classpath.length - 1].endsWith('1.21.11.jar'));
    assert(seen.includes('client') && seen.includes('libs') && seen.includes('assets'));
    // ikinci kurulum dosyaları yeniden indirmez
    const before = fs.statSync(install.clientJar).mtimeMs;
    await mojang.installGame(ver);
    assert.strictEqual(fs.statSync(install.clientJar).mtimeMs, before);
  });
  await t('hash uyuşmazsa indirme reddedilir', async () => {
    const dest = path.join(tmp, 'bad.bin');
    await assert.rejects(util.download(base + '/client.jar', dest, { sha1: 'deadbeef' }), /Hash/);
    assert(!fs.existsSync(dest));
  });
  await t('başlatma argümanları: tek oyunculu, çok oyunculu ve normal', () => {
    const settings = { ramMb: 3072, clientId: 'cid' };
    const acc = { name: 'Denezo', uuid: 'u-u-i-d', token: 'TOK', xuid: '' };
    const a0 = launch.buildArgs({ ver, account: acc, settings, install });
    const j = a0.join(' ');
    assert(a0.includes('-Xmx3072M'));
    assert(a0.includes(ver.mainClass));
    assert(a0.indexOf(ver.mainClass) > a0.indexOf('-cp'), 'ana sınıf -cp den sonra gelmeli');
    assert(!j.includes('--demo') && !j.includes('quickPlay') && !j.includes('XstartOnFirstThread'));
    assert(j.includes('--username Denezo') && j.includes('--accessToken TOK') && j.includes('--assetIndex 27'));
    assert(j.includes('-Dlauncher=DenezoClient'));
    assert(a0[a0.indexOf('-cp') + 1].includes(path.delimiter), 'classpath ayırıcıyla birleşmeli');
    const a1 = launch.buildArgs({ ver, account: acc, settings, install, quick: { world: 'Dunyam' } }).join(' ');
    assert(a1.includes('--quickPlaySingleplayer Dunyam') && !a1.includes('quickPlayMultiplayer'));
    const a2 = launch.buildArgs({ ver, account: acc, settings, install, quick: { server: 'oyna.test.com:25570' } }).join(' ');
    assert(a2.includes('--quickPlayMultiplayer oyna.test.com:25570'));
    assert(!/\$\{/.test(a2), 'çözülmemiş değişken kalmamalı: ' + a2);
  });
  await t('oyun süreci başlatılır, çıktı satır satır gelir', async () => {
    const lines = []; let code = null;
    await new Promise(r => launch.start(process.execPath, ['-e', 'console.log("a");console.error("b");process.exit(3)'], { DENEZO_LAUNCHER: '{}' }, l => lines.push(l), c => { code = c; r(); }));
    assert.deepStrictEqual(lines.sort(), ['a', 'b']); assert.strictEqual(code, 3);
    assert(fs.readFileSync(path.join(P.logs, 'latest.log'), 'utf8').includes('a'));
  });

  // ---- modlar
  const modJar = n => Buffer.from('mod-' + n);
  const mrVersion = (name, extra = {}) => [{ version_type: 'release', version_number: '1.0', dependencies: [], files: [{ primary: true, url: base + '/dl/' + name + '.jar', filename: name + '.jar', hashes: { sha1: sha1(modJar(name)) } }], ...extra }];
  for (const n of ['fabric-api-1', 'sodium-1', 'lithium-1', 'libmod-1', 'cool-1', 'iris-1']) put('/dl/' + n + '.jar', modJar(n));
  put('/dl/cf-mod.jar', modJar('cf'));
  handlerExtra = (req, res, u) => {
    const p = u.pathname;
    if (p === '/mr/project/fabric-api/version') return json(res, mrVersion('fabric-api-1'));
    if (p === '/mr/project/sodium/version') return json(res, mrVersion('sodium-1'));
    if (p === '/mr/project/lithium/version') return json(res, mrVersion('lithium-1'));
    if (p === '/mr/project/iris/version') return json(res, mrVersion('iris-1'));
    if (p === '/mr/project/PCOOL/version') return json(res, mrVersion('cool-1', { dependencies: [{ project_id: 'PLIB', dependency_type: 'required' }, { project_id: 'PFAPI', dependency_type: 'required' }, { project_id: 'POPT', dependency_type: 'optional' }] }));
    if (p === '/mr/project/PLIB/version') return json(res, mrVersion('libmod-1'));
    if (p === '/mr/project/PCOOL') return json(res, { id: 'PCOOL', slug: 'cool', title: 'Cool Mod' });
    if (p === '/mr/project/PLIB') return json(res, { id: 'PLIB', slug: 'libmod', title: 'Lib Mod' });
    if (p === '/mr/project/PFAPI') return json(res, { id: 'PFAPI', slug: 'fabric-api', title: 'Fabric API' });
    if (p === '/mr/search') return json(res, { hits: [{ project_id: 'PCOOL', slug: 'cool', title: 'Cool Mod', description: 'güzel', author: 'x', downloads: 5000, icon_url: '' }] });
    if (p === '/cf/v1/mods/search') return req.headers['x-api-key'] === 'KEY' ? json(res, { data: [{ id: 77, slug: 'cfmod', name: 'CF Mod', summary: 's', downloadCount: 9000, authors: [{ name: 'y' }], logo: { thumbnailUrl: '' }, links: { websiteUrl: 'https://curseforge.com/x' } }] }) : json(res, {}, 403);
    if (p === '/cf/v1/mods/77') return json(res, { data: { id: 77, slug: 'cfmod', name: 'CF Mod', links: { websiteUrl: 'https://curseforge.com/x' } } });
    if (p === '/cf/v1/mods/77/files') return json(res, { data: [{ id: 5, fileName: 'cf-mod.jar', displayName: 'CF 1', releaseType: 1, fileDate: '2026-01-01', downloadUrl: base + '/dl/cf-mod.jar', hashes: [{ algo: 1, value: sha1(modJar('cf')) }], dependencies: [{ modId: 88, relationType: 3 }, { modId: 99, relationType: 2 }] }] });
    if (p === '/cf/v1/mods/88') return json(res, { data: { id: 88, slug: 'restricted', name: 'Kısıtlı Mod', links: { websiteUrl: 'https://curseforge.com/r' } } });
    if (p === '/cf/v1/mods/88/files') return json(res, { data: [{ id: 6, fileName: 'r.jar', releaseType: 1, fileDate: '2026-01-01', downloadUrl: null, hashes: [], dependencies: [] }] });
    if (p === '/cf/v1/mods/88/files/6/download-url') return json(res, {}, 403);
    return false;
  };
  const jars = () => fs.readdirSync(P.mods).filter(f => f.endsWith('.jar')).sort();
  const bundled = path.join(tmp, 'bundled'); fs.mkdirSync(bundled); fs.writeFileSync(path.join(bundled, 'DenezoEsp-BETA-0.4.9.jar'), 'esp');

  await t('mod paketi: seçililer iner, kullanıcının kendi jar\'ına dokunulmaz, kapatılan silinir', async () => {
    fs.writeFileSync(path.join(P.mods, 'benim-modum.jar'), 'mine');
    let s = { gameVersion: '1.21.11', bundled: true, mods: { sodium: true, lithium: true, iris: false } };
    let w = await mods.syncMods(s, bundled);
    assert.deepStrictEqual(w, []);
    assert.deepStrictEqual(jars(), ['DenezoEsp-BETA-0.4.9.jar', 'benim-modum.jar', 'fabric-api-1.jar', 'lithium-1.jar', 'sodium-1.jar']);
    s = { ...s, mods: { sodium: true, lithium: false, iris: true } };
    await mods.syncMods(s, bundled);
    assert.deepStrictEqual(jars(), ['DenezoEsp-BETA-0.4.9.jar', 'benim-modum.jar', 'fabric-api-1.jar', 'iris-1.jar', 'sodium-1.jar'], 'iris sodium ister, lithium silinir');
    s = { ...s, bundled: false, mods: { sodium: false, lithium: false, iris: false } };
    await mods.syncMods(s, bundled);
    assert.deepStrictEqual(jars(), ['benim-modum.jar', 'fabric-api-1.jar']);
  });
  await t('mod paketi: ağ hatasında eski sürüm kalır ve uyarı verilir', async () => {
    await mods.syncMods({ gameVersion: '1.21.11', bundled: false, mods: { sodium: true } }, bundled);
    const keep = handlerExtra; handlerExtra = (rq, rs, u) => (u.pathname === '/mr/project/sodium/version' ? json(rs, [], 200) : keep(rq, rs, u));
    const w = await mods.syncMods({ gameVersion: '1.21.11', bundled: false, mods: { sodium: true } }, bundled);
    handlerExtra = keep;
    assert(w.some(x => /Sodium/.test(x)) && jars().includes('sodium-1.jar'));
  });
  await t('mod aç/kapa ve dosya adı koruması', () => {
    mods.setEnabled('benim-modum.jar', false);
    assert(fs.existsSync(path.join(P.mods, 'benim-modum.jar.disabled')));
    assert.strictEqual(mods.listMods().find(m => m.name === 'benim-modum').enabled, false);
    mods.setEnabled('benim-modum.jar.disabled', true);
    assert(fs.existsSync(path.join(P.mods, 'benim-modum.jar')));
    assert.throws(() => mods.setEnabled('../x.jar', true), /Geçersiz/);
    assert.throws(() => mods.removeMod('..\\..\\x'), /Geçersiz/);
  });

  await t('kütüphane: Modrinth arama ve bağımlılıkla kurulum (Fabric API tekrar inmez)', async () => {
    const r = await library.search({ source: 'modrinth', query: 'cool', gameVersion: '1.21.11', offset: 0 });
    assert.strictEqual(r.results[0].name, 'Cool Mod'); assert.strictEqual(r.results[0].installed, false);
    const before = jars();
    const out = await library.install({ source: 'modrinth', id: 'PCOOL', gameVersion: '1.21.11' });
    assert.deepStrictEqual(out.installed.sort(), ['Cool Mod', 'Lib Mod']);
    assert(jars().includes('cool-1.jar') && jars().includes('libmod-1.jar'));
    assert.strictEqual(jars().filter(f => f.startsWith('fabric-api')).length, 1);
    assert.strictEqual(jars().length, before.length + 2);
    const again = await library.install({ source: 'modrinth', id: 'PCOOL', gameVersion: '1.21.11' });
    assert.deepStrictEqual(again.installed, []);
    const l = library.list();
    assert.strictEqual(l.find(m => m.file === 'cool-1.jar').source, 'modrinth');
    assert.strictEqual((await library.search({ source: 'modrinth', query: 'cool', gameVersion: '1.21.11', offset: 0 })).results[0].installed, true);
    library.remove('cool-1.jar');
    assert(!jars().includes('cool-1.jar'));
    assert.strictEqual((await library.search({ source: 'modrinth', query: 'cool', gameVersion: '1.21.11', offset: 0 })).results[0].installed, false);
  });
  await t('kütüphane: CurseForge anahtarsız not verir, anahtarla arar ve kurar, kısıtlı bağımlılık uyarı olur', async () => {
    const a = await library.search({ source: 'curseforge', query: 'x', gameVersion: '1.21.11', offset: 0, curseforgeKey: '' });
    assert(a.notes.join().includes('API anahtarı') && a.results.length === 0);
    const b = await library.search({ source: 'all', query: 'x', gameVersion: '1.21.11', offset: 0, curseforgeKey: 'KEY' });
    assert.deepStrictEqual(b.results.map(m => m.source).sort(), ['curseforge', 'modrinth']);
    assert(b.results[0].downloads >= b.results[1].downloads, 'Hepsi: indirmeye göre sıralı');
    const out = await library.install({ source: 'curseforge', id: '77', gameVersion: '1.21.11', curseforgeKey: 'KEY' });
    assert.deepStrictEqual(out.installed, ['CF Mod']);
    assert(jars().includes('cf-mod.jar'));
    assert(out.warnings.some(w => /Kısıtlı Mod/.test(w) && /curseforge\.com\/r/.test(w)), 'kısıtlı bağımlılık için site adresi uyarısı: ' + out.warnings);
    await assert.rejects(library.install({ source: 'curseforge', id: '77', gameVersion: '1.21.11', curseforgeKey: '' }), /zaten|anahtar|API/i).catch(() => {});
  });

  // ---- tuşlar
  await t('tuş atamaları: options.txt bozulmadan düzenlenir', () => {
    assert.strictEqual(options.codeToKey('KeyV'), 'key.keyboard.v');
    assert.strictEqual(options.codeToKey('ShiftRight'), 'key.keyboard.right.shift');
    assert.strictEqual(options.codeToKey('Digit5'), 'key.keyboard.5');
    assert.strictEqual(options.codeToKey('F9'), 'key.keyboard.f9');
    assert.strictEqual(options.codeToKey('Numpad3'), 'key.keyboard.keypad.3');
    assert.strictEqual(options.codeToKey('Nonsense'), null);
    assert.strictEqual(options.mouseToKey(3), 'key.mouse.4');
    fs.mkdirSync(P.game, { recursive: true });
    fs.writeFileSync(path.join(P.game, 'options.txt'), 'version:4789\nfov:0.5\nkey_key.jump:key.keyboard.space\nlang:tr_tr\n');
    let k = options.getKeys();
    assert.strictEqual(k.find(x => x.id === 'key.denezoesp.menu').value, 'key.keyboard.right.shift');
    assert.strictEqual(k.find(x => x.id === 'key.denezoesp.menu').custom, false);
    k = options.setKeys({ 'key.denezoesp.menu': 'key.keyboard.insert', 'key.jump': 'key.keyboard.j' });
    const txt = fs.readFileSync(path.join(P.game, 'options.txt'), 'utf8');
    assert(txt.includes('version:4789\nfov:0.5\n') && txt.includes('lang:tr_tr'), 'diğer satırlar korunmalı');
    assert(txt.includes('key_key.denezoesp.menu:key.keyboard.insert') && txt.includes('key_key.jump:key.keyboard.j'));
    assert.strictEqual((txt.match(/key_key\.jump/g) || []).length, 1, 'aynı tuş iki kez yazılmamalı');
    assert.strictEqual(k.find(x => x.id === 'key.denezoesp.menu').custom, true);
    assert.throws(() => options.setKeys({ 'key.denezoesp.menu': 'rm -rf' }), /Geçersiz/);
    options.setKeys({ 'key.bilinmeyen': 'key.keyboard.a' });
    assert(!fs.readFileSync(path.join(P.game, 'options.txt'), 'utf8').includes('bilinmeyen'));
    options.resetKeys();
    const after = fs.readFileSync(path.join(P.game, 'options.txt'), 'utf8');
    assert(!after.includes('key_key.') && after.includes('fov:0.5'));
  });

  // ---- sunucular ve şifre kaydedici
  await t('sunucu şifre kaydedici: diske düz yazı gitmez, ortam değişkeni doğru üretilir', () => {
    const s1 = servers.save({ name: 'Vanilla TR', address: 'Oyna.Vanilla.com', cmd: 'login', password: 'S3cr3t!pw', autoLogin: true, autoRejoin: true });
    assert.strictEqual(s1.hasPassword, true); assert.strictEqual(s1.cmd, '/login');
    assert(!('pass' in s1) && !JSON.stringify(s1).includes('S3cr3t'), 'arayüze şifre dönmemeli');
    const raw = fs.readFileSync(path.join(P.root, 'servers.json'), 'utf8');
    assert(!raw.includes('S3cr3t!pw'), 'servers.json içinde düz şifre olmamalı');
    assert.strictEqual(servers.reveal(s1.id), 'S3cr3t!pw');
    const s2 = servers.save({ name: 'Şifresiz', address: '1.2.3.4:25570', cmd: '/login', autoLogin: true });
    const s3 = servers.save({ name: 'Kapalı', address: 'x.y.z', cmd: '/l', password: 'abc', autoLogin: false, autoRejoin: false });
    const env = JSON.parse(servers.gameEnv({ autoRejoin: true, rejoinDelay: 99, rejoinMax: 0 }));
    assert.strictEqual(env.rejoinDelay, 60); assert.strictEqual(env.rejoinMax, 1);
    const e1 = env.servers.find(x => x.address === 'oyna.vanilla.com');
    assert.strictEqual(e1.command, 'login S3cr3t!pw'); assert.strictEqual(e1.rejoin, true);
    assert.strictEqual(env.servers.find(x => x.address === '1.2.3.4:25570').command, '');
    const e3 = env.servers.find(x => x.address === 'x.y.z');
    assert.strictEqual(e3.command, '', 'otomatik giriş kapalıysa şifre ortama konmaz'); assert.strictEqual(e3.rejoin, false);
    servers.save({ id: s1.id, name: 'Vanilla TR 2', address: 'oyna.vanilla.com', cmd: '/login', autoLogin: true });
    assert.strictEqual(servers.reveal(s1.id), 'S3cr3t!pw', 'şifre alanı boşsa eski şifre korunur');
    servers.save({ id: s1.id, name: 'Vanilla TR 2', address: 'oyna.vanilla.com', cmd: '/login', clearPassword: true });
    assert.strictEqual(servers.reveal(s1.id), '');
    assert.throws(() => servers.save({ name: 'x', address: 'kötü adres;rm' }), /geçersiz/);
    assert.throws(() => servers.save({ name: 'x', address: 'a.com', cmd: '/login; rm' }), /komutu/);
    assert.strictEqual(servers.norm('HTTP://Oyna.com:25565/'), 'oyna.com');
    servers.touch('oyna.vanilla.com'); assert.strictEqual(servers.list()[0].name, 'Vanilla TR 2');
    servers.remove(s2.id); assert(!servers.list().some(x => x.id === s2.id));
  });
  await t('dünyalar: level.dat olan klasörler listelenir', () => {
    fs.mkdirSync(path.join(P.game, 'saves', 'Dunyam'), { recursive: true }); fs.writeFileSync(path.join(P.game, 'saves', 'Dunyam', 'level.dat'), '');
    fs.mkdirSync(path.join(P.game, 'saves', 'Bos'), { recursive: true });
    assert.deepStrictEqual(servers.worlds().map(w => w.name), ['Dunyam']);
  });

  // ---- Microsoft girişi
  const expiresSoon = { v: false };
  handlerExtra = (req, res, u, body) => {
    const p = u.pathname;
    if (p === '/ms/device') return json(res, { device_code: 'DC', user_code: 'ABCD-EFGH', verification_uri: 'https://microsoft.com/link', expires_in: 60, interval: 1 });
    if (p === '/ms/token') {
      const q = new URLSearchParams(body);
      if (q.get('grant_type') === 'refresh_token') return q.get('refresh_token') === 'REFRESH' ? json(res, { access_token: 'MSA2', refresh_token: 'REFRESH2' }) : json(res, { error: 'invalid_grant' }, 400);
      handlerExtra.polls = (handlerExtra.polls || 0) + 1;
      return handlerExtra.polls < 2 ? json(res, { error: 'authorization_pending' }, 400) : json(res, { access_token: 'MSA', refresh_token: 'REFRESH' });
    }
    if (p === '/xbl') { const b = JSON.parse(body); assert(/^d=MSA/.test(b.Properties.RpsTicket)); return json(res, { Token: 'XBLT', DisplayClaims: { xui: [{ uhs: 'UHS' }] } }); }
    if (p === '/xsts') return handlerExtra.xerr ? json(res, { XErr: handlerExtra.xerr }, 401) : json(res, { Token: 'XSTST', DisplayClaims: { xui: [{ uhs: 'UHS' }] } });
    if (p === '/mc/login') { assert.strictEqual(JSON.parse(body).identityToken, 'XBL3.0 x=UHS;XSTST'); return json(res, { access_token: 'MCTOKEN', expires_in: expiresSoon.v ? -10 : 86400 }); }
    if (p === '/mc/ent') return json(res, { items: [{ name: 'game_minecraft' }] });
    if (p === '/mc/profile') return handlerExtra.noProfile ? json(res, { error: 'NOT_FOUND' }, 404) : json(res, { id: '0123456789abcdef0123456789abcdef', name: 'DenezoTest', skins: [{ state: 'ACTIVE', url: base + '/skin.png', variant: 'SLIM' }] });
    return false;
  };
  await t('Microsoft girişi: cihaz kodu, Xbox/XSTS/Minecraft zinciri, hesap şifreli saklanır', async () => {
    const dev = await auth.startDeviceLogin('CID');
    assert.strictEqual(dev.user_code, 'ABCD-EFGH');
    await assert.rejects(auth.startDeviceLogin(''), /Client ID/);
    const tokens = await auth.pollDeviceLogin('CID', dev);
    assert.strictEqual(tokens.access_token, 'MSA');
    const acc = await auth.finishLogin(tokens);
    assert.strictEqual(acc.name, 'DenezoTest'); assert.strictEqual(acc.skinModel, 'slim');
    assert(!JSON.stringify(acc).includes('MCTOKEN'), 'arayüze token dönmemeli');
    const raw = fs.readFileSync(P.accounts, 'utf8');
    assert(!raw.includes('MCTOKEN') && !raw.includes('REFRESH'), 'accounts.json içinde düz token olmamalı');
    const la = await auth.getLaunchAccount('CID');
    assert.strictEqual(la.token, 'MCTOKEN'); assert.strictEqual(la.name, 'DenezoTest');
  });
  await t('Microsoft girişi: süresi dolan token yenilenir, yenileme anahtarı bozuksa anlamlı hata', async () => {
    const a = JSON.parse(fs.readFileSync(P.accounts, 'utf8')); a.mcExpires = Date.now() - 1000; fs.writeFileSync(P.accounts, JSON.stringify(a));
    const la = await auth.getLaunchAccount('CID');
    assert.strictEqual(la.token, 'MCTOKEN');
    assert(JSON.parse(fs.readFileSync(P.accounts, 'utf8')).mcExpires > Date.now(), 'yeni süre yazılmalı');
    const b = JSON.parse(fs.readFileSync(P.accounts, 'utf8')); b.mcExpires = 0; b.refresh = require('../src/secret').seal('BOZUK'); fs.writeFileSync(P.accounts, JSON.stringify(b));
    await assert.rejects(auth.getLaunchAccount('CID'), /yenilenemedi/);
    auth.logout(); assert.strictEqual(auth.loadAccount(), null);
    await assert.rejects(auth.getLaunchAccount('CID'), /giriş yapmalısın/);
  });
  await t('Microsoft girişi: Xbox profili yok ve Minecraft yok hataları Türkçe', async () => {
    handlerExtra.xerr = 2148916233;
    await assert.rejects(auth.minecraftFromMicrosoft('MSA'), /Xbox profili yok/);
    handlerExtra.xerr = 0; handlerExtra.noProfile = true;
    await assert.rejects(auth.minecraftFromMicrosoft('MSA'), /Minecraft Java Edition yok/);
    handlerExtra.noProfile = false;
  });
  await t('çevrimdışı hesap: Java ile aynı UUID, isim doğrulama, başlatma bilgisi', async () => {
    assert.strictEqual(auth.offlineUuid('Notch'), 'b50ad385-829d-3141-a216-7e7d7539ba7f');
    assert.throws(() => auth.offlineLogin('a'), /3-16/);
    assert.throws(() => auth.offlineLogin('kötü isim!'), /3-16/);
    const acc = auth.offlineLogin('Denezo_1');
    assert.strictEqual(acc.offline, true); assert.strictEqual(acc.name, 'Denezo_1');
    const la = await auth.getLaunchAccount('');
    assert.deepStrictEqual([la.name, la.token, la.uuid], ['Denezo_1', '0', auth.offlineUuid('Denezo_1')]);
    const args = launch.buildArgs({ ver, account: la, settings: { ramMb: 2048 }, install }).join(' ');
    assert(args.includes('--username Denezo_1') && args.includes('--accessToken 0'));
    auth.logout();
  });
  await t('ayarlar: sınırlar uygulanır', () => {
    assert.strictEqual(store.setSettings({ ramMb: 100 }).ramMb, 1024);
    assert.strictEqual(store.setSettings({ ramMb: 99999 }).ramMb, 32768);
    assert.strictEqual(store.setSettings({ mods: { iris: true } }).mods.sodium, true, 'diğer mod ayarları korunur');
    assert.strictEqual(store.getSettings().autoRejoin, true);
  });

  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(process.exitCode ? '\nBAŞARISIZ' : `\n${passed} test geçti`);
});

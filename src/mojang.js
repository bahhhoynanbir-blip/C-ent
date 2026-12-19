'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');
const { P } = require('./paths');
const { getJson, download, pool, mavenPath, osName } = require('./util');
const { readJson, writeJson } = require('./store');

const MANIFEST = process.env.DENEZO_MANIFEST || 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const FABRIC_META = process.env.DENEZO_FABRIC_META || 'https://meta.fabricmc.net/v2';
const ASSET_BASE = process.env.DENEZO_ASSET_BASE || 'https://resources.download.minecraft.net';
const DEFAULT_MAVEN = 'https://repo1.maven.org/maven2/';

// ------------------------------------------------------------ kurallar

function ruleMatches(r, features) {
  if (r.os) {
    if (r.os.name && r.os.name !== osName()) return false;
    if (r.os.arch) {
      const a = process.arch; // x64, arm64, ia32
      if (r.os.arch === 'x86' ? a !== 'ia32' : r.os.arch !== a && !(r.os.arch === 'amd64' && a === 'x64')) return false;
    }
    if (r.os.version && !new RegExp(r.os.version).test(os.release())) return false;
  }
  if (r.features) {
    for (const [k, v] of Object.entries(r.features)) {
      if (!!(features && features[k]) !== !!v) return false;
    }
  }
  return true;
}

function rulesAllow(rules, features) {
  if (!rules || !rules.length) return true;
  let allowed = false;
  for (const r of rules) {
    if (ruleMatches(r, features)) allowed = r.action === 'allow';
  }
  return allowed;
}

// ------------------------------------------------------------ kütüphaneler

function libKey(name) {
  const p = name.split(':');
  return p[0] + ':' + p[1] + (p[3] ? ':' + p[3] : '');
}

/** Bir kütüphane için indirilecek dosyaları döndürür: [{url, rel, sha1, size, native}] */
function libraryFiles(lib, features) {
  if (!rulesAllow(lib.rules, features)) return [];
  const out = [];
  const d = lib.downloads;
  if (lib.natives && lib.natives[osName()]) {
    const cls = String(lib.natives[osName()]).replace('${arch}', process.arch === 'ia32' ? '32' : '64');
    const a = d && d.classifiers && d.classifiers[cls];
    if (a) out.push({ url: a.url, rel: a.path, sha1: a.sha1, size: a.size, native: true });
    return out;
  }
  if (d && d.artifact) {
    const a = d.artifact;
    const native = /:natives-/.test(lib.name);
    out.push({ url: a.url, rel: a.path, sha1: a.sha1, size: a.size, native });
  } else if (lib.name) {
    const rel = mavenPath(lib.name);
    const base = lib.url ? (lib.url.endsWith('/') ? lib.url : lib.url + '/') : DEFAULT_MAVEN;
    out.push({ url: base + rel, rel, sha1: lib.sha1, size: lib.size, native: false });
  }
  return out;
}

// ------------------------------------------------------------ sürüm çözümleme

function mergeFabric(vanilla, fabric) {
  const seen = new Set();
  const libs = [];
  for (const l of [...(fabric.libraries || []), ...(vanilla.libraries || [])]) {
    const k = libKey(l.name);
    if (seen.has(k)) continue;
    seen.add(k);
    libs.push(l);
  }
  const va = vanilla.arguments || {}, fa = fabric.arguments || {};
  return {
    ...vanilla,
    id: fabric.id,
    mainClass: fabric.mainClass || vanilla.mainClass,
    libraries: libs,
    arguments: { jvm: [...(va.jvm || []), ...(fa.jvm || [])], game: [...(va.game || []), ...(fa.game || [])] },
    _vanillaId: vanilla.id,
  };
}

async function cachedJson(file, url) {
  try {
    const j = await getJson(url);
    writeJson(file, j);
    return j;
  } catch (e) {
    const c = readJson(file, null);
    if (c) return c;
    throw e;
  }
}

/** Vanilla + Fabric birleştirilmiş sürüm tanımını döndürür (ağ yoksa önbellekten). */
async function resolveVersion(gameVersion) {
  const manifest = await cachedJson(path.join(P.versions, 'manifest.json'), MANIFEST);
  const entry = (manifest.versions || []).find(v => v.id === gameVersion);
  if (!entry) throw new Error(`Minecraft ${gameVersion} Mojang listesinde yok`);
  const vanilla = await cachedJson(path.join(P.versions, gameVersion, gameVersion + '.json'), entry.url);

  const loaders = await cachedJson(path.join(P.versions, gameVersion, 'fabric-loaders.json'),
    `${FABRIC_META}/versions/loader/${gameVersion}`);
  if (!Array.isArray(loaders) || !loaders.length) throw new Error(`Fabric ${gameVersion} için bulunamadı`);
  const pick = loaders.find(l => l.loader && l.loader.stable) || loaders[0];
  const lv = pick.loader.version;
  const fabric = await cachedJson(path.join(P.versions, gameVersion, `fabric-${lv}.json`),
    `${FABRIC_META}/versions/loader/${gameVersion}/${lv}/profile/json`);
  const merged = mergeFabric(vanilla, fabric);
  merged._loaderVersion = lv;
  return merged;
}

// ------------------------------------------------------------ kurulum

function extractNatives(jarFile, dir) {
  const zip = new AdmZip(jarFile);
  for (const e of zip.getEntries()) {
    if (e.isDirectory) continue;
    if (/\.(dll|so|dylib|jnilib)$/i.test(e.entryName)) {
      zip.extractEntryTo(e, dir, false, true);
    }
  }
}

/**
 * Oyunu, kütüphaneleri, doğal dosyaları ve asset'leri indirir.
 * progress(stage, done, total, text)
 */
async function installGame(ver, progress = () => {}) {
  const vid = ver._vanillaId || ver.id;
  const features = {};

  // client jar
  const clientJar = path.join(P.versions, vid, vid + '.jar');
  const c = ver.downloads && ver.downloads.client;
  if (!c) throw new Error('Sürüm tanımında client indirmesi yok');
  progress('client', 0, 1, 'Minecraft istemcisi');
  await download(c.url, clientJar, { sha1: c.sha1, size: c.size });
  progress('client', 1, 1, 'Minecraft istemcisi');

  // kütüphaneler
  const files = [];
  const seenRel = new Set();
  for (const lib of ver.libraries || []) {
    for (const f of libraryFiles(lib, features)) {
      if (seenRel.has(f.rel)) continue;
      seenRel.add(f.rel);
      files.push(f);
    }
  }
  let done = 0;
  progress('libs', 0, files.length, 'Kütüphaneler');
  await pool(files, 12, async f => {
    await download(f.url, path.join(P.libraries, f.rel), { sha1: f.sha1, size: f.size });
    progress('libs', ++done, files.length, 'Kütüphaneler');
  });

  // doğal dosyalar
  const nativesDir = path.join(P.natives, ver.id);
  fs.rmSync(nativesDir, { recursive: true, force: true });
  fs.mkdirSync(nativesDir, { recursive: true });
  for (const f of files) if (f.native) extractNatives(path.join(P.libraries, f.rel), nativesDir);

  // asset'ler
  const ai = ver.assetIndex;
  if (!ai) throw new Error('Sürüm tanımında assetIndex yok');
  const indexFile = path.join(P.assets, 'indexes', ai.id + '.json');
  await download(ai.url, indexFile, { sha1: ai.sha1 });
  const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
  const objs = Object.values(index.objects || {});
  const uniq = [...new Map(objs.map(o => [o.hash, o])).values()];
  let adone = 0;
  progress('assets', 0, uniq.length, 'Ses ve doku dosyaları');
  await pool(uniq, 24, async o => {
    const sub = o.hash.slice(0, 2);
    await download(`${ASSET_BASE}/${sub}/${o.hash}`, path.join(P.assets, 'objects', sub, o.hash), { sha1: o.hash, size: o.size });
    if (++adone % 20 === 0 || adone === uniq.length) progress('assets', adone, uniq.length, 'Ses ve doku dosyaları');
  });

  const classpath = [];
  for (const f of files) classpath.push(path.join(P.libraries, f.rel));
  classpath.push(clientJar);
  return { classpath, nativesDir, assetsIndex: ai.id, clientJar };
}

module.exports = { resolveVersion, installGame, rulesAllow, libraryFiles, mergeFabric, libKey };

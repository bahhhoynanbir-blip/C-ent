'use strict';
const fs = require('fs');
const path = require('path');
const { P } = require('./paths');
const { getJson, download } = require('./util');
const { readJson, writeJson } = require('./store');

const MODRINTH = process.env.DENEZO_MODRINTH || 'https://api.modrinth.com/v2';

const CATALOG = [
  { id: 'fabric-api', slug: 'fabric-api', name: 'Fabric API', desc: 'Gerekli. DenezoEsp ve diğer modlar buna dayanır.', required: true },
  { id: 'sodium', slug: 'sodium', name: 'Sodium', desc: 'Çizim motorunu hızlandırır, FPS artırır.' },
  { id: 'lithium', slug: 'lithium', name: 'Lithium', desc: 'Oyun mantığını (fizik, yapay zeka) optimize eder.' },
  { id: 'iris', slug: 'iris', name: 'Iris Shaders', desc: 'Shader desteği. Sodium ile birlikte kullanılır.', needs: 'sodium' },
  { id: 'modmenu', slug: 'modmenu', name: 'Mod Menu', desc: 'Oyun içinde mod listesi.' },
];

const MANAGED = () => path.join(P.mods, '.denezo-managed.json');

async function latestFile(slug, gameVersion) {
  const q = `loaders=${encodeURIComponent('["fabric"]')}&game_versions=${encodeURIComponent(JSON.stringify([gameVersion]))}`;
  const vs = await getJson(`${MODRINTH}/project/${slug}/version?${q}`);
  if (!Array.isArray(vs) || !vs.length) throw new Error(`${slug} için ${gameVersion} sürümü bulunamadı`);
  const v = vs.find(x => x.version_type === 'release') || vs[0];
  const f = v.files.find(x => x.primary) || v.files[0];
  return { url: f.url, filename: f.filename, sha1: f.hashes && f.hashes.sha1, version: v.version_number };
}

function wantedIds(settings) {
  const want = new Set(['fabric-api']);
  for (const m of CATALOG) {
    if (m.required) continue;
    if (settings.mods && settings.mods[m.id]) { want.add(m.id); if (m.needs) want.add(m.needs); }
  }
  return want;
}

/**
 * Seçili modları indirir, eski sürümlerini ve kapatılanları siler.
 * Kullanıcının kendi eklediği jar'lara dokunmaz.
 */
async function syncMods(settings, bundledDir, progress = () => {}) {
  fs.mkdirSync(P.mods, { recursive: true });
  const managed = readJson(MANAGED(), {});
  const want = wantedIds(settings);
  const warnings = [];
  const next = {};

  let i = 0;
  for (const m of CATALOG) {
    if (!want.has(m.id)) continue;
    progress('mods', i++, want.size, m.name);
    try {
      const f = await latestFile(m.slug, settings.gameVersion);
      await download(f.url, path.join(P.mods, f.filename), { sha1: f.sha1 });
      next[m.id] = f.filename;
    } catch (e) {
      if (managed[m.id] && fs.existsSync(path.join(P.mods, managed[m.id]))) {
        next[m.id] = managed[m.id];
        warnings.push(`${m.name} güncellenemedi, eski sürüm kullanılıyor (${e.message})`);
      } else {
        warnings.push(`${m.name} indirilemedi: ${e.message}`);
      }
    }
  }

  // DenezoEsp ve yanına konan jar'lar
  const bundled = {};
  if (settings.bundled && bundledDir && fs.existsSync(bundledDir)) {
    for (const f of fs.readdirSync(bundledDir)) {
      if (!f.toLowerCase().endsWith('.jar')) continue;
      fs.copyFileSync(path.join(bundledDir, f), path.join(P.mods, f));
      bundled[f] = true;
      next['bundled:' + f] = f;
    }
  }

  // artık istenmeyen yönetilen dosyaları sil
  const keep = new Set(Object.values(next));
  for (const [k, file] of Object.entries(managed)) {
    if (keep.has(file)) continue;
    fs.rmSync(path.join(P.mods, file), { force: true });
    fs.rmSync(path.join(P.mods, file + '.disabled'), { force: true });
  }
  writeJson(MANAGED(), next);
  progress('mods', want.size, want.size, 'Modlar hazır');
  return warnings;
}

function listMods() {
  fs.mkdirSync(P.mods, { recursive: true });
  const managed = Object.values(readJson(MANAGED(), {}));
  const out = [];
  for (const f of fs.readdirSync(P.mods)) {
    const enabled = f.toLowerCase().endsWith('.jar');
    if (!enabled && !f.toLowerCase().endsWith('.jar.disabled')) continue;
    const base = enabled ? f : f.slice(0, -'.disabled'.length);
    out.push({ file: f, name: base.replace(/\.jar$/i, ''), enabled, managed: managed.includes(base) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function safeName(f) {
  const b = path.basename(f);
  if (b !== f || b.includes('..')) throw new Error('Geçersiz dosya adı');
  return b;
}

function setEnabled(file, enabled) {
  const f = safeName(file);
  const from = path.join(P.mods, f);
  const to = enabled ? path.join(P.mods, f.replace(/\.disabled$/i, '')) : path.join(P.mods, f.replace(/(\.jar)?$/i, '.jar') + '.disabled');
  if (from !== to && fs.existsSync(from)) fs.renameSync(from, to);
}

function removeMod(file) {
  fs.rmSync(path.join(P.mods, safeName(file)), { force: true });
}

function addLocal(src) {
  if (!/\.jar$/i.test(src)) throw new Error('Sadece .jar dosyaları eklenir');
  fs.copyFileSync(src, path.join(P.mods, path.basename(src)));
}

module.exports = { CATALOG, syncMods, listMods, setEnabled, removeMod, addLocal, latestFile };

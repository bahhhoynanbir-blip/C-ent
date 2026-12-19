'use strict';
const fs = require('fs');
const path = require('path');
const { P } = require('./paths');
const { getJson, download } = require('./util');
const { readJson, writeJson } = require('./store');
const mods = require('./mods');

const MODRINTH = () => process.env.DENEZO_MODRINTH || 'https://api.modrinth.com/v2';
const CF = () => process.env.DENEZO_CURSEFORGE || 'https://api.curseforge.com';
const REC = () => path.join(P.mods, '.denezo-library.json');
const loadRec = () => readJson(REC(), {});
const saveRec = r => writeJson(REC(), r);

function cfHeaders(key) {
  if (!key) throw new Error('CurseForge için API anahtarı gerekli (Ayarlar > Kütüphane).');
  return { 'x-api-key': key, Accept: 'application/json' };
}

// ------------------------------------------------------------ arama

async function searchModrinth(q, gameVersion, offset) {
  const facets = JSON.stringify([['project_type:mod'], ['categories:fabric'], ['versions:' + gameVersion]]);
  const index = q ? 'relevance' : 'downloads';
  const url = `${MODRINTH()}/search?query=${encodeURIComponent(q || '')}&facets=${encodeURIComponent(facets)}&limit=20&offset=${offset | 0}&index=${index}`;
  const j = await getJson(url);
  return (j.hits || []).map(h => ({
    source: 'modrinth', id: h.project_id, slug: h.slug, name: h.title, summary: h.description,
    author: h.author, downloads: h.downloads, icon: h.icon_url || '', url: `https://modrinth.com/mod/${h.slug}`,
  }));
}

async function searchCurseForge(q, gameVersion, offset, key) {
  const url = `${CF()}/v1/mods/search?gameId=432&classId=6&modLoaderType=4&gameVersion=${encodeURIComponent(gameVersion)}`
    + `&searchFilter=${encodeURIComponent(q || '')}&sortField=${q ? 1 : 2}&sortOrder=desc&pageSize=20&index=${offset | 0}`;
  const j = await getJson(url, { headers: cfHeaders(key) });
  return (j.data || []).map(m => ({
    source: 'curseforge', id: String(m.id), slug: m.slug, name: m.name, summary: m.summary,
    author: m.authors && m.authors[0] ? m.authors[0].name : '', downloads: m.downloadCount,
    icon: m.logo ? m.logo.thumbnailUrl : '', url: (m.links && m.links.websiteUrl) || '',
    restricted: m.allowModDistribution === false,
  }));
}

async function search({ source, query, gameVersion, offset, curseforgeKey }) {
  const out = [];
  const notes = [];
  if (source !== 'curseforge') {
    try { out.push(...await searchModrinth(query, gameVersion, offset)); } catch (e) { notes.push('Modrinth: ' + e.message); }
  }
  if (source !== 'modrinth') {
    if (curseforgeKey) {
      try { out.push(...await searchCurseForge(query, gameVersion, offset, curseforgeKey)); } catch (e) { notes.push('CurseForge: ' + e.message); }
    } else if (source === 'curseforge') {
      notes.push('CurseForge için Ayarlar sayfasından API anahtarı gir.');
    }
  }
  const rec = loadRec();
  const have = new Set(Object.keys(rec));
  for (const m of out) m.installed = have.has(m.source + ':' + m.id);
  if (source === 'all') out.sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
  return { results: out, notes };
}

// ------------------------------------------------------------ kurulum

function isManagedSlug(slug) {
  const m = readJson(path.join(P.mods, '.denezo-managed.json'), {});
  return !!m[slug];
}

async function installModrinth(id, gameVersion, depth, state) {
  const key = 'modrinth:' + id;
  if (state.seen.has(key)) return;
  state.seen.add(key);
  const rec = loadRec();
  if (rec[key] && fs.existsSync(path.join(P.mods, rec[key].file))) return;

  const proj = await getJson(`${MODRINTH()}/project/${id}`);
  if (isManagedSlug(proj.slug)) return;
  const q = `loaders=${encodeURIComponent('["fabric"]')}&game_versions=${encodeURIComponent(JSON.stringify([gameVersion]))}`;
  const vs = await getJson(`${MODRINTH()}/project/${proj.id}/version?${q}`);
  if (!Array.isArray(vs) || !vs.length) throw new Error(`${proj.title}: ${gameVersion} için Fabric sürümü yok`);
  const v = vs.find(x => x.version_type === 'release') || vs[0];
  const f = v.files.find(x => x.primary) || v.files[0];

  if (depth < 3) {
    for (const d of v.dependencies || []) {
      if (d.dependency_type !== 'required' || !d.project_id) continue;
      try { await installModrinth(d.project_id, gameVersion, depth + 1, state); }
      catch (e) { state.warnings.push(`Bağımlılık kurulamadı: ${e.message}`); }
    }
  }
  await download(f.url, path.join(P.mods, f.filename), { sha1: f.hashes && f.hashes.sha1 });
  const r = loadRec();
  r[key] = { source: 'modrinth', id: proj.id, name: proj.title, file: f.filename, version: v.version_number };
  saveRec(r);
  state.installed.push(proj.title);
}

async function installCurseForge(id, gameVersion, key, depth, state) {
  const rk = 'curseforge:' + id;
  if (state.seen.has(rk)) return;
  state.seen.add(rk);
  const rec = loadRec();
  if (rec[rk] && fs.existsSync(path.join(P.mods, rec[rk].file))) return;
  const h = cfHeaders(key);

  const mod = await getJson(`${CF()}/v1/mods/${id}`, { headers: h });
  const m = mod.data;
  if (isManagedSlug(m.slug)) return;
  const files = await getJson(`${CF()}/v1/mods/${id}/files?gameVersion=${encodeURIComponent(gameVersion)}&modLoaderType=4&pageSize=20`, { headers: h });
  const list = (files.data || []).sort((a, b) => new Date(b.fileDate) - new Date(a.fileDate));
  const f = list.find(x => x.releaseType === 1) || list[0];
  if (!f) throw new Error(`${m.name}: ${gameVersion} için Fabric dosyası yok`);

  let url = f.downloadUrl;
  if (!url) {
    try { url = (await getJson(`${CF()}/v1/mods/${id}/files/${f.id}/download-url`, { headers: h })).data; } catch { url = null; }
  }
  if (!url) {
    throw new Error(`${m.name}: yazarı API ile indirmeye izin vermiyor. Siteden elle indir: ${(m.links && m.links.websiteUrl) || 'curseforge.com'}`);
  }
  if (depth < 3) {
    for (const d of f.dependencies || []) {
      if (d.relationType !== 3) continue;
      try { await installCurseForge(String(d.modId), gameVersion, key, depth + 1, state); }
      catch (e) { state.warnings.push(`Bağımlılık kurulamadı: ${e.message}`); }
    }
  }
  const sha1 = (f.hashes || []).find(x => x.algo === 1);
  await download(url, path.join(P.mods, f.fileName), { sha1: sha1 && sha1.value });
  const r = loadRec();
  r[rk] = { source: 'curseforge', id: String(id), name: m.name, file: f.fileName, version: f.displayName || '' };
  saveRec(r);
  state.installed.push(m.name);
}

async function install({ source, id, gameVersion, curseforgeKey }) {
  fs.mkdirSync(P.mods, { recursive: true });
  const state = { seen: new Set(), installed: [], warnings: [] };
  if (source === 'modrinth') await installModrinth(id, gameVersion, 0, state);
  else if (source === 'curseforge') await installCurseForge(id, gameVersion, curseforgeKey, 0, state);
  else throw new Error('Bilinmeyen kaynak');
  return state;
}

function list() {
  const rec = loadRec();
  const byFile = {};
  for (const r of Object.values(rec)) byFile[r.file] = r;
  return mods.listMods().map(m => {
    const base = m.enabled ? m.file : m.file.slice(0, -'.disabled'.length);
    const r = byFile[base];
    return { ...m, source: r ? r.source : (m.managed ? 'denezo' : 'local'), title: r ? r.name : m.name, version: r ? r.version : '' };
  });
}

function remove(file) {
  const base = file.replace(/\.disabled$/i, '');
  mods.removeMod(file);
  const rec = loadRec();
  for (const [k, r] of Object.entries(rec)) if (r.file === base) delete rec[k];
  saveRec(rec);
}

module.exports = { search, install, list, remove };

'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const AdmZip = require('adm-zip');
const { P } = require('./paths');
const { download } = require('./util');

const ADOPTIUM = process.env.DENEZO_ADOPTIUM || 'https://api.adoptium.net/v3/binary/latest';

function exeName() { return process.platform === 'win32' ? 'javaw.exe' : 'java'; }

function findBin(dir) {
  if (!fs.existsSync(dir)) return null;
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isFile() && e.name === exeName() && path.basename(d) === 'bin') return p;
      if (e.isDirectory()) stack.push(p);
    }
  }
  return null;
}

function systemJava() {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['java'], { encoding: 'utf8' });
  if (r.status === 0) {
    const line = r.stdout.split(/\r?\n/).find(Boolean);
    if (line) return line.trim();
  }
  return null;
}

/** Java yolunu döndürür; yoksa Adoptium'dan JRE indirir (Windows). */
async function ensureJava(settings, major, progress = () => {}) {
  if (settings.javaPath && fs.existsSync(settings.javaPath)) return settings.javaPath;
  const dir = path.join(P.runtime, 'java-' + major);
  const have = findBin(dir);
  if (have) return have;

  if (process.platform !== 'win32') {
    const sj = systemJava();
    if (sj) return sj;
    throw new Error(`Java ${major} bulunamadı. Ayarlar'dan Java yolunu seç.`);
  }
  const arch = process.arch === 'arm64' ? 'aarch64' : 'x64';
  const zipFile = path.join(P.runtime, `java-${major}.zip`);
  progress('java', 0, 1, `Java ${major} indiriliyor`);
  await download(`${ADOPTIUM}/${major}/ga/windows/${arch}/jre/hotspot/normal/eclipse`, zipFile);
  progress('java', 1, 1, `Java ${major} açılıyor`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  new AdmZip(zipFile).extractAllTo(dir, true);
  fs.rmSync(zipFile, { force: true });
  const bin = findBin(dir);
  if (!bin) throw new Error('İndirilen Java paketinde javaw bulunamadı');
  return bin;
}

module.exports = { ensureJava, findBin };

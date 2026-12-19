'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const UA = 'DenezoClient/0.1 (+https://denezo.dev)';

async function fetchRetry(url, opts = {}, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { ...opts, headers: { 'User-Agent': UA, ...(opts.headers || {}) } });
      if (res.status >= 500 && i < tries - 1) { last = new Error('HTTP ' + res.status); await sleep(500 * (i + 1)); continue; }
      return res;
    } catch (e) {
      last = e;
      await sleep(500 * (i + 1));
    }
  }
  throw last || new Error('İstek başarısız: ' + url);
}

async function getJson(url, opts) {
  const res = await fetchRetry(url, opts);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.json();
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function sha1File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha1');
    fs.createReadStream(file).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/** Dosya zaten doğruysa indirmez. sha1 ve size isteğe bağlıdır. */
async function download(url, dest, { sha1, size } = {}) {
  try {
    const st = fs.statSync(dest);
    if (st.isFile() && st.size > 0 && (size == null || st.size === size)) {
      if (!sha1 || (await sha1File(dest)) === sha1) return false;
    }
  } catch { /* yok */ }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = dest + '.part';
  const res = await fetchRetry(url);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
  if (sha1) {
    const got = await sha1File(tmp);
    if (got !== sha1) { fs.rmSync(tmp, { force: true }); throw new Error(`Hash uyuşmadı: ${url}`); }
  }
  fs.renameSync(tmp, dest);
  return true;
}

/** items üzerinde en fazla n eşzamanlı iş. */
async function pool(items, n, fn) {
  let i = 0, done = 0;
  const errors = [];
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      try { await fn(items[idx], idx); } catch (e) { errors.push(e); }
      done++;
    }
  }
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  if (errors.length) throw errors[0];
  return done;
}

/** "g.r.o:artifact:ver[:classifier]" -> "g/r/o/artifact/ver/artifact-ver[-classifier].jar" */
function mavenPath(name) {
  let ext = 'jar';
  if (name.includes('@')) { const p = name.split('@'); name = p[0]; ext = p[1]; }
  const [g, a, v, c] = name.split(':');
  return `${g.replace(/\./g, '/')}/${a}/${v}/${a}-${v}${c ? '-' + c : ''}.${ext}`;
}

function osName() {
  return process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux';
}

module.exports = { fetchRetry, getJson, sleep, download, pool, mavenPath, osName, sha1File, UA };

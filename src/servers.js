'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { P } = require('./paths');
const { readJson, writeJson } = require('./store');
const secret = require('./secret');

const FILE = () => path.join(P.root, 'servers.json');

function norm(addr) {
  return String(addr || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '').replace(/:25565$/, '');
}

function validAddress(a) {
  return /^[a-z0-9._-]{1,253}(:\d{1,5})?$/i.test(String(a || '').trim());
}

function loadRaw() {
  const j = readJson(FILE(), []);
  return Array.isArray(j) ? j : [];
}

function pub(s) {
  return {
    id: s.id, name: s.name, address: s.address,
    cmd: s.cmd || '/login', hasPassword: !!s.pass, autoLogin: !!s.autoLogin, autoRejoin: s.autoRejoin !== false,
    lastPlayed: s.lastPlayed || 0,
  };
}

function list() {
  return loadRaw().sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0) || a.name.localeCompare(b.name)).map(pub);
}

/** s: {id?, name, address, cmd, password?, clearPassword?, autoLogin, autoRejoin} */
function save(s) {
  if (!validAddress(s.address)) throw new Error('Sunucu adresi geçersiz (örnek: oyna.sunucum.com veya 1.2.3.4:25565)');
  const cmd = String(s.cmd || '/login').trim();
  if (!/^\/?[a-z0-9_:-]{1,32}$/i.test(cmd)) throw new Error('Giriş komutu geçersiz (örnek: /login)');
  const all = loadRaw();
  let cur = s.id ? all.find(x => x.id === s.id) : null;
  if (!cur) {
    cur = { id: crypto.randomBytes(6).toString('hex'), pass: '' };
    all.push(cur);
  }
  cur.name = String(s.name || '').trim().slice(0, 40) || s.address.trim();
  cur.address = s.address.trim();
  cur.cmd = cmd.startsWith('/') ? cmd : '/' + cmd;
  cur.autoLogin = !!s.autoLogin;
  cur.autoRejoin = s.autoRejoin !== false;
  if (s.clearPassword) cur.pass = '';
  else if (typeof s.password === 'string' && s.password !== '') cur.pass = secret.seal(s.password);
  writeJson(FILE(), all);
  return pub(cur);
}

function remove(id) {
  writeJson(FILE(), loadRaw().filter(s => s.id !== id));
}

function reveal(id) {
  const s = loadRaw().find(x => x.id === id);
  return s ? secret.open(s.pass) : '';
}

function touch(address) {
  const all = loadRaw();
  const a = norm(address);
  for (const s of all) if (norm(s.address) === a) s.lastPlayed = Date.now();
  writeJson(FILE(), all);
}

/**
 * Oyuna ortam değişkeni olarak verilecek JSON. Parola diske düz yazı olarak yazılmaz;
 * sadece oyun sürecinin ortamında bulunur. Mod bunu okuyup girişte komutu gönderir.
 */
function gameEnv(settings) {
  const autos = [];
  for (const s of loadRaw()) {
    const pw = s.autoLogin && s.pass ? secret.open(s.pass) : '';
    autos.push({
      address: norm(s.address),
      command: pw ? s.cmd.replace(/^\//, '') + ' ' + pw : '',
      rejoin: s.autoRejoin !== false,
    });
  }
  return JSON.stringify({
    servers: autos,
    rejoin: !!settings.autoRejoin,
    rejoinDelay: Math.max(2, Math.min(60, num(settings.rejoinDelay, 5))),
    rejoinMax: Math.max(1, Math.min(50, num(settings.rejoinMax, 10))),
  });
}

function num(v, def) {
  const n = Number(v);
  return v == null || v === '' || !Number.isFinite(n) ? def : n;
}

function worlds() {
  const dir = path.join(P.game, 'saves');
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of ents) {
    if (!e.isDirectory()) continue;
    const lv = path.join(dir, e.name, 'level.dat');
    try { out.push({ name: e.name, modified: fs.statSync(lv).mtimeMs }); } catch { /* dünya değil */ }
  }
  return out.sort((a, b) => b.modified - a.modified);
}

module.exports = { list, save, remove, reveal, touch, gameEnv, worlds, norm, validAddress };

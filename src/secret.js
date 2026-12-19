'use strict';
// Parolaları ve token'ları diskte düz yazı olarak tutmamak için Electron safeStorage (Windows DPAPI) kullanır.
// Electron dışında (testler) ya da safeStorage kapalıysa "plain:" öneki ile saklanır ve arayüzde uyarı gösterilir.
let ss = null;
try {
  const e = require('electron');
  if (e && typeof e === 'object' && e.safeStorage) ss = e.safeStorage;
} catch { /* electron yok */ }

function available() {
  try { return !!(ss && ss.isEncryptionAvailable()); } catch { return false; }
}

function seal(text) {
  if (text == null || text === '') return '';
  if (available()) return 'enc:' + ss.encryptString(String(text)).toString('base64');
  return 'plain:' + Buffer.from(String(text), 'utf8').toString('base64');
}

function open(blob) {
  if (!blob) return '';
  try {
    if (blob.startsWith('enc:')) return ss.decryptString(Buffer.from(blob.slice(4), 'base64'));
    if (blob.startsWith('plain:')) return Buffer.from(blob.slice(6), 'base64').toString('utf8');
  } catch { /* başka bilgisayarda açılamaz */ }
  return '';
}

module.exports = { seal, open, available };

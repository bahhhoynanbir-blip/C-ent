'use strict';
// Oyunun options.txt dosyasındaki tuş atamalarını oyun açılmadan düzenler.
const fs = require('fs');
const path = require('path');
const { P } = require('./paths');

const KEYS = [
  { id: 'key.denezoesp.menu', label: 'DenezoEsp menüsü', def: 'key.keyboard.right.shift', group: 'DenezoEsp' },
  { id: 'key.denezoesp.friends', label: 'Arkadaşlar menüsü', def: 'key.keyboard.o', group: 'DenezoEsp' },
  { id: 'key.denezoesp.ptt', label: 'Sesli parti: bas-konuş', def: 'key.keyboard.v', group: 'DenezoEsp' },
  { id: 'key.denezoesp.trick', label: 'Bıçak çevir', def: 'key.keyboard.g', group: 'DenezoEsp' },
  { id: 'key.denezoesp.zoom', label: 'Zoom', def: 'key.keyboard.c', group: 'DenezoEsp' },
  { id: 'key.denezoesp.freecam', label: 'Free Cam', def: 'key.keyboard.unknown', group: 'DenezoEsp' },
  { id: 'key.denezoesp.storage', label: 'Depo ESP', def: 'key.keyboard.unknown', group: 'DenezoEsp' },
  { id: 'key.denezoesp.base', label: 'Üs ESP', def: 'key.keyboard.unknown', group: 'DenezoEsp' },
  { id: 'key.denezoesp.sus_chunk', label: 'Sus Chunk', def: 'key.keyboard.unknown', group: 'DenezoEsp' },
  { id: 'key.denezoesp.fullbright', label: 'Fullbright', def: 'key.keyboard.unknown', group: 'DenezoEsp' },
  { id: 'key.forward', label: 'İleri', def: 'key.keyboard.w', group: 'Hareket' },
  { id: 'key.left', label: 'Sol', def: 'key.keyboard.a', group: 'Hareket' },
  { id: 'key.back', label: 'Geri', def: 'key.keyboard.s', group: 'Hareket' },
  { id: 'key.right', label: 'Sağ', def: 'key.keyboard.d', group: 'Hareket' },
  { id: 'key.jump', label: 'Zıpla', def: 'key.keyboard.space', group: 'Hareket' },
  { id: 'key.sneak', label: 'Eğil', def: 'key.keyboard.left.shift', group: 'Hareket' },
  { id: 'key.sprint', label: 'Koş', def: 'key.keyboard.left.control', group: 'Hareket' },
  { id: 'key.inventory', label: 'Envanter', def: 'key.keyboard.e', group: 'Oyun' },
  { id: 'key.drop', label: 'Eşya at', def: 'key.keyboard.q', group: 'Oyun' },
  { id: 'key.swapOffhand', label: 'Ele geçir', def: 'key.keyboard.f', group: 'Oyun' },
  { id: 'key.chat', label: 'Sohbet', def: 'key.keyboard.t', group: 'Oyun' },
  { id: 'key.command', label: 'Komut', def: 'key.keyboard.slash', group: 'Oyun' },
  { id: 'key.playerlist', label: 'Oyuncu listesi', def: 'key.keyboard.tab', group: 'Oyun' },
  { id: 'key.togglePerspective', label: 'Kamera açısı', def: 'key.keyboard.f5', group: 'Oyun' },
  { id: 'key.fullscreen', label: 'Tam ekran', def: 'key.keyboard.f11', group: 'Oyun' },
];

// KeyboardEvent.code -> GLFW adı (oyunun yazdığı biçim)
const SPECIAL = {
  Space: 'space', Tab: 'tab', Enter: 'enter', Backspace: 'backspace', Escape: 'escape', Delete: 'delete', Insert: 'insert',
  Home: 'home', End: 'end', PageUp: 'page.up', PageDown: 'page.down',
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  ShiftLeft: 'left.shift', ShiftRight: 'right.shift', ControlLeft: 'left.control', ControlRight: 'right.control',
  AltLeft: 'left.alt', AltRight: 'right.alt', MetaLeft: 'left.win', MetaRight: 'right.win',
  CapsLock: 'caps.lock', ContextMenu: 'menu', Slash: 'slash', Backslash: 'backslash', Comma: 'comma', Period: 'period',
  Semicolon: 'semicolon', Quote: 'apostrophe', BracketLeft: 'left.bracket', BracketRight: 'right.bracket',
  Minus: 'minus', Equal: 'equal', Backquote: 'grave.accent', NumpadAdd: 'keypad.add', NumpadSubtract: 'keypad.subtract',
  NumpadMultiply: 'keypad.multiply', NumpadDivide: 'keypad.divide', NumpadEnter: 'keypad.enter', NumpadDecimal: 'keypad.decimal',
  PrintScreen: 'print.screen', ScrollLock: 'scroll.lock', Pause: 'pause',
};

function codeToKey(code) {
  if (!code) return null;
  if (/^Key[A-Z]$/.test(code)) return 'key.keyboard.' + code.slice(3).toLowerCase();
  if (/^Digit[0-9]$/.test(code)) return 'key.keyboard.' + code.slice(5);
  if (/^F([1-9]|1[0-9]|2[0-5])$/.test(code)) return 'key.keyboard.' + code.toLowerCase();
  if (/^Numpad[0-9]$/.test(code)) return 'key.keyboard.keypad.' + code.slice(6);
  if (SPECIAL[code]) return 'key.keyboard.' + SPECIAL[code];
  return null;
}

function mouseToKey(button) {
  return ['key.mouse.left', 'key.mouse.right', 'key.mouse.middle', 'key.mouse.4', 'key.mouse.5'][button] || null;
}

function prettyKey(k) {
  if (!k || k === 'key.keyboard.unknown') return 'Atanmamış';
  let s = k.replace('key.keyboard.', '').replace('key.mouse.', 'Fare ');
  const map = { left: 'Sol', right: 'Sağ', middle: 'Orta', space: 'Boşluk', 'left.shift': 'Sol Shift', 'right.shift': 'Sağ Shift', 'left.control': 'Sol Ctrl', 'right.control': 'Sağ Ctrl', 'left.alt': 'Sol Alt', 'right.alt': 'Sağ Alt', tab: 'Tab', enter: 'Enter', slash: '/' };
  return map[s] || s.replace(/\./g, ' ').toUpperCase();
}

const file = () => path.join(P.game, 'options.txt');

function readLines() {
  try { return fs.readFileSync(file(), 'utf8').split(/\r?\n/); } catch { return []; }
}

function getKeys() {
  const cur = {};
  for (const l of readLines()) {
    const i = l.indexOf(':');
    if (i > 0 && l.startsWith('key_')) cur[l.slice(4, i)] = l.slice(i + 1).trim();
  }
  return KEYS.map(k => ({ ...k, value: cur[k.id] || k.def, custom: !!cur[k.id] && cur[k.id] !== k.def, pretty: prettyKey(cur[k.id] || k.def) }));
}

/** changes: { 'key.denezoesp.menu': 'key.keyboard.x' }  — diğer satırlara dokunmaz. */
function setKeys(changes) {
  const known = new Set(KEYS.map(k => k.id));
  const lines = readLines();
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  for (const [id, val] of Object.entries(changes)) {
    if (!known.has(id)) continue;
    if (!/^key\.(keyboard|mouse)\.[a-z0-9.]+$/.test(val)) throw new Error('Geçersiz tuş: ' + val);
    const want = 'key_' + id + ':' + val;
    const i = lines.findIndex(l => l.startsWith('key_' + id + ':'));
    if (i >= 0) lines[i] = want; else lines.push(want);
  }
  fs.mkdirSync(P.game, { recursive: true });
  fs.writeFileSync(file(), lines.join('\n') + '\n');
  return getKeys();
}

function resetKeys() {
  const ids = new Set(KEYS.map(k => 'key_' + k.id + ':'));
  const lines = readLines().filter(l => ![...ids].some(p => l.startsWith(p)));
  fs.mkdirSync(P.game, { recursive: true });
  fs.writeFileSync(file(), lines.join('\n') + (lines.length ? '\n' : ''));
  return getKeys();
}

module.exports = { KEYS, codeToKey, mouseToKey, prettyKey, getKeys, setKeys, resetKeys };

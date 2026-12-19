'use strict';
const path = require('path');
const fs = require('fs');

function rootDir() {
  if (process.env.DENEZO_HOME) return process.env.DENEZO_HOME;
  const base = process.env.APPDATA || process.env.XDG_DATA_HOME || path.join(process.env.HOME || '.', '.local', 'share');
  return path.join(base, '.denezoclient');
}

const ROOT = rootDir();
const P = {
  root: ROOT,
  versions: path.join(ROOT, 'versions'),
  libraries: path.join(ROOT, 'libraries'),
  assets: path.join(ROOT, 'assets'),
  runtime: path.join(ROOT, 'runtime'),
  game: path.join(ROOT, 'game'),
  mods: path.join(ROOT, 'game', 'mods'),
  natives: path.join(ROOT, 'natives'),
  settings: path.join(ROOT, 'settings.json'),
  accounts: path.join(ROOT, 'accounts.json'),
  logs: path.join(ROOT, 'logs'),
};

function ensure() {
  for (const k of ['versions', 'libraries', 'assets', 'runtime', 'game', 'mods', 'natives', 'logs']) {
    fs.mkdirSync(P[k], { recursive: true });
  }
}

module.exports = { P, ensure };

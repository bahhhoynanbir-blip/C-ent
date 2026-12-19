'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { P } = require('./paths');
const { rulesAllow } = require('./mojang');

function substitute(str, vars) {
  return String(str).replace(/\$\{([^}]+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

function expand(list, vars, features) {
  const out = [];
  for (const a of list || []) {
    if (typeof a === 'string') { out.push(substitute(a, vars)); continue; }
    if (!rulesAllow(a.rules, features)) continue;
    const v = Array.isArray(a.value) ? a.value : [a.value];
    for (const x of v) out.push(substitute(x, vars));
  }
  return out;
}

/**
 * quick: {world} veya {server} (isteğe bağlı). Dönen dizi: java'ya verilecek tüm argümanlar.
 */
function buildArgs({ ver, account, settings, install, quick = {} }) {
  const features = {
    has_quick_plays_support: true,
    is_quick_play_singleplayer: !!quick.world,
    is_quick_play_multiplayer: !!quick.server,
    is_quick_play_realms: false,
    is_demo_user: false,
    has_custom_resolution: false,
  };
  const vars = {
    auth_player_name: account.name,
    auth_uuid: account.uuid,
    auth_access_token: account.token,
    auth_xuid: account.xuid || '',
    clientid: settings.clientId || '',
    user_type: 'msa',
    version_name: ver.id,
    version_type: 'release',
    game_directory: P.game,
    assets_root: P.assets,
    assets_index_name: install.assetsIndex,
    natives_directory: install.nativesDir,
    launcher_name: 'DenezoClient',
    launcher_version: '0.1.1',
    classpath: install.classpath.join(path.delimiter),
    classpath_separator: path.delimiter,
    library_directory: P.libraries,
    quickPlayPath: path.join(P.game, 'quickPlay', 'log.json'),
    quickPlaySingleplayer: quick.world || '',
    quickPlayMultiplayer: quick.server || '',
    quickPlayRealms: '',
    resolution_width: 854,
    resolution_height: 480,
  };
  const ram = Math.max(1024, Number(settings.ramMb) || 4096);
  const jvm = [`-Xmx${ram}M`, `-Xms${Math.min(1024, Math.round(ram / 4))}M`, '-XX:+UseG1GC', '-Dfile.encoding=UTF-8'];
  jvm.push(...expand(ver.arguments && ver.arguments.jvm, vars, features));
  if (!jvm.some(a => a.startsWith('-Djava.library.path'))) jvm.push('-Djava.library.path=' + install.nativesDir);
  if (!jvm.includes('-cp') && !jvm.includes('-classpath')) jvm.push('-cp', vars.classpath);
  const game = expand(ver.arguments && ver.arguments.game, vars, features);
  return [...jvm, ver.mainClass, ...game];
}

/** Süreci başlatır. onLine(text), onExit(code) */
function start(javaPath, args, env, onLine, onExit) {
  fs.mkdirSync(P.game, { recursive: true });
  fs.mkdirSync(P.logs, { recursive: true });
  const logFile = fs.createWriteStream(path.join(P.logs, 'latest.log'), { flags: 'w' });
  const child = spawn(javaPath, args, { cwd: P.game, env: { ...process.env, ...env }, windowsHide: true });
  let buf = '';
  const feed = d => {
    logFile.write(d);
    buf += d.toString('utf8');
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, '');
      buf = buf.slice(i + 1);
      if (line) onLine(line);
    }
  };
  child.stdout.on('data', feed);
  child.stderr.on('data', feed);
  child.on('error', e => { onLine('[Başlatma hatası] ' + e.message); onExit(-1); });
  child.on('exit', code => { logFile.end(); onExit(code); });
  return child;
}

module.exports = { buildArgs, start, expand, substitute };

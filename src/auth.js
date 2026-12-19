'use strict';
const fs = require('fs');
const path = require('path');
const { P } = require('./paths');
const { fetchRetry, sleep } = require('./util');
const { readJson, writeJson } = require('./store');
const secret = require('./secret');

const URLS = {
  device: process.env.DENEZO_MS_DEVICE || 'https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode',
  token: process.env.DENEZO_MS_TOKEN || 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token',
  xbl: process.env.DENEZO_XBL || 'https://user.auth.xboxlive.com/user/authenticate',
  xsts: process.env.DENEZO_XSTS || 'https://xsts.auth.xboxlive.com/xsts/authorize',
  mcLogin: process.env.DENEZO_MC_LOGIN || 'https://api.minecraftservices.com/authentication/login_with_xbox',
  mcProfile: process.env.DENEZO_MC_PROFILE || 'https://api.minecraftservices.com/minecraft/profile',
  mcEntitle: process.env.DENEZO_MC_ENTITLE || 'https://api.minecraftservices.com/entitlements/mcstore',
};
const SCOPE = 'XboxLive.signin offline_access';

async function form(url, body) {
  const res = await fetchRetry(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  }, 1);
  const j = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, j };
}

async function postJson(url, body, headers = {}) {
  const res = await fetchRetry(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify(body),
  }, 2);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`${new URL(url).host} -> HTTP ${res.status}`);
    err.body = j;
    throw err;
  }
  return j;
}

const XSTS_ERRORS = {
  2148916233: 'Bu Microsoft hesabında Xbox profili yok. xbox.com üzerinden bir kez giriş yapıp profil oluştur.',
  2148916235: 'Xbox Live bu ülkede kullanılamıyor.',
  2148916236: 'Hesap için yetişkin doğrulaması gerekiyor.',
  2148916237: 'Hesap için yetişkin doğrulaması gerekiyor.',
  2148916238: 'Bu çocuk hesabı bir aile grubuna eklenmeden oynayamaz.',
};

// ------------------------------------------------------------ cihaz kodu girişi

/** Kullanıcıya gösterilecek kodu ve adresi döndürür. */
async function startDeviceLogin(clientId) {
  if (!clientId) throw new Error('Azure Client ID girilmemiş. Ayarlar sayfasındaki adımları izle.');
  const r = await form(URLS.device, { client_id: clientId, scope: SCOPE });
  if (!r.ok) throw new Error(r.j.error_description || 'Giriş başlatılamadı (' + r.status + ')');
  return r.j; // device_code, user_code, verification_uri, expires_in, interval
}

async function pollDeviceLogin(clientId, dev, shouldCancel = () => false) {
  const until = Date.now() + (dev.expires_in || 900) * 1000;
  let wait = Math.max(2, dev.interval || 5) * 1000;
  while (Date.now() < until) {
    if (shouldCancel()) throw new Error('Giriş iptal edildi');
    await sleep(wait);
    const r = await form(URLS.token, {
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      client_id: clientId,
      device_code: dev.device_code,
    });
    if (r.ok) return r.j;
    const e = r.j.error;
    if (e === 'authorization_pending') continue;
    if (e === 'slow_down') { wait += 5000; continue; }
    throw new Error(r.j.error_description || e || 'Giriş başarısız');
  }
  throw new Error('Kodun süresi doldu, tekrar dene');
}

// ------------------------------------------------------------ Xbox ve Minecraft zinciri

async function minecraftFromMicrosoft(msAccessToken) {
  const xbl = await postJson(URLS.xbl, {
    Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: 'd=' + msAccessToken },
    RelyingParty: 'http://auth.xboxlive.com',
    TokenType: 'JWT',
  });
  const uhs = xbl.DisplayClaims && xbl.DisplayClaims.xui && xbl.DisplayClaims.xui[0] && xbl.DisplayClaims.xui[0].uhs;
  if (!xbl.Token || !uhs) throw new Error('Xbox yanıtı geçersiz');

  let xsts;
  try {
    xsts = await postJson(URLS.xsts, {
      Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.Token] },
      RelyingParty: 'rp://api.minecraftservices.com/',
      TokenType: 'JWT',
    });
  } catch (e) {
    const code = e.body && e.body.XErr;
    if (code && XSTS_ERRORS[code]) throw new Error(XSTS_ERRORS[code]);
    throw e;
  }

  const mc = await postJson(URLS.mcLogin, { identityToken: `XBL3.0 x=${uhs};${xsts.Token}` });
  if (!mc.access_token) throw new Error('Minecraft giriş yanıtı geçersiz');
  const mcToken = mc.access_token;

  const ent = await fetchRetry(URLS.mcEntitle, { headers: { Authorization: 'Bearer ' + mcToken } }, 2);
  const entJ = await ent.json().catch(() => ({}));
  const profRes = await fetchRetry(URLS.mcProfile, { headers: { Authorization: 'Bearer ' + mcToken } }, 2);
  if (profRes.status === 404) {
    throw new Error('Bu hesapta Minecraft Java Edition yok' + (entJ.items && entJ.items.length === 0 ? ' (satın alınmamış).' : '.'));
  }
  if (!profRes.ok) throw new Error('Profil alınamadı (HTTP ' + profRes.status + ')');
  const prof = await profRes.json();

  const skin = (prof.skins || []).find(s => s.state === 'ACTIVE') || (prof.skins || [])[0] || null;
  return {
    mcToken,
    mcExpires: Date.now() + (mc.expires_in || 86400) * 1000 - 60000,
    uuid: prof.id,
    name: prof.name,
    skinUrl: skin ? skin.url : '',
    skinModel: skin && /slim/i.test(skin.variant || '') ? 'slim' : 'default',
    xuid: '',
  };
}

// ------------------------------------------------------------ kayıtlı hesap

function loadAccount() {
  const a = readJson(P.accounts, null);
  return a && a.uuid ? a : null;
}

function saveAccount(info, refreshToken) {
  const a = {
    uuid: info.uuid,
    name: info.name,
    skinUrl: info.skinUrl,
    skinModel: info.skinModel,
    mcToken: secret.seal(info.mcToken),
    mcExpires: info.mcExpires,
    refresh: secret.seal(refreshToken),
    protected: secret.available(),
  };
  writeJson(P.accounts, a);
  return a;
}

// ------------------------------------------------------------ çevrimdışı hesap

/** Java'daki UUID.nameUUIDFromBytes("OfflinePlayer:" + isim) ile aynı: çevrimdışı sunucularda aynı kimliği verir. */
function offlineUuid(name) {
  const h = require('crypto').createHash('md5').update('OfflinePlayer:' + name, 'utf8').digest();
  h[6] = (h[6] & 0x0f) | 0x30;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

function offlineLogin(name) {
  name = String(name || '').trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) throw new Error('İsim 3-16 karakter olmalı; sadece harf, rakam ve _ kullan.');
  writeJson(P.accounts, { type: 'offline', uuid: offlineUuid(name), name, skinUrl: '', skinModel: 'default', protected: true });
  return publicAccount(loadAccount());
}

function logout() {
  fs.rmSync(P.accounts, { force: true });
  fs.rmSync(path.join(P.root, 'skin.png'), { force: true });
}

/** Girişi tamamlar ve hesabı kaydeder. */
async function finishLogin(msTokens) {
  const info = await minecraftFromMicrosoft(msTokens.access_token);
  saveAccount(info, msTokens.refresh_token || '');
  return publicAccount(loadAccount());
}

/** Oyuna verilecek geçerli token'ı döndürür; süresi dolduysa yeniler. */
async function getLaunchAccount(clientId) {
  const a = loadAccount();
  if (!a) throw new Error('Önce giriş yapmalısın.');
  if (a.type === 'offline') return { name: a.name, uuid: a.uuid, token: '0', xuid: '' };
  if (a.mcExpires > Date.now() && a.mcToken) {
    return { name: a.name, uuid: a.uuid, token: secret.open(a.mcToken), xuid: '' };
  }
  const refresh = secret.open(a.refresh);
  if (!refresh) throw new Error('Oturum süresi doldu, tekrar giriş yap.');
  if (!clientId) throw new Error('Azure Client ID girilmemiş.');
  const r = await form(URLS.token, { grant_type: 'refresh_token', client_id: clientId, refresh_token: refresh, scope: SCOPE });
  if (!r.ok) throw new Error('Oturum yenilenemedi, tekrar giriş yap.');
  const info = await minecraftFromMicrosoft(r.j.access_token);
  saveAccount(info, r.j.refresh_token || refresh);
  return { name: info.name, uuid: info.uuid, token: info.mcToken, xuid: '' };
}

function publicAccount(a) {
  if (!a) return null;
  return { name: a.name, uuid: a.uuid, skinUrl: a.skinUrl, skinModel: a.skinModel, protected: a.protected !== false, offline: a.type === 'offline' };
}

module.exports = {
  offlineLogin, offlineUuid, startDeviceLogin, pollDeviceLogin, finishLogin, getLaunchAccount, loadAccount, logout, publicAccount,
  minecraftFromMicrosoft, URLS,
};

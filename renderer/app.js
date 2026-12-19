'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PX = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const S = { settings: {}, account: null, running: false, busy: false, pt: 'single', sel: null, worlds: [], servers: [], libPage: 0, libQuery: null, bundled: [] };

function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = 't ' + kind; t.textContent = msg;
  $('#toast').appendChild(t);
  setTimeout(() => t.remove(), kind === 'bad' ? 7000 : 3800);
}
async function safe(fn, fallback) { try { return await fn(); } catch (e) { toast(e.message, 'bad'); return fallback; } }
const fmt = n => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'B' : String(n || 0));

// ------------------------------------------------------------ sayfalar
function go(page) {
  if (viewer) viewer.renderPaused = page !== 'play';
  $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.page === page));
  $$('.page').forEach(p => p.classList.toggle('on', p.id === 'page-' + page));
  if (page === 'library') { renderInstalled(); if (S.libQuery === null) libSearch(true); }
  if (page === 'servers') renderServers();
  if (page === 'keys') renderKeys();
  if (page === 'settings') renderSettings();
  if (page === 'play') { loadLists(); setTimeout(resizeSkin, 50); }
}
$$('#nav button').forEach(b => b.onclick = () => go(b.dataset.page));
$('#wmin').onclick = () => dz.win.min(); $('#wmax').onclick = () => dz.win.max(); $('#wclose').onclick = () => dz.win.close();

// ------------------------------------------------------------ arka plan ve kar
function applyBackground() {
  const f = S.settings.background;
  $('#bg').style.backgroundImage = f ? `linear-gradient(rgba(8,5,20,.25),rgba(8,5,20,.25)),url("file:///${f.replace(/\\/g, '/')}")` : '';
}
(function snow() {
  const c = $('#snow'), x = c.getContext('2d'); let w, h; const f = [];
  const size = () => { w = c.width = innerWidth; h = c.height = innerHeight; };
  size(); addEventListener('resize', size);
  for (let i = 0; i < 90; i++) f.push({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.8, s: 0.15 + Math.random() * 0.5, d: Math.random() * 6 });
  (function tick(t) {
    x.clearRect(0, 0, w, h); x.fillStyle = 'rgba(255,255,255,.75)';
    for (const p of f) {
      p.y += p.s * 0.0016; if (p.y > 1.02) { p.y = -0.02; p.x = Math.random(); }
      x.beginPath(); x.arc((p.x + Math.sin(t / 1800 + p.d) * 0.01) * w, p.y * h, p.r, 0, 7); x.fill();
    }
    requestAnimationFrame(tick);
  })(0);
})();

// ------------------------------------------------------------ 3B karakter
let viewer = null;
function defaultSkin() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d');
  const R = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  R('#e0b090', 0, 0, 32, 16); R('#4a2c1a', 8, 0, 16, 8); R('#4a2c1a', 0, 8, 32, 3);
  R('#fff', 10, 12, 2, 2); R('#fff', 20, 12, 2, 2); R('#3a2a8a', 11, 12, 1, 2); R('#3a2a8a', 21, 12, 1, 2);
  R('#7c5cff', 16, 16, 24, 16); R('#ff5ccf', 20, 20, 8, 2);
  R('#7c5cff', 40, 16, 16, 16); R('#e0b090', 44, 28, 8, 4);
  R('#2a2160', 0, 16, 16, 16); R('#7c5cff', 32, 48, 16, 16); R('#e0b090', 36, 60, 8, 4); R('#2a2160', 16, 48, 16, 16);
  return c;
}
function initViewer() {
  try {
    const canvas = $('#skin');
    viewer = new skinview3d.SkinViewer({ canvas, width: 520, height: 600, zoom: 0.62 });
    viewer.fov = 38;
    viewer.controls.enableZoom = false; viewer.controls.enablePan = false;
    viewer.animation = new skinview3d.IdleAnimation();
    viewer.animation.speed = 0.7;
    viewer.camera.position.set(-22, 12, 52);
    setSkin(null);
    followTag();
  } catch (e) { console.error(e); $('#dragHint').textContent = '3B önizleme açılamadı'; }
}
function followTag() {
  const tag = $('#tag');
  (function loop() {
    try {
      if (viewer && !viewer.renderPaused) {
        const v = viewer.camera.position.clone();
        viewer.playerObject.head.getWorldPosition(v);
        v.y += 9; v.project(viewer.camera);
        const r = $('#stage').getBoundingClientRect();
        tag.style.left = ((v.x * 0.5 + 0.5) * r.width) + 'px';
        tag.style.top = ((-v.y * 0.5 + 0.5) * r.height) + 'px';
        tag.style.transform = 'translate(-50%,-100%)';
      }
    } catch { /* etiket konumu isteğe bağlı */ }
    requestAnimationFrame(loop);
  })();
}
function setSkin(sk) {
  if (!viewer) return;
  if (sk) viewer.loadSkin(sk.dataUrl, { model: sk.model === 'slim' ? 'slim' : 'default' }).catch(() => viewer.loadSkin(defaultSkin()));
  else viewer.loadSkin(defaultSkin());
}
function resizeSkin() {
  if (!viewer) return; const r = $('#stage').getBoundingClientRect();
  if (r.width > 10 && r.height > 10) viewer.setSize(Math.round(r.width), Math.round(r.height));
}
addEventListener('resize', resizeSkin);

function headOf(skin) {
  if (!skin) return '';
  const img = new Image();
  return new Promise(res => { img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(img, 8, 8, 8, 8, 0, 0, 32, 32); g.drawImage(img, 40, 8, 8, 8, 0, 0, 32, 32); res(c.toDataURL()); }; img.onerror = () => res(''); img.src = skin.dataUrl; });
}

async function refreshAccount() {
  const st = await dz.state(); S.settings = st.settings; S.account = st.account; S.running = st.running; S.bundled = st.bundled;
  $('#footV').textContent = `v${st.version} · Fabric ${S.settings.gameVersion}`;
  const a = S.account;
  $('#accName').textContent = a ? a.name : 'Giriş yap'; $('#tagName').textContent = a ? a.name : 'Misafir';
  $('#cpName').textContent = a ? a.name : 'Misafir'; $('#cpSub').textContent = a ? (a.offline ? 'Çevrimdışı' : 'Microsoft hesabı') : 'Hesap bağla';
  $('#cpLogin').textContent = a ? 'Çıkış' : 'Giriş';
  applyBackground();
  if (a) {
    const sk = await safe(() => dz.skin(), null); setSkin(sk);
    const head = (await headOf(sk || { dataUrl: defaultSkin().toDataURL() })) || PX; $('#accHead').src = head; $('#cpHead').src = head;
  } else { setSkin(null); $('#accHead').src = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='; $('#cpHead').src = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='; }
}

// ------------------------------------------------------------ giriş penceresi
function modal(html) { $('#modalBox').innerHTML = html; $('#modal').classList.remove('hidden'); }
function closeModal() { $('#modal').classList.add('hidden'); }
function login() {
  modal(`<h3>Giriş yap</h3>
    <p class="note">Microsoft hesabı satın alınmış Minecraft ister ve şifreli (online) sunucularda geçerlidir. Çevrimdışı hesap sadece isim ister; tek kişilik, LAN ve çevrimdışı (offline-mode) sunucular içindir.</p>
    <div class="modalrow" style="justify-content:stretch;flex-direction:column"><button id="lgMs">Microsoft ile giriş</button></div>
    <label style="margin-top:14px">Çevrimdışı isim<input id="lgName" maxlength="16" placeholder="Oyuncu adı (3-16 karakter)"></label>
    <div class="modalrow"><button class="ghost" id="lgCancel">İptal</button><button id="lgOff">Çevrimdışı gir</button></div>`);
  $('#lgCancel').onclick = closeModal;
  $('#lgMs').onclick = () => { closeModal(); msLogin(); };
  $('#lgOff').onclick = async () => {
    const a = await safe(() => dz.auth.offline($('#lgName').value), null);
    if (a) { closeModal(); toast('Çevrimdışı giriş: ' + a.name, 'good'); refreshAccount(); }
  };
  $('#lgName').onkeydown = e => { if (e.key === 'Enter') $('#lgOff').click(); };
  setTimeout(() => $('#lgName').focus(), 50);
}
async function msLogin() {
  if (!S.settings.clientId) { toast('Microsoft girişi için Ayarlar sayfasına Azure Client ID gir. Çevrimdışı giriş için gerekmez.', 'bad'); go('settings'); return; }
  const r = await safe(() => dz.auth.start(), null); if (!r) return;
  modal(`<h3>Microsoft ile giriş</h3><p>Açılan sayfada bu kodu gir:</p><div class="code">${esc(r.code)}</div><p class="note">Sayfa açılmadıysa: ${esc(r.url)}</p><div class="modalrow"><button class="ghost" id="lgCancel">İptal</button></div>`);
  $('#lgCancel').onclick = () => { dz.auth.cancel(); closeModal(); };
  try { await dz.auth.wait(); closeModal(); toast('Giriş yapıldı', 'good'); await refreshAccount(); }
  catch (e) { closeModal(); if (!/iptal/i.test(e.message)) toast(e.message, 'bad'); }
}
async function accClick() {
  if (S.account) { if (confirm('Hesaptan çıkış yapılsın mı?')) { await dz.auth.logout(); await refreshAccount(); } } else login();
}
$('#acc').onclick = accClick; $('#cpLogin').onclick = accClick;
$('#cpFolder').onclick = () => dz.openFolder('game');
$('#cpConsole').onclick = () => $('#console').classList.toggle('hidden');
$('#conClose').onclick = () => $('#console').classList.add('hidden');
$('#conClear').onclick = () => { $('#conOut').textContent = ''; };

// ------------------------------------------------------------ oyna kartı
async function loadLists() {
  S.worlds = await safe(() => dz.worlds(), []); S.servers = await safe(() => dz.servers.list(), []);
  renderPlayCard();
}
function renderPlayCard() {
  $$('.tabs2 button').forEach(b => b.classList.toggle('on', b.dataset.pt === S.pt));
  const body = $('#pcBody'); const list = S.pt === 'single' ? S.worlds : S.servers;
  if (!list.length) {
    body.innerHTML = `<div class="empty">${S.pt === 'single' ? 'Henüz dünya yok. Oyna\'ya basınca ana menüye girersin.' : 'Kayıtlı sunucu yok.'}</div>` + (S.pt === 'multi' ? '<button class="mini" id="pcAdd" style="display:block;margin:0 auto">+ Sunucu ekle</button>' : '');
    S.sel = null; if ($('#pcAdd')) $('#pcAdd').onclick = () => { go('servers'); editServer(); };
  } else {
    if (!S.sel || !list.some(x => (x.id || x.name) === S.sel.key)) S.sel = { key: list[0].id || list[0].name };
    body.innerHTML = list.map(x => { const k = x.id || x.name; return `<div class="item ${S.sel.key === k ? 'sel' : ''}" data-k="${esc(k)}"><div class="ic ${S.pt === 'multi' ? 'srv' : ''}">${S.pt === 'multi' ? '🌐' : '⛏'}</div><div><b>${esc(x.name)}</b><small>${S.pt === 'multi' ? esc(x.address) : 'Hayatta kalma'}</small></div></div>`; }).join('');
    $$('.item', body).forEach(it => it.onclick = () => { S.sel = { key: it.dataset.k }; renderPlayCard(); });
  }
  const recent = [...S.servers].filter(s => s.lastPlayed).slice(0, 3);
  $('#recentChips').innerHTML = recent.length ? recent.map(s => `<span class="chip" data-a="${esc(s.address)}">${esc(s.name)}</span>`).join('') : '<span>—</span>';
  $$('.chip').forEach(c => c.onclick = () => play({ server: c.dataset.a }));
  $('#playBtn').textContent = S.running ? 'Durdur' : S.busy ? 'Hazırlanıyor…' : 'Oyna';
  $('#quickBtn').classList.toggle('hidden', !recent.length);
}
$$('.tabs2 button').forEach(b => b.onclick = () => { S.pt = b.dataset.pt; S.sel = null; renderPlayCard(); });
$('#playBtn').onclick = () => {
  if (S.running) { dz.stop(); return; }
  if (S.pt === 'single') play(S.sel ? { world: S.sel.key } : {});
  else { const s = S.servers.find(x => x.id === (S.sel && S.sel.key)); play(s ? { server: s.address } : {}); }
};
$('#quickBtn').onclick = () => { const s = [...S.servers].filter(x => x.lastPlayed)[0]; if (s) play({ server: s.address }); };

async function play(quick) {
  if (!S.account) { toast('Önce giriş yapmalısın.', 'bad'); login(); return; }
  S.busy = true; renderPlayCard(); showOverlay('Hazırlanıyor', 0, 'Başlıyor');
  try { await dz.play(quick); } catch (e) { toast(e.message, 'bad'); hideOverlay(); }
  S.busy = false; renderPlayCard();
}
function showOverlay(t, p, text) { $('#overlay').classList.remove('hidden'); $('#ovTitle').textContent = t; $('#ovBar').style.width = Math.round(p * 100) + '%'; $('#ovText').textContent = text || ''; }
function hideOverlay() { $('#overlay').classList.add('hidden'); }
$('#ovHide').onclick = hideOverlay;

const STAGES = { auth: 'Hesap', version: 'Sürüm', client: 'Minecraft', libs: 'Kütüphaneler', assets: 'Dosyalar', java: 'Java', mods: 'Modlar', run: 'Başlatma' };
dz.onProgress(p => { const frac = p.total ? p.done / p.total : 0; showOverlay(STAGES[p.stage] || 'Hazırlanıyor', Math.min(1, frac), `${p.text || ''}${p.total > 1 ? ` (${p.done}/${p.total})` : ''}`); });
dz.onStarted(() => { hideOverlay(); S.running = true; renderPlayCard(); toast('Oyun açıldı', 'good'); });
dz.onExit(e => { S.running = false; renderPlayCard(); toast(e.stopped ? 'Oyun durduruldu' : e.code === 0 ? 'Oyun kapandı' : `Oyun hata ile kapandı (kod ${e.code}). Konsolu aç.`, e.code && !e.stopped ? 'bad' : ''); if (e.code && !e.stopped) $('#console').classList.remove('hidden'); });
dz.onLog(l => { const o = $('#conOut'); o.textContent += l + '\n'; if (o.textContent.length > 60000) o.textContent = o.textContent.slice(-40000); o.scrollTop = o.scrollHeight; });
dz.onWarn(w => w.forEach(x => toast(x, 'bad')));

// ------------------------------------------------------------ kütüphane
async function libSearch(reset) {
  if (reset) { S.libPage = 0; $('#libRes').innerHTML = ''; }
  S.libQuery = $('#libQ').value.trim();
  $('#libNote').textContent = 'Aranıyor…';
  const r = await safe(() => dz.lib.search({ source: $('#libSrc').value, query: S.libQuery, offset: S.libPage * 20 }), null);
  if (!r) { $('#libNote').textContent = ''; return; }
  $('#libNote').textContent = r.notes.join(' · ');
  const box = $('#libRes');
  box.insertAdjacentHTML('beforeend', r.results.map((m, i) => `<div class="mod" style="animation-delay:${i * 25}ms"><img src="${esc(m.icon)}" alt="" onerror="this.removeAttribute('src')"><div class="mi"><b>${esc(m.name)}<span class="src ${m.source}">${m.source === 'modrinth' ? 'Modrinth' : 'CurseForge'}</span></b><small>${esc(m.author)} · ${fmt(m.downloads)} indirme</small><p>${esc(m.summary)}</p></div><button class="mini ${m.installed ? 'ghost' : ''}" data-s="${m.source}" data-i="${esc(m.id)}">${m.installed ? 'Kurulu' : 'Kur'}</button></div>`).join(''));
  if (!r.results.length && S.libPage === 0) box.innerHTML = '<div class="empty">Sonuç yok.</div>';
  $('#libMore').classList.toggle('hidden', r.results.length < 15);
}
$('#libRes').addEventListener('click', async e => {
  const b = e.target.closest('button[data-i]'); if (!b || b.classList.contains('ghost')) return;
  b.textContent = 'Kuruluyor…'; b.disabled = true;
  const r = await safe(() => dz.lib.install({ source: b.dataset.s, id: b.dataset.i }), null);
  if (r) { b.textContent = 'Kurulu'; b.classList.add('ghost'); toast(r.installed.length ? 'Kuruldu: ' + r.installed.join(', ') : 'Zaten kurulu', 'good'); (r.warnings || []).forEach(w => toast(w, 'bad')); renderInstalled(); }
  else { b.textContent = 'Kur'; }
  b.disabled = false;
});
$('#libGo').onclick = () => libSearch(true); $('#libQ').onkeydown = e => { if (e.key === 'Enter') libSearch(true); };
$('#libMore').onclick = () => { S.libPage++; libSearch(false); };
$('#libDir').onclick = () => dz.openFolder('mods');
$('#libAdd').onclick = async () => { const n = await safe(() => dz.pickModJar(), 0); if (n) { toast(n + ' mod eklendi', 'good'); renderInstalled(); } };
async function renderInstalled() {
  const l = await safe(() => dz.lib.list(), []);
  $('#libInst').innerHTML = l.length ? l.map(m => `<div class="inst ${m.enabled ? '' : 'off'}"><div class="sw ${m.enabled ? 'on' : ''}" data-f="${esc(m.file)}" data-e="${m.enabled ? 1 : 0}"></div><span class="nm" title="${esc(m.file)}">${esc(m.title)}</span><span class="src ${m.source}">${m.source === 'denezo' ? 'Denezo' : m.source === 'local' ? 'Yerel' : esc(m.source)}</span><button class="x" data-rm="${esc(m.file)}">✕</button></div>`).join('') : '<div class="empty">Henüz kurulu mod yok. İlk oyunda gerekenler kurulur.</div>';
}
$('#libInst').addEventListener('click', async e => {
  const sw = e.target.closest('.sw'); const rm = e.target.closest('[data-rm]');
  if (sw) { await safe(() => dz.lib.toggle({ file: sw.dataset.f, enabled: sw.dataset.e !== '1' })); renderInstalled(); }
  if (rm && confirm('Bu mod silinsin mi?')) { await safe(() => dz.lib.remove(rm.dataset.rm)); renderInstalled(); }
});

// ------------------------------------------------------------ sunucular
async function renderServers() {
  S.servers = await safe(() => dz.servers.list(), []);
  $('#srvList').innerHTML = S.servers.length ? S.servers.map(s => `<div class="srv"><div class="ic srv item" style="width:38px;height:38px;border-radius:10px;display:grid;place-items:center;background:linear-gradient(135deg,#3a5bd9,#5b2fd0)">🌐</div><div class="mi"><b>${esc(s.name)}</b><small>${esc(s.address)}</small><small>${s.hasPassword ? '<span class="badge">şifre kayıtlı</span>' : ''}${s.autoLogin ? '<span class="badge">otomatik giriş</span>' : ''}${s.autoRejoin ? '<span class="badge">yeniden bağlan</span>' : ''}</small></div><button class="mini" data-play="${esc(s.address)}">Gir</button><button class="mini ghost" data-edit="${s.id}">Düzenle</button><button class="x" data-del="${s.id}">✕</button></div>`).join('') : '<div class="empty">Henüz sunucu eklemedin.</div>';
  const s = S.settings; $('#arOn').checked = !!s.autoRejoin; $('#arDelay').value = s.rejoinDelay; $('#arMax').value = s.rejoinMax;
}
$('#srvList').addEventListener('click', async e => {
  const p = e.target.closest('[data-play]'), ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
  if (p) play({ server: p.dataset.play });
  if (ed) editServer(S.servers.find(x => x.id === ed.dataset.edit));
  if (del && confirm('Sunucu ve kayıtlı şifresi silinsin mi?')) { await safe(() => dz.servers.remove(del.dataset.del)); renderServers(); }
});
$('#srvAdd').onclick = () => editServer();
$('#arOn').onchange = () => dz.setSettings({ autoRejoin: $('#arOn').checked });
$('#arDelay').onchange = () => dz.setSettings({ rejoinDelay: +$('#arDelay').value });
$('#arMax').onchange = () => dz.setSettings({ rejoinMax: +$('#arMax').value });
function editServer(s) {
  s = s || { name: '', address: '', cmd: '/login', autoLogin: true, autoRejoin: true, hasPassword: false };
  modal(`<h3>${s.id ? 'Sunucuyu düzenle' : 'Sunucu ekle'}</h3>
    <label>Ad<input id="esName" value="${esc(s.name)}" placeholder="Vanilla Türkiye"></label>
    <label>Adres<input id="esAddr" value="${esc(s.address)}" placeholder="oyna.sunucum.com"></label>
    <label>Giriş komutu<input id="esCmd" value="${esc(s.cmd)}"></label>
    <label>Şifre ${s.hasPassword ? '<small>(kayıtlı, değiştirmek için yaz)</small>' : ''}<input id="esPw" type="password" placeholder="${s.hasPassword ? '••••••••' : 'boş bırakılabilir'}"></label>
    <label class="chk"><input type="checkbox" id="esAuto" ${s.autoLogin ? 'checked' : ''}> Girince şifreyi otomatik gönder</label>
    <label class="chk"><input type="checkbox" id="esRe" ${s.autoRejoin ? 'checked' : ''}> Düşersem otomatik yeniden bağlan</label>
    <p class="note">Şifre Windows hesabına bağlı olarak şifrelenir. Sunucuya girişte komutla gönderilir; sunucu yöneticisi şifreni görmez ama komutu görebilir, bu yüzden başka yerde kullandığın şifreyi kaydetme.</p>
    <div class="modalrow">${s.hasPassword ? '<button class="ghost" id="esShow">Şifreyi göster</button><button class="ghost" id="esClr">Şifreyi sil</button>' : ''}<button class="ghost" id="esCancel">İptal</button><button id="esSave">Kaydet</button></div>`);
  $('#esCancel').onclick = closeModal;
  if (s.hasPassword) { $('#esShow').onclick = async () => { const p = await safe(() => dz.servers.reveal(s.id), ''); toast('Şifre: ' + p); }; $('#esClr').onclick = async () => { await safe(() => dz.servers.save({ ...s, clearPassword: true })); closeModal(); renderServers(); loadLists(); }; }
  $('#esSave').onclick = async () => {
    const r = await safe(() => dz.servers.save({ id: s.id, name: $('#esName').value, address: $('#esAddr').value, cmd: $('#esCmd').value, password: $('#esPw').value, autoLogin: $('#esAuto').checked, autoRejoin: $('#esRe').checked }), null);
    if (r) { closeModal(); toast('Kaydedildi', 'good'); renderServers(); loadLists(); }
  };
}

// ------------------------------------------------------------ tuş atamaları
let capturing = null;
async function renderKeys() {
  const keys = await safe(() => dz.keys.get(), []); let grp = '';
  $('#keysList').innerHTML = keys.map(k => { const h = k.group !== grp ? `<div class="grp">${esc(k.group)}</div>` : ''; grp = k.group; return `${h}<div class="keyrow"><span>${esc(k.label)}</span><button data-id="${esc(k.id)}" class="${k.custom ? 'custom' : ''}">${esc(k.pretty)}</button></div>`; }).join('');
}
$('#keysList').addEventListener('click', e => {
  const b = e.target.closest('button[data-id]'); if (!b) return;
  if (capturing) capturing.btn.classList.remove('wait');
  capturing = { id: b.dataset.id, btn: b }; b.classList.add('wait'); b.textContent = 'Bir tuşa bas…';
});
async function finishCapture(key) {
  const c = capturing; capturing = null;
  if (!key) { renderKeys(); return; }
  await safe(() => dz.keys.set({ [c.id]: key })); renderKeys();
}
addEventListener('keydown', async e => {
  if (!capturing) return; e.preventDefault(); e.stopPropagation();
  if (e.code === 'Escape') return finishCapture(null);
  if (e.code === 'Delete') return finishCapture('key.keyboard.unknown');
  const k = await safe(() => dz.keys.code({ code: e.code }), null);
  if (!k) { toast('Bu tuş desteklenmiyor', 'bad'); return; }
  finishCapture(k);
}, true);
addEventListener('mousedown', async e => {
  if (!capturing || e.target.closest('button[data-id]')) return; e.preventDefault();
  const k = e.button > 0 ? await safe(() => dz.keys.code({ button: e.button }), null) : null;
  finishCapture(k);
}, true);
$('#keysReset').onclick = async () => { if (confirm('Tüm Denezo ve oyun tuşları varsayılana dönsün mü?')) { await safe(() => dz.keys.reset()); renderKeys(); } };

// ------------------------------------------------------------ ayarlar
async function renderSettings() {
  const st = await dz.state(); S.settings = st.settings; const s = st.settings;
  $('#ram').value = s.ramMb; $('#ramV').textContent = (s.ramMb / 1024).toFixed(1) + ' GB';
  $('#javaP').value = s.javaPath || ''; $('#closeL').checked = !!s.closeOnLaunch;
  $('#clientId').value = s.clientId || ''; $('#cfKey').value = s.curseforgeKey || '';
  $('#bundledOn').checked = !!s.bundled;
  $('#bundledNote').textContent = st.bundled.length ? '(' + st.bundled.join(', ') + ')' : '(pakette DenezoEsp jar yok, "Kütüphane > .jar ekle" ile ekle)';
  $('#secNote').textContent = st.account && st.account.protected === false ? 'Uyarı: Bu bilgisayarda şifreleme kullanılamıyor; oturum bilgisi yalnızca kodlanarak saklanıyor.' : '';
  const cat = await safe(() => dz.lib.catalog(), []);
  $('#modToggles').innerHTML = cat.filter(m => !m.required).map(m => `<label class="chk"><input type="checkbox" data-m="${m.id}" ${s.mods[m.id] ? 'checked' : ''}> ${esc(m.name)} <small>${esc(m.desc)}</small></label>`).join('') + '<label class="chk"><input type="checkbox" checked disabled> Fabric API <small>gerekli</small></label>';
}
const setv = (k, v) => dz.setSettings({ [k]: v });
$('#ram').oninput = () => { $('#ramV').textContent = ($('#ram').value / 1024).toFixed(1) + ' GB'; };
$('#ram').onchange = () => setv('ramMb', +$('#ram').value);
$('#javaP').onchange = () => setv('javaPath', $('#javaP').value.trim());
$('#javaPick').onclick = async () => { const p = await safe(() => dz.pickJava(), null); if (p) $('#javaP').value = p; };
$('#closeL').onchange = () => setv('closeOnLaunch', $('#closeL').checked);
$('#clientId').onchange = () => setv('clientId', $('#clientId').value.trim());
$('#cfKey').onchange = () => setv('curseforgeKey', $('#cfKey').value.trim());
$('#bundledOn').onchange = () => setv('bundled', $('#bundledOn').checked);
$('#modToggles').addEventListener('change', e => { const m = e.target.dataset.m; if (m) dz.setSettings({ mods: { [m]: e.target.checked } }); });
$('#bgPick').onclick = async () => { const f = await safe(() => dz.pickImage(), null); if (f) { S.settings.background = f; applyBackground(); } };
$('#bgClear').onclick = async () => { await dz.setSettings({ background: '' }); S.settings.background = ''; applyBackground(); };
$('#openMods').onclick = () => dz.openFolder('mods'); $('#openLogs').onclick = () => dz.openFolder('logs');

// ------------------------------------------------------------ başlangıç
initViewer();
refreshAccount().then(() => { loadLists(); resizeSkin(); });

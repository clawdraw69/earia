import { t, getLanguage, setLanguage, languageReady } from './i18n.js';
import { mountImagePanel } from './image-panel.js';
import { newDividerIndex } from './chat-marks.js';
import { CLANS, LABELS, BLESSINGS, ranges, cost, validateCharacter, orientationWeights } from '/rules.mjs';

const app = document.getElementById('app'), modal = document.getElementById('modal');
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let game = null, status = null, draft = null, busy = false, creatorReturn = 'home', imageCharacterId = null;

async function api(route, data) {
  const response = await fetch('/api' + route, {
    method: data === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Earia-Language': getLanguage() },
    body: data === undefined ? undefined : JSON.stringify(data)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(result.error || t('Hiba'));
  return result;
}
function notify(text) { const el = $('#notice'); el.textContent = text; el.classList.add('show'); clearTimeout(notify.timer); notify.timer = setTimeout(() => el.classList.remove('show'), 6000); }
const seenKey = id => 'earia.seen.' + id;
function readSeen(id) { try { return Number(localStorage.getItem(seenKey(id))) || 0; } catch { return 0; } }
function markSeen(g) { try { localStorage.setItem(seenKey(g.id), String(g.messages.length)); } catch {} }
function dialog(title, html) {
  modal.innerHTML = `<div class="dialog-top"><h2>${esc(title)}</h2><button data-close aria-label="×">×</button></div>${html}`;
  if (!modal.open) modal.showModal();
  $('[data-close]', modal).onclick = () => modal.close();
}
function overlay(text) {
  busy = true; const el = document.createElement('div'); el.className = 'overlay';
  el.innerHTML = `<div class="spinner"></div><p>${esc(text)}</p>`; document.body.append(el);
  return () => { el.remove(); busy = false; };
}
function top(context) {
  return `<header class="top"><span class="brand">EARIA</span><span class="context">${esc(context)}</span>
    <div class="actions"><button data-home>${t('Mentések')}</button><button data-settings>${t('Beállítások')}</button><button data-quit>${t('Kilépés')}</button></div></header>`;
}
function bindCommon() {
  const s = document.querySelector('header .actions');
  if (s) {
    const sel = document.createElement('select'); sel.className = 'lang';
    sel.innerHTML = '<option value="en">English</option><option value="hu">Magyar</option>'; sel.value = getLanguage();
    sel.onchange = () => { setLanguage(sel.value); void api('/language', { language: sel.value }).catch(() => {}); refreshView(); };
    s.prepend(sel);
  }
  const h = $('[data-home]'); if (h) h.onclick = home;
  const st = $('[data-settings]'); if (st) st.onclick = settings;
  const qq = $('[data-quit]'); if (qq) qq.onclick = async () => { try { await api('/quit', {}); } catch {} app.innerHTML = `<main class="page"><h1>${t('A játék bezárult.')}</h1><p>${t('Az ablakot bezárhatod.')}</p></main>`; };
}
function refreshView() {
  if ($('#chat-input')) { const v = $('#chat-input').value; play(); $('#chat-input').value = v; }
  else if ($('[data-field=name]')) {
    for (const key of ['name', 'age', 'description']) { const el = $(`[data-field=${key}]`); if (el) draft[key] = key === 'age' ? Number(el.value) : el.value; }
    renderCreator(creatorReturn === 'roster');
  }
  else if ($('#start-location')) {
    if (game) game.setup = { location: $('#start-location').value, relationships: $('#relationships').value, idea: $('#idea').value };
    setup();
  }
  else if ($('#image-panel') && imageCharacterId) characterStage(imageCharacterId);
  else if (game && !game.started) roster();
  else home();
}

/* ---------- első indítás ---------- */
async function wizard(keep = null) {
  const catalog = await api('/catalog').catch(() => ({ texts: [], images: [], defaults: {} }));
  const imgs = (catalog.images || []).filter(m => !/edit/.test(m.id));
  const selectedImg = keep?.imageModel ?? catalog.defaults?.image ?? imgs[0]?.id ?? '';
  app.innerHTML = `<main class="page narrow"><h1>${t('Első indítás')}</h1>
    <p class="muted">${t('Adj meg egy OpenUncensored API-kulcsot. A kulcsot a Windows-felhasználódhoz kötve, titkosítva tároljuk.')}</p>
    <p class="muted">${t('A képek a te kreditedből fogynak (kb. $0,01–0,04/kép).')}</p>
    <label>${t('Nyelv')}<select id="w-lang"><option value="hu">Magyar</option><option value="en">English</option></select></label>
    <label>${t('API-kulcs')}<input id="w-key" type="password" autocomplete="new-password" spellcheck="false" placeholder="ou-" value="${esc(keep?.apiKey || '')}"></label>
    <label>${t('Szövegmodell')}<input id="w-text" value="${esc(keep?.textModel ?? (catalog.defaults?.text || ''))}"></label>
    <label>${t('Képmodell')}<select id="w-image">${imgs.map(m => `<option value="${esc(m.id)}" ${m.id === selectedImg ? 'selected' : ''}>${esc(m.name)} · $${m.price}</option>`).join('')}</select></label>
    <div class="actions"><button id="w-check">${t('Ellenőrzés')}</button><button id="w-save" class="primary">${t('Kezdés')}</button></div>
    <p id="w-status" class="status"></p></main>`;
  $('#w-lang').value = getLanguage();
  const payload = () => ({ language: $('#w-lang').value, apiKey: $('#w-key').value.trim(), textModel: $('#w-text').value.trim(), imageModel: $('#w-image').value });
  $('#w-lang').onchange = () => { const prev = payload(); setLanguage(prev.language); wizard(prev); };
  $('#w-check').onclick = async () => {
    try { const r = await api('/setup/check', payload()); $('#w-status').textContent = `${t('Sikeres ellenőrzés.')} ${t('Egyenleg')}: $${Number(r.balance).toFixed(2)}`; }
    catch (e) { $('#w-status').textContent = e.message; }
  };
  $('#w-save').onclick = async () => {
    try { await api('/setup', payload()); setLanguage($('#w-lang').value); await boot(); }
    catch (e) { $('#w-status').textContent = e.message; }
  };
}

/* ---------- főoldal, beállítások ---------- */
async function home() {
  if (busy) return; imageCharacterId = null;
  const games = await api('/games');
  app.innerHTML = `<div class="shell">${top(t('Mentések'))}<main class="page">
    <div class="hero"><div><div class="eyebrow">Earia</div><h1>${t('Új játék indítása')}</h1></div>
    <button class="primary" data-new>${t('Új játék')} +</button></div>
    <div class="saves">${games.length ? games.map(g => `<article class="save">
      <span class="portrait">${esc((g.player || '?')[0])}</span>
      <div class="info"><h3>${esc(g.title)}</h3><div>${esc(g.player)} · ${esc(g.location || '')}</div><small>${new Date(g.updatedAt).toLocaleString()}</small></div>
      <div class="actions"><button data-open="${g.id}">${g.started ? t('Folytatás') : t('Összeállítás')}</button><button data-del="${g.id}" class="danger">${t('Törlés')}</button></div>
    </article>`).join('') : `<p class="muted">${t('Nincs még mentés.')}</p>`}</div></main></div>`;
  bindCommon();
  $('[data-new]').onclick = () => creator(false);
  $$('[data-open]').forEach(b => b.onclick = async () => {
    try { game = await api('/games/' + b.dataset.open); game.started ? play() : roster(); } catch (e) { notify(e.message); }
  });
  $$('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm(t('Biztosan törlöd a mentést?'))) return;
    try { await api('/games/' + b.dataset.del + '/delete', {}); await home(); } catch (e) { notify(e.message); }
  });
}

async function settings() {
  const [status2, catalog, credit] = await Promise.all([api('/status'), api('/catalog').catch(() => ({ texts: [], images: [], defaults: {} })), api('/credits').catch(() => ({}))]);
  const imgs = (catalog.images || []).filter(m => !/edit/.test(m.id));
  if (status2.config.imageModel && !imgs.some(m => m.id === status2.config.imageModel)) imgs.unshift({ id: status2.config.imageModel, name: status2.config.imageModel, price: '?' });
  dialog(t('Beállítások'), `<label>${t('Nyelv')}<select id="s-lang"><option value="hu">Magyar</option><option value="en">English</option></select></label>
    <label>${t('API-kulcs')}<input id="s-key" type="password" placeholder="${status2.config.hasKey ? t('Mentett kulcs') + ' – ' + t('Új kulcs') : 'ou-...'}"></label>
    <label>${t('Szövegmodell')}<input id="s-text" value="${esc(status2.config.textModel)}"></label>
    <label>${t('Képmodell')}<select id="s-image">${imgs.map(m => `<option value="${esc(m.id)}" ${m.id === status2.config.imageModel ? 'selected' : ''}>${esc(m.name)} · $${m.price}</option>`).join('')}</select></label>
    <p class="muted">${t('Egyenleg')}: $${credit.balance == null ? '?' : Number(credit.balance).toFixed(2)}</p>
    <div class="actions"><button data-check>${t('Ellenőrzés')}</button><button data-save class="primary">${t('Mentés')}</button></div><p id="s-status" class="status"></p>`);
  $('#s-lang').value = getLanguage();
  $('[data-check]').onclick = async () => {
    try { const r = await api('/setup/check', { apiKey: $('#s-key').value.trim(), textModel: $('#s-text').value.trim() }); $('#s-status').textContent = `${t('Sikeres ellenőrzés.')} $${Number(r.balance).toFixed(2)}`; }
    catch (e) { $('#s-status').textContent = e.message; }
  };
  $('[data-save]').onclick = async () => {
    try {
      await api('/setup', { language: $('#s-lang').value, apiKey: $('#s-key').value.trim(), textModel: $('#s-text').value.trim(), imageModel: $('#s-image').value });
      setLanguage($('#s-lang').value); modal.close(); notify(t('Beállítás mentve.')); refreshView();
    } catch (e) { $('#s-status').textContent = e.message; }
  };
}


/* ---------- karakteralkotás ---------- */
const DEFAULT_ORIENTATION = { Ursa: { male: 1, female: 1 }, Wulf: { male: 4, female: 7 } };
export function defaultOrientation(clan, sex) { return DEFAULT_ORIENTATION[clan]?.[sex] ?? 7; }

function newDraft() {
  const clan = 'Ursa', sex = 'male';
  const rs = ranges(clan, sex);
  return { name: '', age: 30, clan, sex, stats: rs.map(([a, b]) => Math.floor((a + b) / 2)), orientation: defaultOrientation(clan, sex), blessings: [], desire: { vf: 4, vn: 4 } };
}

function spent(d) {
  const rs = ranges(d.clan, d.sex);
  return d.stats.reduce((s, v, i) => s + cost(v, rs[i]), 0) + 3 * d.blessings.length;
}

function renderCreator(npc) {
  const rs = ranges(draft.clan, draft.sex), labels = LABELS[draft.sex], left = 10 - spent(draft);
  app.innerHTML = `<div class="shell">${top(npc ? t('Fő NPC létrehozása') : t('Karakteralkotás'))}
    <main class="page"><div class="row"><h1>${t('Karakteralkotás')}</h1><div class="budget"><strong>${left}</strong> / 10 ${t('szabad pont')}</div></div>
    <div class="grid3">
      <label>${t('Név')}<input data-field="name" maxlength="60" value="${esc(draft.name)}"></label>
      <label>${t('Kor')}<input data-field="age" type="number" min="18" max="200" value="${draft.age}"></label>
      <label>${t('Klán')}<select id="clan">${CLANS.map(c => `<option ${draft.clan === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label>${t('Nem')}<select id="sex"><option value="male" ${draft.sex === 'male' ? 'selected' : ''} ${draft.clan === 'Boszorkány' ? 'disabled' : ''}>${t('Férfi')}</option><option value="female" ${draft.sex === 'female' ? 'selected' : ''}>${t('Nő')}</option></select></label>
    </div>
    <label>${t('Leírás')} (${t('jellem, múlt, külcsín')})<textarea data-field="description" maxlength="4000">${esc(draft.description || '')}</textarea></label>
    <section class="stats">${labels.map((label, i) => `<div class="stat-row"><div class="stat-name">${t(label)}<div class="muted">${rs[i][0]}–${rs[i][1]}</div></div>
      <div class="numbers" role="group" aria-label="${t(label)}">${Array.from({ length: 7 }, (_, j) => { const v = j + 1, c = cost(v, rs[i]), allowed = spent(draft) - cost(draft.stats[i], rs[i]) + c <= 10; return `<button data-stat="${i}" data-value="${v}" class="${v >= rs[i][0] && v <= rs[i][1] ? 'free' : ''}" aria-pressed="${v === draft.stats[i]}" ${allowed ? '' : 'disabled'}>${v}</button>`; }).join('')}</div><span class="cost">${cost(draft.stats[i], rs[i])} ${t('Pont')}</span></div>`).join('')}</section>
    <div class="orientation"><div>${t('Vonzalom')} · <strong id="ori-v">${draft.orientation}</strong></div>
      <input id="orientation" type="range" min="1" max="7" value="${draft.orientation}">
      <div class="ori-scale"><small>${t('Homo')}</small><small>${t('Bi')}</small><small>${t('Hetero')}</small></div></div>
    <fieldset><legend>${t('Kezdő vágy')}</legend>
      <label>${t('Férfiak iránt')}<input id="vf" type="range" min="1" max="7" value="${draft.desire.vf}"></label>
      <label>${t('Nők iránt')}<input id="vn" type="range" min="1" max="7" value="${draft.desire.vn}"></label></fieldset>
    <fieldset><legend>${t('Áldások')}</legend>${BLESSINGS.map((b, i) => `<label class="check"><input type="checkbox" data-blessing="${i}" ${draft.blessings.includes(b) ? 'checked' : ''}>${t(b)}</label>`).join('')}</fieldset>
    <div class="actions"><button id="cancel">${t('Vissza')}</button><button id="save" class="primary">${t('Mentés és tovább')}</button></div>
    <p id="c-error" class="status"></p></main></div>`;
  bindCommon();
  const read = () => { for (const key of ['name', 'age', 'description']) { const el = $(`[data-field=${key}]`); if (el) draft[key] = key === 'age' ? Number(el.value) : el.value; } };
  $('#clan').onchange = () => { read(); draft.clan = $('#clan').value; if (draft.clan === 'Boszorkány') draft.sex = 'female'; draft.orientation = defaultOrientation(draft.clan, draft.sex); draft.stats = ranges(draft.clan, draft.sex).map(([a, b]) => Math.floor((a + b) / 2)); renderCreator(npc); };
  $('#sex').onchange = () => { read(); draft.sex = $('#sex').value; draft.orientation = defaultOrientation(draft.clan, draft.sex); draft.stats = ranges(draft.clan, draft.sex).map(([a, b]) => Math.floor((a + b) / 2)); renderCreator(npc); };
  $$('[data-stat]').forEach(el => el.onclick = () => { read(); draft.stats[Number(el.dataset.stat)] = Number(el.dataset.value); renderCreator(npc); });
  $$('[data-blessing]').forEach(el => el.onchange = () => { read(); const b = BLESSINGS[Number(el.dataset.blessing)]; draft.blessings = el.checked ? [...draft.blessings, b] : draft.blessings.filter(x => x !== b); renderCreator(npc); });
  $('#orientation').oninput = e => { draft.orientation = Number(e.target.value); $('#ori-v').textContent = draft.orientation; };
  $('#vf').oninput = e => draft.desire.vf = Number(e.target.value);
  $('#vn').oninput = e => draft.desire.vn = Number(e.target.value);
  $('#cancel').onclick = () => npc ? roster() : home();
  $('#save').onclick = async () => {
    read();
    try {
      validateCharacter(draft);
      if (npc) {
        const before = new Set(game.characters.map(c => c.id));
        game = await api('/games/' + game.id + '/character', { character: draft });
        const c = game.characters.find(c => !before.has(c.id));
        characterStage(c.id);
      } else {
        game = await api('/games', { player: draft });
        characterStage(game.playerId);
      }
      notify(t('A karakter adatai elmentve.'));
    } catch (e) { $('#c-error').textContent = t(e.message); }
  };
}

function creator(npc) {
  if (!npc && !game) draft = newDraft();
  else draft = newDraft();
  creatorReturn = npc ? 'roster' : 'home';
  renderCreator(npc);
}


/* ---------- szereplők, kezdés ---------- */
function roster() {
  app.innerHTML = `<div class="shell">${top(game.title)}<main class="page"><h1>${t('Szereplők')}</h1>
    <div class="roster">${game.characters.map(c => `<div class="person"><span class="portrait">${esc((c.name || '?')[0])}</span><div>${esc(c.name)}<small>${esc(c.clan)} · ${c.sex === 'male' ? t('Férfi') : t('Nő')}</small></div><button data-char-img="${esc(c.id)}">${c.visual?.referenceFile ? t('Karakterkép') : t('Kép készítése')}</button></div>`).join('')}</div>
    <div class="actions"><button id="add">+ ${t('Fő NPC létrehozása')}</button><button id="go" class="primary">${t('Tovább')} →</button></div></main></div>`;
  bindCommon();
  $$('[data-char-img]').forEach(b => b.onclick = () => characterStage(b.dataset.charImg));
  $('#add').onclick = () => creator(true);
  $('#go').onclick = setup;
}

function setup() {
  app.innerHTML = `<div class="shell">${top(game.title)}<main class="page"><h1>${t('Kezdőhelyszín')}</h1>
    <label>${t('Kezdőhelyszín')}<input id="start-location" maxlength="200" value="${esc(game.setup?.location || '')}"></label>
    <label>${t('Kapcsolat')}<textarea id="relationships" maxlength="4000">${esc(game.setup?.relationships || '')}</textarea></label>
    <label>${t('Történetötlet')}<textarea id="idea" maxlength="4000">${esc(game.setup?.idea || '')}</textarea></label>
    <div class="actions"><button id="back">${t('Vissza')}</button><button id="begin" class="primary">${t('Történet indítása')} →</button></div></main></div>`;
  bindCommon();
  $('#back').onclick = roster;
  $('#begin').onclick = async () => {
    const data = { location: $('#start-location').value, relationships: $('#relationships').value, idea: $('#idea').value };
    if (!data.location.trim()) return notify(t('Adj meg kezdőhelyszínt.'));
    const done = overlay(t('A történet készül…'));
    try { game = await api('/games/' + game.id + '/setup', data); done(); play(); }
    catch (e) { done(); notify(e.message); }
  };
}

function characterStage(id) {
  imageCharacterId = id;
  const c = game.characters.find(c => c.id === id);
  app.innerHTML = `<div class="shell">${top(t('Karakterkép'))}<main class="page narrow"><h1>${esc(c.name)}</h1>
    <section id="image-panel" class="panel"></section>
    <div class="actions"><button id="later">${t('Kép később')}</button></div></main></div>`;
  bindCommon();
  mountImagePanel(game, { api, notify, characterId: id, onAccepted: updated => { if (updated?.visual) c.visual = updated.visual; notify(t('Karakterkép és avatar mentve.')); game.started ? play() : roster(); } });
  $('#later').onclick = () => { game.started ? play() : roster(); };
}


/* ---------- játék ---------- */
function play() {
  imageCharacterId = null;
  const c = game.calendar;
  const seen = readSeen(game.id), dividerIndex = newDividerIndex(game.messages, seen, game.playerId);
  app.innerHTML = `<div class="shell">${top(game.title + ' · ' + game.location)}<div class="layout">
    <section class="chat"><div class="messages">${game.messages.map((m, index) => {
      const p = game.characters.find(x => x.id === m.speaker);
      const cls = m.speaker === game.playerId ? 'player' : m.speaker === 'ooc' ? 'ooc' : m.speaker === 'narrator' ? 'narr' : '';
      const name = p?.name || (m.source === 'ooc-answer' ? 'OOC' : !m.speaker || m.speaker === 'narrator' ? t('Mesélő') : '');
      const marker = index === dividerIndex ? `<div class="new-divider" id="new-divider" role="separator"><span>${t('Új üzenetek')}</span></div>` : '';
      return `${marker}<article class="msg ${cls}"><div class="name">${esc(name)}</div><p>${esc(m.text)}</p></article>`;
    }).join('')}</div>
    <div class="composer"><div class="choices">${(game.choices || []).map((s, i) => `<button data-choice="${i}">${esc(s)}</button>`).join('')}</div>
      <textarea id="chat-input" maxlength="6000" placeholder="${t('Mit teszel vagy mondasz?…')}"></textarea>
      <div class="foot"><small>${t('Enter: küldés')} · Shift+Enter: ${t('új sor')} · ${t('NAGYBETŰK: OOC')}</small><button id="send" class="primary">${t('Küldés')} ↗</button></div>
    </div></section>
    <aside class="side">
      <section class="panel clock-panel"><div class="eyebrow">${t('Holdnaptár')}</div>
        <div class="clock"><span class="hand" style="transform:rotate(${c.goldAngle}deg)"></span><span class="hand blue" style="transform:rotate(${c.blueAngle}deg)"></span></div>
        <small>${c.year}. ${t('év')} · ${c.month}. ${t('hónap')} · ${c.day}. ${t('nap')} ${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')}</small>
        <small>${c.doubleFull ? t('Arany felülírja a Kéket') : c.feral ? t('Vörös hold') : ''}</small></section>
      <section id="image-panel" class="panel"></section>
      <section class="panel"><div class="eyebrow">${t('Jelenetösszefoglaló')}</div><p>${esc(game.summary)}</p>
        <div class="actions"><button id="rounds">${t('Körök')}</button><button id="memories">${t('Emlékek')}</button><button id="undo">${t('Visszavonás')}</button></div></section>
    </aside></div></div>`;
  bindCommon();
  mountImagePanel(game, { api, notify });
  $('[data-home]').onclick = home;
  $('[data-settings]').onclick = settings;

  const input = $('#chat-input'), sendBtn = $('#send');
  const send = async (text) => {
    if (!text.trim() || busy) return;
    const done = overlay(t('A mesélő válaszol…'));
    try {
      game = await api('/games/' + game.id + '/chat', { text, ooc: (text === text.toUpperCase() && /[A-ZÁÉÍÓÖŐÚÜŰ]/.test(text)) || /^ooc\s*:/i.test(text.trim()) });
      done(); play();
    } catch (e) { done(); input.value = text; notify(e.message); }
  };
  sendBtn.onclick = () => { if (!input.value.trim() || busy) return; const text = input.value; input.value = ''; send(text); };
  input.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendBtn.click(); } };
  $$('[data-choice]').forEach(b => b.onclick = () => { input.value = game.choices[Number(b.dataset.choice)]; input.focus(); });

  $('#memories').onclick = () => dialog(t('Emlékek'), (game.memories?.length ? game.memories : [t('Nincs még emlék.')]).map(m => `<p>${esc(m)}</p>`).join(''));
  $('#undo').onclick = async () => {
    try { game = await api('/games/' + game.id + '/undo', {}); play(); notify(t('Visszavonva.')); } catch (e) { notify(e.message); }
  };
  $('#rounds').onclick = rounds;

  const box = $('.messages'), div = $('#new-divider');
  if (div) div.scrollIntoView({ block: 'start' }); else box.scrollTop = box.scrollHeight;
  markSeen(game);
}

function rounds() {
  const active = game.scene.active;
  dialog(t('Körök'), `<p class="muted">${t('A terhelést a zónák adják; az első két kör bemelegítés.')}</p>
    ${!active ? `<button id="r-start" class="primary">${t('Kör indítása')}</button>` : `<h3>${game.scene.round}. ${t('Kör lezárása')}</h3>
      <div class="rounds">${game.scene.members.map(m => { const c = game.characters.find(x => x.id === m.id); return `<div class="round-row"><strong>${esc(c.name)}</strong> · S: ${m.stamina}${m.due ? ' · ' + t('küszöb') : ''}${m.completed ? ' · ' + t('kész') : ''}${m.feral ? ' · ' + t('feral') : ''}</div>`; }).join('')}</div>
      ${(game.scene.log || []).length ? `<p class="muted">${game.scene.log.map(esc).join(' · ')}</p>` : ''}
      <div class="actions"><button id="r-step" class="primary">${t('Kör lezárása')}</button><button id="r-end">${t('Körkövetés befejezése')}</button></div>`}`);
  const start = $('#r-start'); if (start) start.onclick = async () => { game = await api('/games/' + game.id + '/scene', { command: 'start' }); modal.close(); play(); rounds(); };
  const step = $('#r-step'); if (step) step.onclick = async () => {
    const members = game.scene.members.map(m => { const e=(game.pendingEvents||[]).find(x=>x.characterId===m.id); return { id: m.id, contacts: (e&&e.contacts)||m.contacts||{}, directions: (e&&e.directions)||m.directions||[], ejaculations: Number(e&&e.ejaculations)||0 }; });
    try { game = await api('/games/' + game.id + '/scene', { command: 'step', members }); modal.close(); play(); } catch (e) { notify(e.message); }
  };
  const end = $('#r-end'); if (end) end.onclick = async () => { game = await api('/games/' + game.id + '/scene', { command: 'end' }); modal.close(); play(); };
}


async function boot() {
  status = await api('/status');
  setLanguage(status.language);
  status.needsSetup ? wizard() : home();
}
window.addEventListener('unhandledrejection', e => { notify(e.reason?.message || t('Hiba')); e.preventDefault(); });
await languageReady;
await boot();


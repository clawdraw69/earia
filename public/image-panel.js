import { t } from './i18n.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function cropHead(url) {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob());
  const box = document.createElement('dialog'); box.className = 'crop';
  box.innerHTML = `<h2>${t('Fej kivágása')}</h2><canvas width="512" height="512"></canvas>
    <label>${t('Vízszintes')}<input data-x type="range" min="0" max="100" value="50"></label>
    <label>${t('Függőleges')}<input data-y type="range" min="0" max="100" value="10"></label>
    <label>${t('Méret')}<input data-s type="range" min="15" max="100" value="45"></label>
    <div class="actions"><button data-no>${t('Mégse')}</button><button data-ok class="primary">${t('Elfogadás')}</button></div>`;
  document.body.append(box);
  const canvas = box.querySelector('canvas'), ctx = canvas.getContext('2d');
  const draw = () => {
    const size = Math.min(bitmap.width, bitmap.height) * Number(box.querySelector('[data-s]').value) / 100;
    const x = (bitmap.width - size) * Number(box.querySelector('[data-x]').value) / 100;
    const y = (bitmap.height - size) * Number(box.querySelector('[data-y]').value) / 100;
    ctx.drawImage(bitmap, x, y, size, size, 0, 0, 512, 512);
  };
  box.querySelectorAll('input').forEach(i => i.oninput = draw); draw(); box.showModal();
  return new Promise(resolve => {
    const end = value => { bitmap.close(); box.close(); box.remove(); resolve(value); };
    box.querySelector('[data-ok]').onclick = () => end(canvas.toDataURL('image/jpeg', .9).split(',')[1]);
    box.querySelector('[data-no]').onclick = () => end(null);
    box.oncancel = e => { e.preventDefault(); end(null); };
  });
}

export function mountImagePanel(game, { api, notify, characterId = null, onAccepted = () => {} }) {
  const host = document.getElementById('image-panel'); if (!host) return;
  let prompt = '', job = null, selected = null;
  const character = game.characters.find(c => c.id === characterId);

  const head = characterId
    ? `<div class="eyebrow">${t('Karakterkép')} · ${esc(character.name)}</div><p class="muted">${t('Egységes póz, teljes alak, fehér háttér. Alapból a klán ruházata látszik; meztelen csak bekapcsolva, férfinál erekcióval. Az elfogadott kép referencia és avatar lesz.')}</p>
       <label>${t('Finomítás')}<textarea data-refine maxlength="600" placeholder="${t('pl. szélesebb váll, hegek, ékszer')}"></textarea></label>
       <label>${t('Képmodell')}<select data-model></select></label>
       <label class="check"><input type="checkbox" data-explicit>${t('Meztelen ábrázolás')}</label>`
    : `<div class="eyebrow">${t('Jelenetkép')}</div>
       <fieldset><legend>${t('Szereplők')} (max 2)</legend>${game.characters.map(c =>
         `<label class="check"><input type="checkbox" data-c value="${esc(c.id)}" ${c.visual?.referenceFile ? '' : 'disabled'}>${esc(c.name)}${c.visual?.referenceFile ? '' : ' · ' + t('nincs referenciaképe')}</label>`).join('')}</fieldset>
       <label>${t('Mit ábrázoljon?')}<input data-action maxlength="1000"></label>
       <label class="check"><input type="checkbox" data-explicit>${t('Meztelen jelenet')}</label>`;

  host.innerHTML = `${head}<div class="preview"><span>${t('Még nincs kép.')}</span></div>
    <p class="status" role="status" aria-live="polite"></p>
    <div class="actions">
      <button data-go>${t('Kép készítése')}</button>
      <button data-again>${t('Újragenerálás')}</button>
      <button data-save class="primary" disabled>${t('Elfogadás')}</button>
    </div>
    <details class="editor"><summary>${t('Képleírás')}</summary><textarea data-prompt maxlength="1500"></textarea></details>`;

  const q = s => host.querySelector(s);
  const status = text => { const el = q('.status'); if (el) el.textContent = text; };

  function preview(url) {
    const box = q('.preview'); box.replaceChildren();
    const img = document.createElement('img'); img.src = url; img.addEventListener('click', () => window.open(url, '_blank'));
    box.append(img);
  }

  function payload(again) {
    const explicit = Boolean(q('[data-explicit]')?.checked);
    const base = characterId
      ? { characterId, action: q('[data-refine]')?.value || '', model: q('[data-model]')?.value || undefined, explicit }
      : { characterIds: [...host.querySelectorAll('[data-c]:checked')].map(e => e.value), action: q('[data-action]').value, explicit };
    return { ...base, prompt: q('[data-prompt]').value, again };
  }

  async function generate(again) {
    job = null;
    for (const b of host.querySelectorAll('button')) b.disabled = true;
    status(t('Kép készül… ez akár 1–4 perc is lehet.'));
    try {
      job = await api('/images/' + game.id + '/generate', payload(again));
      selected = null;
      if (job.previewUrl) { preview(job.previewUrl); q('[data-save]').disabled = false; status(job.message || t('Kész. Ha megfelel, fogadd el.')); }
    } catch (error) { status(error.message); }
    finally { for (const b of host.querySelectorAll('button')) b.disabled = false; q('[data-save]').disabled = !job?.previewUrl; }
  }

  q('[data-go]').onclick = () => generate(false);
  q('[data-again]').onclick = () => generate(true);
  q('[data-save]').onclick = async () => {
    try {
      if (characterId) {
        const jpeg = await cropHead(job.previewUrl); if (!jpeg) return;
        const result = await api('/images/' + game.id + '/accept', { jobId: job.id, jpeg });
        onAccepted(result);
      } else {
        await api('/images/' + game.id + '/accept', { jobId: job.id });
        notify(t('Kép elmentve.')); q('[data-save]').disabled = true;
      }
    } catch (error) { notify(error.message); }
  };

  if (!characterId) api('/images/' + game.id + '/list').then(r => {
    if (r.images?.length && !job) { preview(r.images.at(-1).url); status(t('Legutóbb mentett kép.')); }
  }).catch(() => {});
  if (characterId) api('/catalog').then(cat => {
    const sel = q('[data-model]'); if (!sel) return;
    const models = (cat.images || []);
    sel.innerHTML = models.map(m => `<option value="${esc(m.id)}">${esc(m.name)} · $${m.price}</option>`).join('');
    const currentImage = cat.current?.image || cat.defaults?.image;
    const currentEdit = cat.current?.edit || cat.defaults?.edit;
    const imgEntry = models.find(m => m.id === currentImage);
    const preferred = (imgEntry?.operations?.includes('edit') ? currentImage : currentEdit) || currentImage;
    if (preferred && models.some(m => m.id === preferred)) sel.value = preferred;
  }).catch(() => {});
}

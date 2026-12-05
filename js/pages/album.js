import { store } from '../store.js';
import { icon } from '../icons.js';
import { esc, time, dayLabel, toast, seg, emptyState, openSheet } from '../ui.js';
import { hubHeader } from './hub.js';

/*
 * Album photo de la famille (hors discussion) : photos en qualité d'origine stockées sur le NAS (album.php),
 * classées par album, avec une liste « à imprimer » (nombre de tirages par photo, export ZIP des originaux).
 */

const API = 'album.php';
let pending = 0, fetchedAt = 0, photos = [], loaded = false, failed = false, tab = 'photos', albumFilter = 'all', busy = false, upload = null, viewer = null;

const me = () => store.state.me || 'Maman';
const fmtSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);
const url = (name, dl, fn) => `${API}?img=${encodeURIComponent(name)}${dl ? `&dl=1&fn=${encodeURIComponent(fn || name)}` : ''}`;
const smallOf = (p) => url(p.small || p.thumb || (/\.heic$/i.test(p.img) ? '' : p.img));
const bigOf = (p) => url(p.thumb || p.img);
const isHeic = (p) => /\.heic$/i.test(p.img) && !p.thumb;
const printList = () => photos.filter((p) => (p.print || 0) > 0);
const albums = () => [...new Set(photos.map((p) => p.album || 'Général'))].sort((a, b) => a.localeCompare(b, 'fr'));

/** Résumé pour la tuile du hub. */
export function albumSummary() { return loaded ? (photos.length ? `${photos.length} photo${photos.length > 1 ? 's' : ''}${printList().length ? ` · ${printList().length} à imprimer` : ''}` : 'Aucune photo pour le moment') : 'Photos de famille, à imprimer'; }

async function api(method, body, query = '') {
  const res = await fetch(API + query, { method, cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let j; try { j = JSON.parse(await res.text()); } catch { throw new Error('no-api'); }
  if (j?.app !== 'appfamille' || j.error) throw new Error(j?.error || 'no-api');
  return j;
}
async function refresh(quiet) {
  if (busy || pending > 0) return; busy = true; fetchedAt = Date.now();
  try { const j = await api('GET'); if (pending > 0) { busy = false; return; } const next = JSON.stringify(j.photos); if (!loaded || next !== JSON.stringify(photos)) { photos = j.photos; loaded = true; failed = false; if (!quiet || onAlbum()) redraw(); } else { failed = false; } }
  catch { if (!loaded) { failed = true; loaded = true; redraw(); } }
  busy = false;
}
const onAlbum = () => ['album', 'partage'].includes(document.body.dataset.page);
const redraw = () => { if (onAlbum()) store.refresh(); if (viewer) paintViewer(); };

/* ------------------------------------------------------------------ page */
/** Contenu de l'album (grille ou liste à imprimer), réutilisé par la page Partage. */
export function body(s) {
  const pl = printList(), shown = photos.filter((p) => albumFilter === 'all' || (p.album || 'Général') === albumFilter);
  const html = failed ? `<div class="card">${emptyState('image', 'Album indisponible', 'L’album est stocké sur le NAS de la famille : il faut être connecté à celui-ci.')}</div>`
    : !loaded ? '<p class="small faint" style="text-align:center;margin-top:30px">Chargement…</p>'
    : tab === 'print' ? printView(pl)
    : `${albums().length > 1 || albumFilter !== 'all' ? `<div class="chips-row" style="margin:0 0 12px"><button class="pill-btn ${albumFilter === 'all' ? 'is-on' : ''}" data-alb="all">Tout · ${photos.length}</button>${albums().map((a) => `<button class="pill-btn ${albumFilter === a ? 'is-on' : ''}" data-alb="${esc(a)}">${esc(a)} · ${photos.filter((p) => (p.album || 'Général') === a).length}</button>`).join('')}</div>` : ''}
       ${upload ? `<div class="card album-up"><b>Envoi des photos… ${upload.done}/${upload.total}</b><div class="progress" style="height:8px;border-radius:99px;background:var(--seg-track);overflow:hidden;margin-top:8px"><i style="display:block;height:100%;width:${Math.round(100 * upload.done / upload.total)}%;background:var(--accent,#E07F62)"></i></div></div>` : ''}
       ${shown.length ? `<div class="album-grid">${shown.map((p) => `<button class="album-cell" data-open="${p.id}" aria-label="Photo de ${esc(p.by || '')}">${isHeic(p) ? `<span class="album-heic">${icon('image', 26)}<small>HEIC</small></span>` : `<img src="${smallOf(p)}" alt="" loading="lazy">`}${p.print > 0 ? `<span class="album-print">${icon('printer', 11)} ${p.print}</span>` : ''}</button>`).join('')}</div>`
        : `<div class="card">${emptyState('image', 'Aucune photo', 'Ajoutez vos plus belles photos : elles restent en qualité d’origine, prêtes à être imprimées.')}</div>`}`;
  return `${html}
    ${tab === 'photos' && loaded && !failed ? `<button class="btn btn-primary btn-block mt-16" data-act="add">${icon('plus', 18)} Ajouter des photos</button><p class="small faint" style="text-align:center;margin-top:8px">Qualité d’origine, sans compression.</p>` : ''}`;
}

export const albumTab = () => tab;
export function setAlbumTab(v) { tab = v; }
export const printCount = () => printList().reduce((a, p) => a + p.print, 0);
export const photoCount = () => photos.length;
export const albumReady = () => loaded && !failed;

export function render(s) {
  const pl = printList();
  return `
    ${hubHeader(s, { back: true })}
    <section class="hero"><p class="eyebrow">Souvenirs de famille</p><h1 class="title">Album photo</h1></section>
    ${seg('atab', [['photos', `Photos${loaded && !failed ? ` · ${photos.length}` : ''}`], ['print', `À imprimer${pl.length ? ` · ${pl.reduce((x, p) => x + p.print, 0)}` : ''}`]], tab, 'seg-lg')}
    <div class="mt-16">${body(s)}</div>`;
}

function printView(pl) {
  const total = pl.reduce((a, p) => a + p.print, 0), canShare = typeof navigator.canShare === 'function';
  if (!pl.length) return `<div class="card">${emptyState('printer', 'Rien à imprimer', 'Ouvrez une photo et touchez « À imprimer » : choisissez le nombre de tirages. Vous retrouvez ici toute la sélection, à envoyer au labo.')}</div>`;
  return `
    <section class="card"><div class="row-between"><b>${total} tirage${total > 1 ? 's' : ''}</b><span class="badge">${pl.length} photo${pl.length > 1 ? 's' : ''}</span></div>
      <p class="small muted mt-8">Téléchargez les originaux pour les envoyer à votre labo (ou les imprimer en magasin).</p>
      <a class="btn btn-primary btn-block mt-12" href="${API}?zip=1" download>${icon('download', 18)} Télécharger la sélection (.zip)</a>
      ${canShare ? `<button class="btn btn-ghost btn-block mt-8" data-act="share-print">${icon('share', 18)} Partager la sélection…</button>` : ''}
      <button class="btn btn-ghost btn-block mt-8" data-act="printed">${icon('check', 18)} Marquer comme imprimées</button></section>
    <section class="section"><div class="card" style="padding:4px 14px">${pl.map((p) => `
      <div class="album-row"><button class="album-thumb" data-open="${p.id}">${isHeic(p) ? icon('image', 22) : `<img src="${smallOf(p)}" alt="">`}</button>
        <span class="album-meta"><b>${esc(p.caption || p.fname || 'Photo')}</b><small>${esc(p.by || '')} · ${esc(dayLabel(p.at))}</small></span>
        <span class="stepper"><button class="icon-btn icon-btn-sm" data-pr="${p.id}" data-d="-1" aria-label="Moins">−</button><b class="num">${p.print}</b><button class="icon-btn icon-btn-sm" data-pr="${p.id}" data-d="1" aria-label="Plus">+</button></span></div>`).join('')}</div></section>`;
}

/* ------------------------------------------------------------------ actions */
async function update(id, patch) {
  const p = photos.find((x) => x.id === id); if (p) Object.assign(p, patch);   // affichage immédiat
  redraw(); pending++;
  try { await api('POST', { action: 'update', id, ...patch }); } catch { toast('Modification impossible'); pending--; refresh(); return; }
  pending--;
}

async function uploadFiles(files, album) {
  upload = { done: 0, total: files.length }; redraw();
  let failedN = 0;
  for (const f of files) {
    try {
      const ext = (f.name.match(/\.(\w+)$/) || [])[1]?.toLowerCase();
      const type = f.type || ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif' })[ext] || 'image/jpeg';
      const res = await fetch(`${API}?photo=1&by=${encodeURIComponent(me())}&album=${encodeURIComponent(album)}&name=${encodeURIComponent(f.name || 'photo')}`, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': type }, body: f });
      const j = JSON.parse(await res.text());
      if (!res.ok || !j.photo) throw new Error(j.error || 'send');
      photos.unshift(j.photo);
    } catch (e) { failedN++; if (failedN === 1) toast(e.message === 'too_big' ? 'Photo trop lourde pour le NAS : augmentez la limite d’envoi PHP' : 'Une photo n’a pas pu être envoyée'); }
    upload.done++; redraw();
  }
  upload = null; redraw();
  if (!failedN) toast(`${files.length} photo${files.length > 1 ? 's' : ''} ajoutée${files.length > 1 ? 's' : ''} en qualité d’origine`);
}

function openAdd() {
  const cur = albumFilter !== 'all' ? albumFilter : (albums()[0] || 'Général');
  openSheet({
    title: 'Ajouter des photos', subtitle: 'Envoyées en qualité d’origine',
    content: `<label class="field"><span>Album</span><input class="input" name="album" value="${esc(cur)}" maxlength="40" list="alb-list" placeholder="Ex. Vacances 2026"></label>
      <datalist id="alb-list">${albums().map((a) => `<option value="${esc(a)}">`).join('')}</datalist>
      <button class="btn btn-primary btn-block mt-12" data-pick>${icon('image', 18)} Choisir dans la galerie</button>
      <input type="file" accept="image/*" multiple hidden data-file>`,
    onMount(body, api) {
      const input = body.querySelector('[data-file]');
      body.querySelector('[data-pick]').addEventListener('click', () => input.click());
      input.addEventListener('change', () => { const files = [...input.files]; const album = body.querySelector('[name=album]').value.trim() || 'Général'; api.close(); if (files.length) { albumFilter = album; uploadFiles(files, album); } });
    },
  });
}

async function shareFiles(list) {
  try {
    toast('Préparation des photos…', { duration: 30000 });
    const files = await Promise.all(list.slice(0, 20).map(async (p) => { const b = await (await fetch(url(p.img))).blob(); return new File([b], p.fname || p.img, { type: b.type }); }));
    if (!navigator.canShare({ files })) throw new Error('nope');
    await navigator.share({ files, title: 'Photos à imprimer' });
  } catch (e) { if (e?.name !== 'AbortError') toast('Partage impossible : utilisez le .zip'); }
}

/* ------------------------------------------------------------------ visionneuse */
function openViewer(id) { const list = currentList(); viewer = { id, list: list.map((p) => p.id) }; paintViewer(true); }
const currentList = () => (tab === 'print' ? printList() : photos.filter((p) => albumFilter === 'all' || (p.album || 'Général') === albumFilter));
function paintViewer(first) {
  if (!viewer) return;
  const p = photos.find((x) => x.id === viewer.id); if (!p) { closeViewer(); return; }
  let el = document.querySelector('.album-viewer');
  if (!el) { el = document.createElement('div'); el.className = 'album-viewer'; document.body.appendChild(el); }
  const i = viewer.list.indexOf(p.id), mine = p.by === me();
  el.innerHTML = `
    <div class="av-bar"><button class="icon-btn" data-v="close" aria-label="Fermer">${icon('chevronLeft', 22)}</button><span class="grow"><b>${esc(p.caption || p.album || 'Photo')}</b><small>${esc(p.by || '')} · ${esc(dayLabel(p.at))} · ${esc(time(p.at))} · ${fmtSize(p.size || 0)}</small></span><span class="small" style="color:#fff">${i + 1}/${viewer.list.length}</span></div>
    <div class="av-stage">${isHeic(p) ? `<p class="av-note">Ce format (HEIC) ne s’affiche pas ici : enregistrez-le pour l’ouvrir.</p>` : `<img src="${bigOf(p)}" alt="">`}
      ${i > 0 ? `<button class="av-nav av-prev" data-v="prev" aria-label="Précédente">${icon('chevronLeft', 26)}</button>` : ''}${i < viewer.list.length - 1 ? `<button class="av-nav av-next" data-v="next" aria-label="Suivante">${icon('chevronRight', 26)}</button>` : ''}</div>
    <div class="av-actions">
      <div class="av-print ${p.print > 0 ? 'is-on' : ''}">${p.print > 0 ? `${icon('printer', 18)}<button class="icon-btn icon-btn-sm" data-v="pr-" aria-label="Moins">−</button><b class="num">${p.print} tirage${p.print > 1 ? 's' : ''}</b><button class="icon-btn icon-btn-sm" data-v="pr+" aria-label="Plus">+</button>` : `<button class="btn btn-sm" data-v="pr+">${icon('printer', 16)} À imprimer</button>`}</div>
      <a class="btn btn-sm" href="${url(p.img, true, p.fname)}" download>${icon('download', 16)} Original</a>
      <button class="btn btn-sm" data-v="caption">${icon('edit', 16)} Légende</button>
      ${mine ? `<button class="btn btn-sm btn-danger" data-v="del">${icon('trash', 16)}</button>` : ''}
    </div>`;
  if (first) {
    let sx = 0;
    el.addEventListener('pointerdown', (e) => { sx = e.clientX; });
    el.addEventListener('pointerup', (e) => { if (!e.target.closest('.av-stage')) return; const dx = e.clientX - sx; if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1); });
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-v]'); if (!b || !viewer) return;
      const p = photos.find((x) => x.id === viewer.id), v = b.dataset.v;
      if (v === 'close') closeViewer(); else if (v === 'prev') step(-1); else if (v === 'next') step(1);
      else if (v === 'pr+') update(p.id, { print: Math.min(99, (p.print || 0) + 1) });
      else if (v === 'pr-') update(p.id, { print: Math.max(0, (p.print || 0) - 1) });
      else if (v === 'caption') { const c = prompt('Légende de la photo', p.caption || ''); if (c !== null) update(p.id, { caption: c.trim() }); }
      else if (v === 'del' && confirm('Supprimer cette photo pour toute la famille ?')) {
        const next = viewer.list[viewer.list.indexOf(p.id) + 1] ?? viewer.list[viewer.list.indexOf(p.id) - 1];
        photos = photos.filter((x) => x.id !== p.id); viewer.list = viewer.list.filter((x) => x !== p.id);
        try { await api('POST', { action: 'delete', id: p.id, by: me() }); } catch { toast('Suppression impossible'); refresh(); }
        if (next && viewer.list.includes(next)) { viewer.id = next; paintViewer(); } else closeViewer(); redraw();
      }
    });
  }
}
function step(d) { const i = viewer.list.indexOf(viewer.id) + d; if (i >= 0 && i < viewer.list.length) { viewer.id = viewer.list[i]; paintViewer(); } }
window.addEventListener('hashchange', () => closeViewer());   // la visionneuse se ferme quand on change de page
function closeViewer() { viewer = null; document.querySelector('.album-viewer')?.remove(); }

/* ------------------------------------------------------------------ montage */
export function mount(el, scope) {
  if (!loaded || Date.now() - fetchedAt > 5000) refresh(false);
  const timer = setInterval(() => { if (document.visibilityState === 'visible' && !upload) refresh(true); }, 8000);
  scope.add(() => clearInterval(timer));
  el.addEventListener('click', async (e) => {
    const sg = e.target.closest('[data-seg="atab"]'); if (sg) { tab = sg.dataset.v; store.refresh(); return; }
    const al = e.target.closest('[data-alb]'); if (al) { albumFilter = al.dataset.alb; store.refresh(); return; }
    const op = e.target.closest('[data-open]'); if (op) return openViewer(+op.dataset.open);
    const pr = e.target.closest('[data-pr]'); if (pr) { const p = photos.find((x) => x.id === +pr.dataset.pr); if (p) update(p.id, { print: Math.max(0, Math.min(99, (p.print || 0) + +pr.dataset.d)) }); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'add') openAdd();
    else if (a === 'share-print') shareFiles(printList());
    else if (a === 'printed') { if (!confirm('Retirer toutes les photos de la liste « à imprimer » ?')) return; photos.forEach((p) => { if (p.print > 0) p.print = 0; }); redraw(); try { await api('POST', { action: 'printed' }); toast('Liste vidée'); } catch { toast('Action impossible'); refresh(); } }
  });
}

/** Depuis la discussion : copie une photo reçue dans l'album (appelé par chat.js). */
export async function addFromChat(m) {
  try { await api('POST', { action: 'from_chat', name: m.img, fname: m.fname || '', by: me(), album: 'Discussion' }); toast('Photo ajoutée à l’album'); loaded = false; refresh(true); }
  catch { toast('Ajout à l’album impossible'); }
}

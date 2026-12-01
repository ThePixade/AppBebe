import { icon } from '../icons.js';
import { esc, openSheet, toast } from '../ui.js';
import { store, activeChild, moduleOn } from '../store.js';
import { uiOf, setUi } from './ui.js';
import { modInfo, enabledModules, moduleOfRoute } from '../modules.js';
import { openPlus } from './actions.js';
import { openQuickAdd } from '../pages/home.js';

/*
 * Barre de navigation du bas : la même dans toutes les éditions, et MODULABLE (appui long sur la barre, ou Réglages) :
 * on choisit les éléments (Accueil, modules, pages de Bébé, discussion, réglages), leur ordre, la place du bouton « + »
 * et l'affichage des noms. Les sections d'un module (Journée / Repas / Parents…) sont des onglets en haut de page.
 * Le « + » s'adapte à l'endroit : dans Bébé, l'ajout rapide de bébé ; ailleurs, les raccourcis de la famille.
 */

export const BAR_MAX = 6;

/** Tous les éléments possibles de la barre, avec ce qu'ils font. */
export function catalog(s) {
  const baby = moduleOn(s, 'baby');
  const list = [{ id: 'hub', label: 'Accueil', icon: 'home', tone: 'salmon', href: '#/hub' }];
  for (const m of enabledModules(s)) { const i = modInfo(s, m.id); list.push({ id: m.id, label: i.label, icon: i.icon, tone: i.tone, href: `#/${i.route}`, module: m.id }); }
  if (baby) list.push({ id: 'routine', label: 'Routine', icon: 'clock', tone: 'sage', href: '#/routine', route: 'routine' },
    { id: 'food', label: 'Repas', icon: 'bottle', tone: 'salmon', href: '#/food', route: 'food' },
    { id: 'sleep', label: 'Sommeil', icon: 'moon', tone: 'slate', href: '#/sleep', route: 'sleep' });
  list.push({ id: 'chat', label: 'Discussion', icon: 'chat', tone: 'salmon', action: 'chat' }, { id: 'settings', label: 'Réglages', icon: 'settings', tone: 'pearl', action: 'settings' },
    { id: 'plus', label: 'Bouton « + »', icon: 'plus', tone: 'salmon', plus: true });
  return list;
}

/** Disposition de la barre : celle choisie, sinon automatique (Accueil + 3 premiers modules, « + » au milieu). */
export function barOf(s) {
  const ui = uiOf(s), cat = catalog(s), ok = new Set(cat.map((c) => c.id));
  if (Array.isArray(ui.bar)) return [...new Set(ui.bar.filter((id) => ok.has(id)))].slice(0, BAR_MAX);
  const on = enabledModules(s).map((m) => m.id);
  const mods = (Array.isArray(ui.nav) ? ui.nav.filter((id) => on.includes(id)) : on.slice(0, 3)).slice(0, 4);
  const items = ['hub', ...mods];
  if (ui.navPlus || false) items.splice(Math.ceil(items.length / 2), 0, 'plus');
  return items;
}
/** Modules présents dans la barre (utilisé par la page Apparence). */
export const navIdsOf = (s) => barOf(s).filter((id) => enabledModules(s).some((m) => m.id === id));

export function navItems(s, route) {
  const cat = Object.fromEntries(catalog(s).map((c) => [c.id, c])), baby = moduleOfRoute(route) === 'baby';
  const ids = barOf(s);
  const items = ids.map((id) => cat[id]).filter(Boolean).map((c) => c.plus ? { plus: true } : {
    ...c, active: c.id === 'hub' ? route === 'hub' : c.module ? moduleOfRoute(route) === c.module && !(ids.includes('routine') && route === 'routine' || ids.includes('food') && route === 'food' || ids.includes('sleep') && route === 'sleep')
      : c.route ? route === c.route : false });
  if (baby && !items.some((i) => i.plus)) items.splice(Math.ceil(items.length / 2), 0, { plus: true });   // dans Bébé, l'ajout rapide reste à portée
  return items;
}

export function renderNav(s, route) {
  return navItems(s, route).map((it) => it.plus
    ? `<button class="npb-plus" data-nav-plus aria-label="Ajouter">${icon('plus', 26)}</button>`
    : it.action ? `<button class="npb" ${it.action === 'chat' ? 'data-nav-chat' : 'data-global="settings"'} style="--tone:var(--${it.tone})">${icon(it.icon, 22)}<span>${esc(it.label)}</span></button>`
    : `<a class="npb ${it.active ? 'is-active' : ''}" href="${it.href}" style="--tone:var(--${it.tone})" ${it.active ? 'aria-current="page"' : ''}>${icon(it.icon, 22)}<span>${esc(it.label)}</span></a>`).join('');
}

/* ------------------------------------------------------------ éditeur de la barre */
export function openBarEditor() {
  openSheet({
    title: 'Barre du bas', subtitle: `Choisissez jusqu’à ${BAR_MAX} éléments, dans l’ordre que vous voulez`,
    onMount(body, api) {
      const draw = () => {
        const s = store.state, cat = catalog(s), by = Object.fromEntries(cat.map((c) => [c.id, c])), bar = barOf(s), free = cat.filter((c) => !bar.includes(c.id));
        body.innerHTML = `
          <p class="label">Dans la barre</p>
          <div class="list-group">${bar.map((id, i) => { const c = by[id]; return `<div class="row-between nav-row" style="gap:8px"><span class="row grow" style="gap:10px"><span class="dot-ic" style="--tone:var(--${c.tone})">${icon(c.icon, 16)}</span>${esc(c.label)}</span>
            <span class="row" style="gap:4px"><button class="icon-btn icon-btn-sm" data-bm="${id}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Reculer">${icon('chevronUp', 16)}</button><button class="icon-btn icon-btn-sm" data-bm="${id}" data-d="1" ${i === bar.length - 1 ? 'disabled' : ''} aria-label="Avancer">${icon('chevronDown', 16)}</button><button class="icon-btn icon-btn-sm" data-brm="${id}" aria-label="Retirer">${icon('minus', 16)}</button></span></div>`; }).join('') || '<p class="small faint" style="padding:10px">La barre est vide.</p>'}</div>
          <p class="label mt-16">Disponibles ${bar.length >= BAR_MAX ? '<small class="faint">(barre pleine : retirez-en un)</small>' : ''}</p>
          <div class="chips">${free.map((c) => `<button class="chip tone-${c.tone}" data-badd="${c.id}" ${bar.length >= BAR_MAX ? 'disabled' : ''}>${icon(c.icon, 13)} ${esc(c.label)}</button>`).join('') || '<span class="small faint">Tout est déjà dans la barre.</span>'}</div>
          <div class="row-between mt-16"><span class="grow"><b style="display:block">Afficher les noms</b><span class="small muted">Sous chaque icône</span></span><label class="switch"><input type="checkbox" data-blabels ${uiOf(s).navLabels === false ? '' : 'checked'}><span class="track"></span></label></div>
          <div class="grid-2 mt-16"><button class="btn btn-ghost" data-breset>Automatique</button><button class="btn btn-primary" data-bok>Terminé</button></div>`;
      };
      const save = (bar) => { setUi({ bar }); draw(); };
      body.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return; const bar = barOf(store.state);
        if (b.matches('[data-bok]')) return api.close();
        if (b.matches('[data-breset]')) { setUi({ bar: null, nav: null, navPlus: true }); return draw(); }
        if (b.dataset.badd) { if (bar.length >= BAR_MAX) return toast(`${BAR_MAX} éléments au maximum`); return save([...bar, b.dataset.badd]); }
        if (b.dataset.brm) return save(bar.filter((x) => x !== b.dataset.brm));
        if (b.dataset.bm) { const i = bar.indexOf(b.dataset.bm), j = i + +b.dataset.d; if (j < 0 || j >= bar.length) return; [bar[i], bar[j]] = [bar[j], bar[i]]; save(bar); }
      });
      body.addEventListener('change', (e) => { if (e.target.matches('[data-blabels]')) { setUi({ navLabels: e.target.checked }); draw(); } });
      draw();
    },
  });
}

export function mountNav(root) {
  let timer = 0, fired = false, sx = 0, sy = 0;
  root.addEventListener('pointerdown', (e) => { fired = false; clearTimeout(timer); if (e.button > 0) return; sx = e.clientX; sy = e.clientY; timer = setTimeout(() => { fired = true; navigator.vibrate?.(12); openBarEditor(); }, 600); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => root.addEventListener(ev, () => clearTimeout(timer)));
  root.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 10) clearTimeout(timer); });
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  root.addEventListener('click', async (e) => {
    if (fired) { e.preventDefault(); e.stopPropagation(); fired = false; return; }
    if (e.target.closest('[data-nav-chat]')) { (await import('../chat.js')).openChat(); return; }
    if (!e.target.closest('[data-nav-plus]')) return;
    const route = location.hash.replace(/^#\/?/, '');
    if (moduleOfRoute(route) === 'baby' && activeChild(store.state)) openQuickAdd(); else openPlus();
  }, true);
  document.addEventListener('click', (e) => { if (e.target.closest('[data-bar-edit]')) { e.preventDefault(); import('../ui.js').then((u) => u.closeSheet(true)); setTimeout(openBarEditor, 80); } });
}

import { store, activeChild } from '../store.js';
import { icon } from '../icons.js';
import { esc, ageLabel, toast, seg } from '../ui.js';
import { hubHeader } from './hub.js';
import { avatar, ROLES, openChildForm, exportData, importData, syncBlock } from '../profiles.js';
import { syncNow } from '../sync.js';
import { modulePickerHtml, readPicker, publishModules, hintOf } from '../modules.js';
import { EDITION } from '../edition.js';
import { APP_VERSION } from '../version.js';

/*
 * Réglages : UNE seule page, en sections — Moi, Mes enfants, Mes modules, Affichage, Mes données.
 */

export function render(s) {
  const cur = activeChild(s), baby = !!s.modules?.baby;
  const h = hintOf(s), differs = h && JSON.stringify(Object.keys(h.modules).filter((k) => h.modules[k]).sort()) !== JSON.stringify(Object.keys(s.modules || {}).filter((k) => s.modules[k]).sort());
  return `
    ${hubHeader(s, { back: true, backTo: '#/plus', backLabel: 'Plus' })}
    <section class="hero"><p class="eyebrow">Mon application</p><h1 class="title">Réglages</h1></section>

    <section class="card"><h2 class="set-h">Moi</h2>
      <div class="field"><span>J'utilise l'app en tant que</span>${seg('me', ROLES.map((r) => [r, r]), s.me)}</div>
      <div class="field"><span>Thème</span>${seg('theme', [['auto', 'Auto'], ['dark', 'Sombre'], ['light', 'Clair']], s.theme)}</div>
      <p class="small faint" style="margin-top:-6px">« Auto » passe en mode sombre de 19 h à 8 h.</p></section>

    ${baby ? `<section class="card mt-16"><h2 class="set-h">Mes enfants</h2>
      <div class="stack" style="gap:4px">${s.children.map((c) => `
        <div class="profile-row ${c.id === cur?.id ? 'is-active' : ''}">
          <button class="row grow" data-pick="${c.id}" style="text-align:left">${avatar(c, 44)}<span class="grow"><b>${esc(c.name)}</b><br><span class="small muted">${ageLabel(c.birth)}</span></span></button>
          ${c.id === cur?.id ? `<span class="badge tone-sage">${icon('check', 14)} Actif</span>` : ''}
          <button class="icon-btn icon-btn-sm" data-edit="${c.id}" aria-label="Modifier ${esc(c.name)}">${icon('edit', 16)}</button>
        </div>`).join('')}</div>
      <button class="btn btn-ghost btn-block mt-12" data-add>${icon('plus', 18)} Ajouter un enfant</button></section>` : ''}

    <section class="card mt-16"><h2 class="set-h">Mes modules <small class="faint">(propres à cet appareil)</small></h2>
      ${modulePickerHtml(s)}
      ${differs ? `<button class="btn btn-ghost btn-sm mt-8" data-use-hint>Reprendre la configuration de ${esc(h.by || 'la famille')}</button>` : ''}
      <p class="small faint mt-8">Ce choix ne change rien pour les autres : chacun voit les modules qu'il veut, les données restent communes.</p></section>

    <section class="card mt-16"><h2 class="set-h">Affichage</h2>
      <div class="list-group">
        <button class="entry" data-bar-edit><span class="dot-ic">${icon('grid', 18)}</span><span class="entry-body"><b>Barre du bas</b><small>Choisir et ordonner les éléments</small></span>${icon('chevronRight', 16)}</button>
        <a class="entry" href="#/hub" data-go-edit><span class="dot-ic">${icon('home', 18)}</span><span class="entry-body"><b>Organiser « Aujourd’hui »</b><small>Déplacer, masquer, redimensionner</small></span>${icon('chevronRight', 16)}</a>
        ${baby ? `<a class="entry" href="#/home" data-baby-edit><span class="dot-ic">${icon('baby', 18)}</span><span class="entry-body"><b>Organiser la page Bébé</b><small>Choisir et ordonner les blocs</small></span>${icon('chevronRight', 16)}</a>` : ''}
        ${EDITION.premium ? `<a class="entry" href="#/perso"><span class="dot-ic">${icon('palette', 18)}</span><span class="entry-body"><b>Apparence</b><small>Couleurs, polices, thèmes, noms des modules</small></span>${icon('chevronRight', 16)}</a>` : ''}
      </div></section>

    <section class="card mt-16"><h2 class="set-h">Mes données</h2>
      <div class="grid-2"><button class="btn btn-sm" data-export>${icon('download', 16)} Exporter</button><label class="btn btn-sm">${icon('upload', 16)} Importer<input type="file" accept="application/json" data-import hidden></label></div>
      ${syncBlock()}</section>
    <p class="small faint mt-16" style="text-align:center">${esc(EDITION.name)} · version ${APP_VERSION}</p>`;
}

export function mount(el) {
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.pick) { store.update((s) => { s.activeChild = t.dataset.pick; }); toast('Enfant actif changé'); }
    else if (t.dataset.edit) openChildForm(store.state.children.find((c) => c.id === t.dataset.edit));
    else if (t.hasAttribute('data-add')) openChildForm();
    else if (t.dataset.seg === 'me') store.update((s) => { s.me = t.dataset.v; s.meChosen = true; });
    else if (t.dataset.seg === 'theme') store.update((s) => { s.theme = t.dataset.v; });
    else if (t.hasAttribute('data-use-hint')) { const h = hintOf(store.state); if (h) publishModules({ ...h.modules }); }
    else if (t.hasAttribute('data-export')) exportData();
    else if (t.hasAttribute('data-sync')) syncNow().then(() => store.refresh());
  });
  el.addEventListener('change', (e) => {
    if (e.target.matches('[data-import]')) importData(e.target.files[0]);
    else if (e.target.matches('[data-module]')) {
      const next = readPicker(el);
      if (!Object.keys(next).length) { e.target.checked = true; toast('Gardez au moins un module'); return; }
      publishModules(next);
    }
  });
}

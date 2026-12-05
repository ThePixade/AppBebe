import { store, moduleOn } from '../store.js';
import { icon } from '../icons.js';
import { esc } from '../ui.js';
import { hubHeader, summary } from './hub.js';
import { enabledModules, modInfo } from '../modules.js';
import { PREMIUM } from '../edition.js';
import { APP_VERSION } from '../version.js';
import { EDITION } from '../edition.js';

/*
 * Plus : tout le reste, rangé en trois groupes — le quotidien, les espaces (modules) et les réglages.
 */

const row = (href, ic, tone, title, sub, attrs = '') => `
  <a class="entry" href="${href}" ${attrs}><span class="dot-ic" style="--tone:var(--${tone})">${icon(ic, 18)}</span>
    <span class="entry-body"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${icon('chevronRight', 16)}</a>`;

export function render(s) {
  const mods = enabledModules(s).filter((m) => m.id !== 'album' && m.id !== 'agenda').map((m) => modInfo(s, m.id));
  return `
    ${hubHeader(s)}
    <section class="hero"><p class="eyebrow">Tout le reste</p><h1 class="title">Plus</h1></section>

    <section class="section"><div class="section-head"><h2>Au quotidien</h2></div>
      <div class="card list-group">
        ${row('#/routine', 'clock', 'sage', 'Routine', 'La journée de bébé et celle de chaque parent')}
        ${row('#/parents', 'heart', 'salmon', 'Parents', 'Humeur, relais, démarches, repos')}
      </div></section>

    ${mods.length ? `<section class="section"><div class="section-head"><h2>Mes espaces</h2></div>
      <div class="card list-group">${mods.map((m) => row(`#/${m.route}`, m.icon, m.tone, m.label, summary(s, m))).join('')}</div></section>` : ''}

    <section class="section"><div class="section-head"><h2>Réglages</h2></div>
      <div class="card list-group">
        ${row('#/reglages', 'settings', 'pearl', 'Profils, enfants et modules', 'Qui utilise l’app, enfants, modules, données')}
        ${PREMIUM ? row('#/perso', 'palette', 'lavender', 'Apparence', 'Couleurs, polices, thèmes, noms des modules') : ''}
        ${row('#/hub', 'home', 'gold', 'Organiser « Aujourd’hui »', 'Déplacer, masquer, redimensionner les blocs', 'data-go-edit')}
        ${moduleOn(s, 'baby') ? row('#/home', 'baby', 'salmon', 'Organiser la page Bébé', 'Choisir et ordonner les blocs', 'data-baby-edit') : ''}
        <button class="entry" data-bar-edit><span class="dot-ic" style="--tone:var(--slate)">${icon('grid', 18)}</span><span class="entry-body"><b>Barre du bas</b><small>Choisir et ordonner les éléments</small></span>${icon('chevronRight', 16)}</button>
      </div></section>
    <p class="small faint mt-16" style="text-align:center">${esc(EDITION.name)} · version ${APP_VERSION}</p>`;
}

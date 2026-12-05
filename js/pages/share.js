import { store, moduleOn } from '../store.js';
import { icon } from '../icons.js';
import { esc, seg, emptyState, ago } from '../ui.js';
import { hubHeader } from './hub.js';
import * as album from './album.js';
import { chatInfo, openChat } from '../chat.js';

/*
 * Partage : tout ce qui se partage en famille au même endroit — la discussion, l'album photo et la liste à imprimer.
 */

let tab = 'chat';

function chatTab() {
  const c = chatInfo();
  if (!c.available) return `<div class="card">${emptyState('chat', 'Discussion indisponible', 'La discussion est stockée sur le NAS de la famille : il faut être connecté à celui-ci.')}</div>`;
  return `
    <section class="card">
      <div class="row-between"><b>Discussion de famille</b>${c.unread ? `<span class="badge tone-salmon">${c.unread} nouveau${c.unread > 1 ? 'x' : ''}</span>` : ''}</div>
      ${c.msgs.length ? `<div class="share-chat mt-12">${c.msgs.map((m) => `<p class="${m.by === c.me ? 'is-mine' : ''}"><b>${esc(m.by || '?')}</b> ${esc(m.text || (m.img ? '📷 Photo' : m.share ? m.share.title : ''))}<small>${esc(ago(m.at))}</small></p>`).join('')}</div>` : '<p class="small muted mt-12">Aucun message pour le moment : écrivez le premier.</p>'}
      <button class="btn btn-primary btn-block mt-16" data-act="open-chat">${icon('chat', 18)} Ouvrir la discussion</button>
    </section>`;
}

export function render(s) {
  const hasAlbum = moduleOn(s, 'album');
  if (!hasAlbum) tab = 'chat';
  const n = album.printCount();
  const tabs = [['chat', 'Discussion'], ...(hasAlbum ? [['photos', `Photos${album.albumReady() && album.photoCount() ? ` · ${album.photoCount()}` : ''}`], ['print', `À imprimer${n ? ` · ${n}` : ''}`]] : [])];
  if (tab !== 'chat') album.setAlbumTab(tab);
  return `
    ${hubHeader(s)}
    <section class="hero"><p class="eyebrow">En famille</p><h1 class="title">Partage</h1></section>
    ${tabs.length > 1 ? seg('stab', tabs, tab, 'seg-lg') : ''}
    <div class="${tabs.length > 1 ? 'mt-16' : ''}">${tab === 'chat' ? chatTab() : album.body(s)}</div>
    ${hasAlbum ? '' : `<p class="small faint mt-16" style="text-align:center">Envie de garder vos photos ? Activez le module « Photos » dans Plus &gt; Réglages.</p>`}`;
}

export function mount(el, scope) {
  if (moduleOn(store.state, 'album')) album.mount(el, scope);
  el.addEventListener('click', (e) => {
    const sg = e.target.closest('[data-seg="stab"]');
    if (sg) { tab = sg.dataset.v; store.refresh(); return; }
    if (e.target.closest('[data-act="open-chat"]')) openChat();
  });
}

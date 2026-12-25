/* BOUA Admin — Liens secrets à envoyer : signature, invitation, DeCA */
import { tr } from './langue.js';
import { $, esc, openModal, toast } from './outils.js';

export function partagerLien(url, titre, aide, plus = '') {
  const carte = openModal(`<h2 class="modal-titre">🔗 ${esc(titre)}</h2><p>${tr(aide)}</p>
    <input class="input" id="lien-url" dir="ltr" readonly value="${esc(url)}" aria-label="${tr('Lien')}">
    <div class="btn-row espace"><button type="button" class="btn-primary" id="lien-copier">📋 ${tr('Copier le lien')}</button>
      <a class="btn-secondary" href="https://wa.me/?text=${encodeURIComponent(`${titre}\n${url}`)}" target="_blank" rel="noopener">💬 WhatsApp</a>
      <a class="btn-secondary" href="mailto:?subject=${encodeURIComponent(titre)}&body=${encodeURIComponent(url)}">✉️ ${tr('Email')}</a>
      <a class="btn-secondary" href="${esc(url)}" target="_blank" rel="noopener">👁️ ${tr('Voir')}</a></div>
    <p class="aide sans">${tr('Toute personne qui a ce lien peut l’ouvrir. Envoyez-le seulement à la bonne personne.')}</p>${plus}`);
  const champ = $('#lien-url', carte);
  champ.onclick = () => champ.select();
  $('#lien-copier', carte).onclick = async () => {
    try { await navigator.clipboard.writeText(url); } catch { champ.select(); document.execCommand('copy'); }
    toast('Lien copié', 'success');
  };
  return carte;
}


/* BOUA Admin — Outils communs (texte, dates, montants, fenêtres, CSV, impression) */

import { tr, locale, rtl } from './langue.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Protège l'affichage : tout texte saisi passe par ici avant d'entrer dans la page
export const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const lignesHtml = (s) => esc(s).replace(/\n/g, '<br>');

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- Dates (toujours au format AAAA-MM-JJ, heure locale) ---------- */
export const isoDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => isoDate(new Date());
export const versDate = (iso) => { const [a, m, j] = String(iso).split('-').map(Number); return new Date(a, m - 1, j); };
export const plusJours = (iso, n) => { const d = versDate(iso); d.setDate(d.getDate() + n); return isoDate(d); };
export const fmtDate = (iso, langue = locale) =>
  /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? versDate(iso).toLocaleDateString(langue) : '—';
export const joursEntre = (a, b) => Math.round((versDate(b) - versDate(a)) / 86400000) + 1;

/* ---------- Montants ---------- */
export const nombre = (v) => {
  const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
export const arrondi = (n) => Math.sign(n) * Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100;
let devise = '€';
export const setDevise = (d) => { devise = d || '€'; };
export const fmtMoney = (n, langue = locale) => (rtl && langue === locale ? '\u2066' : '') +
  nombre(n).toLocaleString(langue, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true }) + '\u00a0' + devise + (rtl && langue === locale ? '\u2069' : '');
export const fmtTaille = (o) => !o ? '—' : o < 1048576 ? Math.max(1, Math.round(o / 1024)) + ' ' + tr('Ko') : (o / 1048576).toFixed(1) + ' ' + tr('Mo');

/* ---------- Messages ---------- */
export function toast(msg, type = '', ms = 4000) {
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.setAttribute('role', type === 'error' ? 'alert' : 'status');
  t.textContent = tr(msg);
  $('#toast-container').appendChild(t);
  setTimeout(() => t.remove(), ms);
}

/* ---------- Fenêtre (modale) ---------- */
let aLaFermeture = null;
let focusAvant = null;
export const modaleOuverte = () => !$('#modal').classList.contains('hidden');
export function openModal(html, { large = false, fermeture = null } = {}) {
  if (modaleOuverte()) closeModal();
  focusAvant = document.activeElement;
  aLaFermeture = fermeture;
  const carte = $('#modal-card');
  carte.style.maxWidth = large ? '860px' : '600px';
  carte.innerHTML = `<button type="button" class="modal-x" data-action="close-modal" aria-label="${tr('Fermer')}">✕</button>${html}`;
  $('#modal').classList.remove('hidden');
  carte.scrollTop = 0;
  const premier = $('input:not([type=hidden]):not([type=file]), select, textarea', carte);
  (premier || $('.modal-x', carte)).focus();
  return carte;
}
export function closeModal() {
  if (!modaleOuverte()) return;
  $('#modal').classList.add('hidden');
  $('#modal-card').innerHTML = '';
  const f = aLaFermeture; aLaFermeture = null;
  if (f) f();
  if (focusAvant && focusAvant.isConnected) focusAvant.focus();
}

/* ---------- Téléchargement ---------- */
export function telecharger(nom, contenu, type) {
  const url = URL.createObjectURL(contenu instanceof Blob ? contenu : new Blob([contenu], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export function exportCSV(nom, entetes, lignes) {
  const cellule = (v) => {
    let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? '');
    // Empêche Excel d'exécuter un texte comme une formule (les numéros +34… restent intacts)
    if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s) && !/^\+[\d\s().-]+$/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const csv = '\ufeff' + [entetes.map((e) => tr(e)), ...lignes].map((l) => l.map(cellule).join(';')).join('\r\n');
  telecharger(`${nom}-${today()}.csv`, csv, 'text/csv;charset=utf-8');
}

/* ---------- Impression / PDF ---------- */
export function imprimer(html, titre) {
  const ancien = document.title;
  $('#zone-impression').innerHTML = html;
  document.title = titre;
  window.addEventListener('afterprint', () => { document.title = ancien; }, { once: true });
  window.print();
}
export function apercu(html, titre) {
  const carte = openModal(`
    <div class="btn-row apercu-barre">
      <button type="button" class="btn-primary" id="btn-imprimer">${tr('🖨️ Imprimer / Enregistrer en PDF')}</button>
    </div>
    <div class="paper">${html}</div>`, { large: true });
  $('#btn-imprimer', carte).onclick = () => imprimer(`<div class="paper">${html}</div>`, titre);
}

/* ---------- Tableaux ---------- */
export function table(lignes, colonnes, vide = 'Aucune donnée.') {
  const L = colonnes.map((c) => esc(tr(c.label)));
  if (!lignes.length) return `<div class="empty-state"><div class="icon">📭</div><p>${esc(tr(vide))}</p></div>`;
  return `<div class="table-wrap"><table>
    <thead><tr>${L.map((l) => `<th scope="col">${l}</th>`).join('')}</tr></thead>
    <tbody>${lignes.map((r) => `<tr>${colonnes.map((c, i) => `<td data-label="${L[i]}"><div>${c.render(r)}</div></td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}
export const badge = (texte, genre = 'info') => `<span class="badge badge-${genre}">${esc(tr(texte))}</span>`;
export const bouton = (action, id, icone, titre, classe = '') =>
  `<button type="button" data-do="${action}" data-id="${esc(id)}" title="${esc(tr(titre))}" aria-label="${esc(tr(titre))}" class="${classe}">${icone}</button>`;
export const ico = (n) => `<svg class="ico" aria-hidden="true"><use href="/icones/menu.svg#${n}"></use></svg>`;

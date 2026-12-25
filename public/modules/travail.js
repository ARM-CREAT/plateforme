/* BOUA Admin — Pointage des heures */
import { tr } from './langue.js';
import { $, esc, fmtDate, today, toast } from './outils.js';
import { donnees, enregistrer, estProprietaire, nomEmploye } from '../cloud.js';
import { creerModule } from './crud.js';

/* ---------- Pointage ---------- */
const minutes = (h) => { const [a, b] = String(h || '').split(':').map(Number); return (a || 0) * 60 + (b || 0); };
export function dureePointage(p) {
  if (!p.fin) return 0;
  let d = minutes(p.fin) - minutes(p.debut);
  if (d < 0) d += 1440; // travail de nuit, après minuit
  return Math.max(0, d - (p.pause || 0));
}
const enHeures = (m) => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
const maintenant = () => new Date().toTimeString().slice(0, 5);
const moi = () => donnees.entreprise.nom;
// Le patron voit toute son équipe ; un employé pointe pour lui-même.
// Les noms déjà enregistrés restent dans la liste, pour ne pas changer d'anciens pointages.
export const personnes = () => (estProprietaire() ? [moi(), ...donnees.membres.map((m) => m.nom)] : [nomEmploye()]).concat(donnees.pointages.map((p) => p.personne)).filter((n, i, t) => n && t.indexOf(n) === i).map((n) => [n, n]);
let choisi = '';

export const pointages = creerModule({
  col: 'pointages', titre: 'Pointage', singulier: 'pointage', icone: '⏱️', vide: 'Aucune heure enregistrée.',
  nom: (r) => `${r.personne} ${fmtDate(r.date)}`, tri: (a, b) => (b.date + b.debut).localeCompare(a.date + a.debut),
  texte: (r) => [r.personne, r.date, r.note].join(' '),
  champs: [
    { n: 'personne', l: 'Personne', t: 'select', brut: true, req: true, options: personnes, large: true },
    { n: 'date', l: 'Date', t: 'date', req: true, def: today },
    { n: 'debut', l: 'Début', t: 'time', req: true },
    { n: 'fin', l: 'Fin', t: 'time' },
    { n: 'pause', l: 'Pause (minutes)', t: 'number', step: '1', min: 0, maxi: 600, def: 0 },
    { n: 'note', l: 'Note', large: true }
  ],
  haut() {
    const p = personnes();
    if (!p.some((x) => x[0] === choisi)) choisi = p[0][0];
    const actif = donnees.pointages.find((x) => x.personne === choisi && !x.fin);
    const mois = today().slice(0, 7);
    const totaux = {};
    donnees.pointages.filter((x) => (x.date || '').startsWith(mois)).forEach((x) => { totaux[x.personne] = (totaux[x.personne] || 0) + dureePointage(x); });
    return `<div class="pointeuse">
      <select id="qui" class="input" aria-label="${tr('Personne')}">${p.map(([v]) => `<option value="${esc(v)}" ${v === choisi ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
      ${actif ? `<button type="button" class="btn-danger" data-do="arreter" data-id="${esc(actif.id)}">⏹️ ${tr('Terminer')}</button><span>${tr('En cours depuis')} ${esc(actif.debut)} (${fmtDate(actif.date)})</span>`
        : `<button type="button" class="btn-primary" data-do="demarrer">▶️ ${tr('Commencer')}</button>`}</div>
      ${Object.keys(totaux).length ? `<p class="resume">${tr('Ce mois-ci :')} ${Object.entries(totaux).map(([n, m]) => `${esc(n)} <strong>${enHeures(m)}</strong>`).join(' · ')}</p>` : ''}`;
  },
  apres(zone) { const s = $('#qui', zone); if (s) s.onchange = () => { choisi = s.value; pointages.rafraichir(); }; },
  colonnes: [
    { label: 'Date', render: (r) => fmtDate(r.date) },
    { label: 'Personne', render: (r) => `<strong>${esc(r.personne)}</strong>` },
    { label: 'Horaire', render: (r) => `<bdi>${esc(r.debut)} – ${esc(r.fin || '…')}</bdi>` },
    { label: 'Pause', render: (r) => `${r.pause || 0} min` },
    { label: 'Durée', render: (r) => r.fin ? `<strong>${enHeures(dureePointage(r))}</strong>` : '—' }
  ],
  faire(a, r) {
    if (a === 'demarrer') { enregistrer('pointages', { personne: choisi, date: today(), debut: maintenant(), fin: '', pause: 0, note: '' }); toast('Pointage commencé', 'success'); return true; }
    if (a === 'arreter') { enregistrer('pointages', { ...r, fin: maintenant() }); toast('Pointage terminé', 'success'); return true; }
  },
  csv: [['Date', (r) => r.date], ['Personne', (r) => r.personne], ['Début', (r) => r.debut], ['Fin', (r) => r.fin],
    ['Pause (minutes)', (r) => r.pause || 0], ['Heures', (r) => Math.round(dureePointage(r) / 0.6) / 100], ['Note', (r) => r.note]]
});

/* BOUA Admin — Dépenses et agenda */
import { tr, locale } from './langue.js';
import { esc, fmtDate, fmtMoney, today, isoDate, versDate, badge, bouton, table } from './outils.js';
import { donnees } from '../cloud.js';
import { creerModule, ouvrirFichier, ouvrirAvec } from './crud.js';

const alpha = (k) => (a, b) => String(a[k] || '').localeCompare(String(b[k] || ''), 'fr');
const recent = (k) => (a, b) => String(b[k] || '').localeCompare(String(a[k] || ''));
const lib = (paires, v) => (paires.find((p) => p[0] === v) || [v, v || '—'])[1];
const lien = (proto, v) => v ? `<a class="lien" href="${proto}:${esc(v)}">${esc(v)}</a>` : '—';

/* ---------- Dépenses ---------- */
const CATEGORIES = ['Carburant', 'Péage', 'Entretien véhicule', 'Assurance', 'Loyer', 'Fournitures', 'Téléphone & internet',
  'Salaires', 'Impôts & cotisations', 'Déplacements', 'Sous-traitance', 'Autre'].map((c) => [c, c]);
const PAIEMENTS = ['Carte', 'Virement', 'Espèces', 'Prélèvement', 'Autre'].map((c) => [c, c]);
export const depenses = creerModule({
  col: 'depenses', titre: 'Dépenses', singulier: 'dépense', icone: '💳', vide: 'Aucune dépense enregistrée.',
  nom: (r) => r.libelle, tri: recent('date'),
  texte: (r) => [r.libelle, r.categorie, r.fournisseur, r.date].join(' '),
  filtre: { tous: 'Toutes les catégories', valeur: (r) => r.categorie, options: CATEGORIES },
  champs: [
    { n: 'libelle', l: 'Libellé', req: true, large: true },
    { n: 'date', l: 'Date', t: 'date', req: true, def: today },
    { n: 'montant', l: 'Montant TTC', t: 'number', min: 0, req: true, def: '' },
    { n: 'tva', l: 'TVA / IVA (%)', t: 'number', min: 0, maxi: 100, def: () => donnees.entreprise.tva },
    { n: 'categorie', l: 'Catégorie', t: 'select', options: CATEGORIES, def: 'Carburant' },
    { n: 'fournisseur', l: 'Fournisseur' },
    { n: 'paiement', l: 'Moyen de paiement', t: 'select', options: PAIEMENTS, def: 'Carte' },
    { n: 'vehicule', l: 'Véhicule', t: 'select', brut: true, options: () => [['', '—'], ...donnees.vehicules.map((v) => [v.id, `${v.nom}${v.plaque ? ` (${v.plaque})` : ''}`])] },
    { n: 'justificatif', l: 'Justificatif (scanner, photo ou PDF)', t: 'file', accept: 'image/*,application/pdf', large: true }
  ],
  boutons: `<button type="button" class="btn-secondary btn-sm" data-do="scanDepense">📄 ${tr('Scanner un reçu')}</button><button type="button" class="btn-secondary btn-sm" data-do="photoDepense">📷 ${tr('Photo')}</button><button type="button" class="btn-primary btn-sm" data-do="ajouter">${tr('➕ Ajouter')}</button>`,
  valider: (v) => v.montant > 0 ? '' : 'Le montant doit être supérieur à zéro.',
  haut() {
    const mois = today().slice(0, 7);
    const t = donnees.depenses.filter((d) => (d.date || '').startsWith(mois)).reduce((s, d) => s + d.montant, 0);
    return `<p class="resume">${tr('Ce mois-ci : ')}<strong>${fmtMoney(t)}</strong></p>`;
  },
  colonnes: [
    { label: 'Date', render: (r) => fmtDate(r.date) },
    { label: 'Libellé', render: (r) => `<strong>${esc(r.libelle)}</strong>${r.fournisseur ? `<br><small>${esc(r.fournisseur)}</small>` : ''}` },
    { label: 'Catégorie', render: (r) => badge(r.categorie || 'Autre') },
    { label: 'Montant', render: (r) => `<strong>${fmtMoney(r.montant)}</strong>` }
  ],
  actions: (r) => r.justificatif ? bouton('fichier', r.id, '📎', 'Voir le justificatif') : '',
  faire(a, r, api) {
    if (a === 'fichier') { ouvrirFichier(r.justificatif); return true; }
    if (a === 'scanDepense' || a === 'photoDepense') { ouvrirAvec(api, 'justificatif', a === 'photoDepense'); return true; }
  },
  csv: [['Date', (r) => r.date], ['Libellé', (r) => r.libelle], ['Catégorie', (r) => r.categorie], ['Fournisseur', (r) => r.fournisseur],
    ['Montant TTC', (r) => r.montant], ['TVA %', (r) => r.tva], ['Paiement', (r) => r.paiement]]
});

/* ---------- Agenda ---------- */
let mois = null;
function calendrier() {
  mois ||= versDate(today().slice(0, 7) + '-01');
  const decalage = (mois.getDay() + 6) % 7; // semaine du lundi au dimanche
  const nb = new Date(mois.getFullYear(), mois.getMonth() + 1, 0).getDate();
  const cases = Array(decalage).fill('<div class="jour vide"></div>');
  for (let j = 1; j <= nb; j++) {
    const d = isoDate(new Date(mois.getFullYear(), mois.getMonth(), j));
    const ev = [
      ...donnees.agenda.filter((e) => e.date === d).sort(alpha('heure')).map((e) => `<button type="button" class="ev" data-do="modifier" data-id="${esc(e.id)}">${esc([e.heure, e.titre].filter(Boolean).join(' '))}</button>`),
    ];
    cases.push(`<div class="jour ${d === today() ? 'aujourdhui' : ''}"><button type="button" class="num" data-do="jour" data-id="${d}" aria-label="${tr('Ajouter un rendez-vous')} ${fmtDate(d)}">${j}</button>${ev.join('')}</div>`);
  }
  return `<div class="cal-tete">
      <button type="button" class="btn-secondary btn-sm" data-do="mois" data-id="-1" aria-label="${tr('Mois précédent')}">◀</button>
      <strong>${esc(mois.toLocaleDateString(locale, { month: 'long', year: 'numeric' }))}</strong>
      <button type="button" class="btn-secondary btn-sm" data-do="mois" data-id="1" aria-label="${tr('Mois suivant')}">▶</button>
    </div>
    <div class="calendrier">${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((x) => `<div class="jsem">${tr(x)}</div>`).join('')}${cases.join('')}</div>
    <h3 class="sous-titre">${tr('Prochains rendez-vous')}</h3>`;
}
const COL_AGENDA = [
  { label: 'Date', render: (r) => `${fmtDate(r.date)}${r.heure ? ' · ' + esc(r.heure) : ''}` },
  { label: 'Rendez-vous', render: (r) => `<strong>${esc(r.titre)}</strong>` },
  { label: 'Lieu', render: (r) => esc(r.lieu || '—') },
  { label: 'Actions', render: (r) => `<div class="actions">${bouton('modifier', r.id, '✏️', 'Modifier')}${bouton('supprimer', r.id, '🗑️', 'Supprimer', 'danger')}</div>` }
];
export const agenda = creerModule({
  col: 'agenda', titre: 'Agenda', singulier: 'rendez-vous', icone: '📅', vide: 'Aucun rendez-vous à venir.',
  nom: (r) => r.titre, tri: (a, b) => (a.date + (a.heure || '')).localeCompare(b.date + (b.heure || '')),
  texte: (r) => [r.titre, r.lieu, r.notes].join(' '),
  champs: [
    { n: 'titre', l: 'Titre', req: true, large: true },
    { n: 'date', l: 'Date', t: 'date', req: true, def: today },
    { n: 'heure', l: 'Heure', t: 'time' },
    { n: 'fin', l: 'Heure de fin', t: 'time' },
    { n: 'journee', l: 'Bloquer toute la journée', t: 'select', options: [['non', 'Non'], ['oui', 'Oui']] },
    { n: 'lieu', l: 'Lieu', large: true },
    { n: 'notes', l: 'Notes', t: 'textarea', large: true }
  ],
  haut: calendrier,
  liste(rs, vide) {
    const passes = rs.filter((r) => r.date < today()).reverse();
    return table(rs.filter((r) => r.date >= today()), COL_AGENDA, vide)
      + (passes.length ? `<details class="passes"><summary>${tr('Rendez-vous passés')} (${passes.length})</summary>${table(passes, COL_AGENDA)}</details>` : '');
  },
  faire(a, r, api, b) {
    if (a === 'mois') { mois = new Date(mois.getFullYear(), mois.getMonth() + Number(b.dataset.id), 1); api.rafraichir(); return true; }
    if (a === 'jour') { api.ouvrir({ date: b.dataset.id }); return true; }
  }
});


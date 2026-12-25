/* BOUA Admin — Véhicules */
import { tr } from './langue.js';
import { esc, fmtDate, fmtMoney, today, plusJours, nombre, arrondi, badge, bouton, table, openModal } from './outils.js';
import { donnees } from '../cloud.js';
import { creerModule } from './crud.js';

const alpha = (a, b) => String(a.nom || '').localeCompare(String(b.nom || ''), 'fr');
const lib = (l, v) => (l.find((x) => x[0] === v) || [v, v || '—'])[1];

/* ---------- Véhicules ---------- */
const GENRE_V = [['camion', 'Camion'], ['tracteur', 'Tracteur routier'], ['remorque', 'Remorque'], ['fourgon', 'Fourgon'], ['voiture', 'Voiture'], ['autre', 'Autre']];
const ECHEANCES = [['itv', 'ITV / Contrôle technique'], ['assurance', 'Assurance'], ['tachygraphe', 'Tachygraphe'], ['entretien', 'Prochain entretien'], ['licence', 'Carte de transport']];
export const echeancesVehicule = (v) => v.statut === 'vendu' ? [] : ECHEANCES.filter(([k]) => v[k] && v[k] <= plusJours(today(), 30)).map(([k, l]) => ({ l, date: v[k], passe: v[k] < today() }));
export const vehicules = creerModule({
  col: 'vehicules', titre: 'Véhicules', singulier: 'véhicule', icone: '🚚', vide: 'Aucun véhicule.',
  nom: (r) => r.nom, tri: alpha, texte: (r) => [r.nom, r.plaque, r.marque, r.conducteur].join(' '),
  filtre: { tous: 'Tous les véhicules', test: (r, v) => v === 'alerte' ? echeancesVehicule(r).length > 0 : r.genre === v, options: [...GENRE_V, ['alerte', 'Échéance proche ou dépassée']] },
  champs: [
    { n: 'nom', l: 'Nom', req: true },
    { n: 'plaque', l: 'Immatriculation', max: 20 },
    { n: 'genre', l: 'Type', t: 'select', options: GENRE_V },
    { n: 'marque', l: 'Marque et modèle' },
    { n: 'conducteur', l: 'Conducteur habituel' },
    { n: 'km', l: 'Kilométrage', t: 'number', step: '1', min: 0, def: 0 },
    ...ECHEANCES.map(([n, l]) => ({ n, l, t: 'date' })),
    { n: 'statut', l: 'Statut', t: 'select', options: [['actif', 'En service'], ['garage', 'Au garage'], ['vendu', 'Vendu']] },
    { n: 'notes', l: 'Notes', t: 'textarea', large: true }
  ],
  colonnes: [
    { label: 'Véhicule', render: (r) => `<strong>${esc(r.nom)}</strong>${r.plaque ? `<br><small>${esc(r.plaque)}</small>` : ''}` },
    { label: 'Type', render: (r) => esc(tr(lib(GENRE_V, r.genre))) },
    { label: 'Kilométrage', render: (r) => `${nombre(r.km).toLocaleString('fr-FR')} km` },
    { label: 'Échéances', render: (r) => echeancesVehicule(r).map((e) => badge(`${tr(e.l)} : ${fmtDate(e.date)}`, e.passe ? 'danger' : 'warn')).join(' ') || badge('À jour', 'success') },
    { label: 'Statut', render: (r) => badge({ garage: 'Au garage', vendu: 'Vendu' }[r.statut] || 'En service', r.statut === 'garage' ? 'warn' : 'info') }
  ],
  actions: (r) => bouton('dossier', r.id, '📂', 'Voir les dépenses du véhicule'),
  faire(a, r) {
    if (a !== 'dossier') return false;
    const d = donnees.depenses.filter((x) => x.vehicule === r.id).sort((x, y) => (y.date || '').localeCompare(x.date || ''));
    const an = today().slice(0, 4);
    const som = (l) => fmtMoney(l.reduce((s, x) => s + nombre(x.montant), 0));
    openModal(`<h2 class="modal-titre">🚚 ${esc(r.nom)} ${esc(r.plaque)}</h2>
      ${ECHEANCES.filter(([k]) => r[k]).map(([k, l]) => `<p>${esc(tr(l))} : <strong>${fmtDate(r[k])}</strong></p>`).join('')}
      <p class="resume">${tr('Carburant')} ${an} : <strong>${som(donnees.carburant.filter((x) => x.vehicule === r.id && (x.date || '').startsWith(an)))}</strong> · ${tr('Voyages')} ${an} : <strong>${donnees.voyages.filter((x) => x.vehicule === r.id && (x.date || '').startsWith(an)).length}</strong></p>
      <p class="resume">${tr('Dépenses')} ${an} : <strong>${som(d.filter((x) => (x.date || '').startsWith(an)))}</strong> · ${tr('Total')} : <strong>${som(d)}</strong></p>
      ${table(d, [{ label: 'Date', render: (x) => fmtDate(x.date) }, { label: 'Libellé', render: (x) => esc(x.libelle) }, { label: 'Catégorie', render: (x) => esc(tr(x.categorie)) }, { label: 'Montant', render: (x) => fmtMoney(x.montant) }], 'Choisissez ce véhicule dans vos dépenses pour les voir ici.')}`, { large: true });
    return true;
  },
  csv: [['Nom', (r) => r.nom], ['Immatriculation', (r) => r.plaque], ['Type', (r) => tr(lib(GENRE_V, r.genre))], ['Marque et modèle', (r) => r.marque], ['Conducteur habituel', (r) => r.conducteur], ['Kilométrage', (r) => r.km], ...ECHEANCES.map(([k, l]) => [l, (r) => r[k]])]
});


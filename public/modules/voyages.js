/* BOUA Admin — Voyages : départ, arrivée, heures et kilomètres */
import { tr } from './langue.js';
import { esc, fmtDate, fmtMoney, today, nombre, badge, bouton, toast } from './outils.js';
import { donnees, enregistrer, majKm, peutModifier, peutVoir } from '../cloud.js';
import { creerModule, formulaire, ouvrirFichier } from './crud.js';
import { personnes } from './travail.js';
import { editerDeca, chargeurs } from './deca.js';
import { editerCout, celluleGain, coutDe, calcul } from './couts.js';
import { voirCarte } from './carte.js';

const heure = () => new Date().toTimeString().slice(0, 5);
const instant = (d, h) => (d && h ? new Date(`${d}T${h}`).getTime() : NaN);
export const dureeVoyage = (v) => { const m = (instant(v.finDate, v.finHeure) - instant(v.date, v.heure)) / 60000; return Number.isFinite(m) && m >= 0 ? Math.round(m) : 0; };
export const kmVoyage = (v) => (nombre(v.kmFin) > 0 ? Math.max(0, nombre(v.kmFin) - nombre(v.kmDebut)) : 0);
const enHeures = (m) => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
const fini = (v) => !!(v.finDate && v.finHeure);
const vehicule = (id) => donnees.vehicules.find((x) => x.id === id);
const nomVehicule = (v) => vehicule(v.vehicule)?.plaque || vehicule(v.vehicule)?.nom || v.plaque || '—';
const derniersKm = (id) => Math.max(nombre(vehicule(id)?.km), ...donnees.voyages.filter((x) => x.vehicule === id).map((x) => nombre(x.kmFin)), 0);

const cVehicule = { n: 'vehicule', l: 'Véhicule', t: 'select', brut: true, options: () => [['', '—'], ...donnees.vehicules.map((x) => [x.id, `${x.nom}${x.plaque ? ` (${x.plaque})` : ''}`])] };
const cConducteur = { n: 'conducteur', l: 'Conducteur', req: true, def: () => personnes()[0][0] };
const cChargeur = { n: 'chargeur', l: 'Client ou chargeur', max: 200 };
const cFeuille = { n: 'feuille', l: 'Feuille de route (scanner, photo ou PDF)', t: 'file', accept: 'image/*,application/pdf', large: true };
const chargeurDe = (r) => r.chargeur || '';
// Un employé ne choisit que parmi ce qu'il a le droit de voir ; le reste est conservé tel quel
const depart = () => [
  cConducteur, ...(peutVoir('vehicules') ? [cVehicule] : []),
  { n: 'origine', l: 'Lieu de départ', req: true }, { n: 'destination', l: 'Lieu d’arrivée', req: true },
  { n: 'date', l: 'Date de départ', t: 'date', req: true, def: today }, { n: 'heure', l: 'Heure de départ', t: 'time', req: true, def: heure },
  { n: 'kmDebut', l: 'Kilomètres au départ', t: 'number', step: '1', min: 0, req: true, def: 0 }, cChargeur, cFeuille
];
const arrivee = [
  { n: 'finDate', l: 'Date d’arrivée', t: 'date' }, { n: 'finHeure', l: 'Heure d’arrivée', t: 'time' },
  { n: 'kmFin', l: 'Kilomètres à l’arrivée', t: 'number', step: '1', min: 0, def: 0 }
];
const notes = { n: 'notes', l: 'Observations', t: 'textarea', large: true };
function verifier(v) {
  if (!!v.finDate !== !!v.finHeure) return 'Indiquez la date et l’heure d’arrivée.';
  if (fini(v) && instant(v.finDate, v.finHeure) < instant(v.date, v.heure)) return 'L’arrivée doit être après le départ.';
  if (nombre(v.kmFin) > 0 && nombre(v.kmFin) < nombre(v.kmDebut)) return 'Les kilomètres à l’arrivée doivent être plus grands qu’au départ.';
}
// Le compteur du véhicule suit le dernier voyage
function suivreKm(v) { const x = vehicule(v.vehicule); if (x && nombre(v.kmFin) > nombre(x.km)) majKm(x.id, nombre(v.kmFin)); }

function commencer() {
  const moi = personnes()[0][0];
  const dernier = [...donnees.voyages].sort((a, b) => (b.date + b.heure).localeCompare(a.date + a.heure)).find((x) => x.conducteur === moi) || {};
  formulaire({ titre: tr('Commencer un voyage'), champs: depart(), valeur: { conducteur: moi, vehicule: dernier.vehicule || (donnees.vehicules.length === 1 ? donnees.vehicules[0].id : ''), kmDebut: derniersKm(dernier.vehicule || (donnees.vehicules.length === 1 ? donnees.vehicules[0].id : '')) || '', origine: dernier.destination || '' }, dossier: 'voyages', valider: verifier,
    surEnvoi(v) { enregistrer('voyages', { ...v, plaque: vehicule(v.vehicule)?.plaque || '', finDate: '', finHeure: '', kmFin: 0, notes: '', creeLe: new Date().toISOString() }); toast('Bon voyage ! Touchez « Terminer » à l’arrivée.', 'success', 6000); } });
  const s = document.getElementById('f-vehicule');
  if (s) s.onchange = () => { document.getElementById('f-kmDebut').value = derniersKm(s.value) || ''; };
}
function terminer(r) {
  formulaire({ titre: `${tr('Terminer le voyage')} : ${r.origine} → ${r.destination}`, champs: [...arrivee.map((c) => ({ ...c, req: true })), cFeuille, notes], valeur: { ...r, finDate: today(), finHeure: heure(), kmFin: '' }, dossier: 'voyages',
    valider: (v) => (nombre(v.kmFin) > 0 ? verifier(v) : 'Écrivez les kilomètres à l’arrivée.'),
    surEnvoi(v) { enregistrer('voyages', v); suivreKm(v); toast(`${kmVoyage(v)} km · ${enHeures(dureeVoyage(v))}`, 'success', 6000); } });
}
function versDeca(r) {
  const c = chargeurs().find((x) => x.cargador.toLowerCase() === chargeurDe(r).toLowerCase()); const x = vehicule(r.vehicule);
  editerDeca({ date: r.date, cargador: c?.cargador || chargeurDe(r), cargadorNif: c?.cargadorNif || '', cargadorDom: c?.cargadorDom || '', matricula: x?.genre === 'remorque' ? '' : x?.plaque || r.plaque || '', conductor: r.conducteur, envios: [{ origen: r.origine, destino: r.destination }], voyage: r.id });
}

export const voyages = creerModule({
  col: 'voyages', titre: 'Voyages', singulier: 'voyage', icone: '🛣️', vide: 'Aucun voyage. Touchez « Commencer un voyage » au départ.',
  nom: (r) => `${r.origine} → ${r.destination}`, tri: (a, b) => fini(a) - fini(b) || (b.date + b.heure).localeCompare(a.date + a.heure),
  texte: (r) => [`${r.origine} → ${r.destination}`, r.conducteur, nomVehicule(r), chargeurDe(r), r.date].join(' '),
  filtre: { tous: 'Tous les voyages', test: (r, v) => (v === 'mois' ? (r.date || '').startsWith(today().slice(0, 7)) : fini(r) === (v === 'fini')), options: [['cours', 'En cours'], ['fini', 'Terminés'], ['mois', 'Ce mois-ci']] },
  get champs() { return [...depart(), ...arrivee, notes]; }, valider: verifier,
  avantEnvoi: (v) => { suivreKm(v); return { ...v, plaque: vehicule(v.vehicule)?.plaque || v.plaque || '' }; },
  boutons: `<button type="button" class="btn-secondary btn-sm" data-do="carte">🗺️ ${tr('Voir la carte')}</button><button type="button" class="btn-secondary btn-sm" data-do="ajouter">➕ ${tr('Voyage passé')}</button><button type="button" class="btn-primary btn-sm" data-do="commencer">▶️ ${tr('Commencer un voyage')}</button>`,
  haut() {
    const m = donnees.voyages.filter((v) => (v.date || '').startsWith(today().slice(0, 7)) && fini(v));
    const gains = peutVoir('couts') ? m.filter(coutDe) : [];
    return `<p class="resume">${tr('Ce mois-ci :')} <strong>${m.length}</strong> ${tr('voyages')} · <bdi><strong>${m.reduce((s, v) => s + kmVoyage(v), 0).toLocaleString('fr-FR')} km</strong></bdi> · <bdi><strong>${enHeures(m.reduce((s, v) => s + dureeVoyage(v), 0))}</strong></bdi>${gains.length ? ` · ${tr('Gain')} <strong>${fmtMoney(gains.reduce((s, v) => s + calcul(coutDe(v), kmVoyage(v)).gain, 0))}</strong>` : ''}</p>`;
  },
  get colonnes() { return [
    { label: 'Trajet', render: (r) => `<strong>${esc(r.origine)} → ${esc(r.destination)}</strong><br><small>${esc(r.conducteur)} · ${esc(nomVehicule(r))}${chargeurDe(r) ? ` · ${esc(chargeurDe(r))}` : ''}</small>` },
    { label: 'Départ', render: (r) => `${fmtDate(r.date)}<br><bdi>${esc(r.heure)}</bdi>` },
    { label: 'Arrivée', render: (r) => (fini(r) ? `${fmtDate(r.finDate)}<br><bdi>${esc(r.finHeure)}</bdi>` : badge('En cours', 'info')) },
    { label: 'Durée', render: (r) => (fini(r) ? enHeures(dureeVoyage(r)) : '—') },
    { label: 'Km', render: (r) => (kmVoyage(r) ? `<strong>${kmVoyage(r).toLocaleString('fr-FR')}</strong><br><small>${nombre(r.kmDebut)} → ${nombre(r.kmFin)}</small>` : `<small>${nombre(r.kmDebut)} →</small>`) },
    ...(peutVoir('couts') ? [{ label: 'Gain', render: (r) => celluleGain(r, kmVoyage(r)) }] : [])
  ]; },
  actions: (r) => (peutModifier('couts') ? bouton('cout', r.id, '💶', 'Prix et gain') : '') + bouton('carteUn', r.id, '🗺️', 'Voir sur la carte') + (r.feuille ? bouton('feuille', r.id, '🗂️', 'Voir la feuille de route') : '') + (fini(r) ? '' : bouton('terminer', r.id, '⏹️', 'Terminer le voyage')) + (peutModifier('deca') && peutVoir('deca') ? bouton('deca', r.id, '📄', 'Créer le DeCA de ce voyage') : ''),
  faire(a, r) {
    const actions = { commencer, terminer: () => terminer(r), deca: () => versDeca(r), feuille: () => ouvrirFichier(r.feuille), cout: () => editerCout(r, kmVoyage(r)), carteUn: () => voirCarte(r, kmVoyage), carte: () => { location.hash = '#/carte'; } };
    if (!actions[a]) return false;
    actions[a](); return true;
  },
  csv: [['Date de départ', (r) => r.date], ['Heure de départ', (r) => r.heure], ['Date d’arrivée', (r) => r.finDate], ['Heure d’arrivée', (r) => r.finHeure], ['Lieu de départ', (r) => r.origine], ['Lieu d’arrivée', (r) => r.destination], ['Conducteur', (r) => r.conducteur], ['Véhicule', nomVehicule],
    ['Client ou chargeur', chargeurDe], ['Kilomètres au départ', (r) => nombre(r.kmDebut)], ['Kilomètres à l’arrivée', (r) => nombre(r.kmFin)], ['Km', kmVoyage], ['Heures', (r) => Math.round(dureeVoyage(r) / 0.6) / 100], ['Observations', (r) => r.notes],
    ['Prix du voyage', (r) => (peutVoir('couts') && coutDe(r)?.prix) || ''], ['Gain', (r) => (peutVoir('couts') && coutDe(r) ? calcul(coutDe(r), kmVoyage(r)).gain : '')]]
});

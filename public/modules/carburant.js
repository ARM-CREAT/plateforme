/* BOUA Admin — Carburant : pleins, ticket scanné, consommation par véhicule */
import { tr } from './langue.js';
import { esc, fmtDate, fmtMoney, today, nombre, arrondi, badge, bouton } from './outils.js';
import { donnees, enregistrer, mettreCorbeille, majKm, peutModifier, peutVoir, estProprietaire, nomEmploye, utilisateur } from '../cloud.js';
import { creerModule, ouvrirFichier, ouvrirAvec } from './crud.js';

const vehicule = (id) => donnees.vehicules.find((x) => x.id === id);
const nomVehicule = (r) => vehicule(r.vehicule)?.plaque || vehicule(r.vehicule)?.nom || r.plaque || '—';
const PRODUITS = [['gasoil', 'Gasoil'], ['adblue', 'AdBlue'], ['essence', 'Essence'], ['autre', 'Autre']];
const PAIEMENTS = [['Carte carburant', 'Carte carburant'], ['Carte', 'Carte bancaire'], ['Espèces', 'Espèces'], ['Autre', 'Autre']];
const lib = (l, v) => (l.find((x) => x[0] === v) || [v, v || '—'])[1];
const moi = () => (estProprietaire() ? utilisateur()?.displayName || utilisateur()?.email || '' : nomEmploye());

// Consommation : litres de gasoil depuis le plein complet précédent ÷ kilomètres parcourus
export function consommation(r) {
  if (r.produit !== 'gasoil' || r.plein !== 'oui' || !nombre(r.km)) return null;
  const l = donnees.carburant.filter((x) => x.vehicule === r.vehicule && x.produit === 'gasoil' && nombre(x.km)).sort((a, b) => nombre(a.km) - nombre(b.km));
  const i = l.findIndex((x) => x.id === r.id); if (i < 1) return null;
  let j = i - 1; let litres = nombre(r.litres);
  while (j >= 0 && l[j].plein !== 'oui') { litres += nombre(l[j].litres); j--; }
  if (j < 0) return null;
  const km = nombre(r.km) - nombre(l[j].km);
  return km > 0 ? arrondi((litres / km) * 100) : null;
}
const champs = () => [
  { n: 'date', l: 'Date', t: 'date', req: true, def: today },
  { n: 'heure', l: 'Heure', t: 'time', def: () => new Date().toTimeString().slice(0, 5) },
  ...(peutVoir('vehicules') ? [{ n: 'vehicule', l: 'Véhicule', t: 'select', brut: true, options: () => [['', '—'], ...donnees.vehicules.filter((x) => x.genre !== 'remorque').map((x) => [x.id, `${x.nom}${x.plaque ? ` (${x.plaque})` : ''}`])] }] : []),
  { n: 'conducteur', l: 'Conducteur', def: moi },
  { n: 'produit', l: 'Produit', t: 'select', options: PRODUITS, def: 'gasoil' },
  { n: 'litres', l: 'Litres', t: 'number', min: 0, req: true, def: '' },
  { n: 'montant', l: 'Montant TTC', t: 'number', min: 0, req: true, def: '' },
  { n: 'tva', l: 'TVA / IVA (%)', t: 'number', min: 0, maxi: 100, def: () => donnees.entreprise.tva },
  { n: 'km', l: 'Kilomètres au compteur', t: 'number', step: '1', min: 0, def: '' },
  { n: 'plein', l: 'Plein complet ?', t: 'select', options: [['oui', 'Oui, réservoir plein'], ['non', 'Non, plein partiel']], def: 'oui' },
  { n: 'station', l: 'Station-service' },
  { n: 'lieu', l: 'Ville ou pays' },
  { n: 'paiement', l: 'Moyen de paiement', t: 'select', options: PAIEMENTS, def: 'Carte carburant' },
  ...(peutModifier('depenses') ? [{ n: 'compter', l: 'Ajouter aussi aux dépenses', t: 'select', options: [['oui', 'Oui'], ['non', 'Non']], def: 'oui' }] : []),
  { n: 'ticket', l: 'Ticket (scanner, photo ou PDF)', t: 'file', accept: 'image/*,application/pdf', large: true },
  { n: 'notes', l: 'Notes', t: 'textarea', large: true, rows: 2 }
];
// Le plein compte aussi dans les dépenses (sans recopier le ticket, gardé ici)
function relier(v) {
  const x = vehicule(v.vehicule);
  if (x && nombre(v.km) > nombre(x.km)) majKm(x.id, nombre(v.km));
  if (!peutModifier('depenses')) return v;
  const d = v.depense && donnees.depenses.find((y) => y.id === v.depense);
  if (v.compter !== 'oui') { if (d) mettreCorbeille('depenses', d); return { ...v, depense: '' }; }
  const libelle = `${tr(lib(PRODUITS, v.produit))} ${nombre(v.litres)} L${v.station ? ` — ${v.station}` : ''}`;
  const id = enregistrer('depenses', { ...(d || { creeLe: new Date().toISOString() }), ...(d ? { id: d.id } : {}), libelle, date: v.date, montant: nombre(v.montant), tva: nombre(v.tva), categorie: 'Carburant', fournisseur: v.station || '', paiement: v.paiement === 'Carte carburant' ? 'Carte' : v.paiement, vehicule: v.vehicule || '', carburant: true }, { silencieux: true });
  return { ...v, depense: id };
}
export const carburant = creerModule({
  col: 'carburant', titre: 'Carburant', singulier: 'plein', icone: '⛽', vide: 'Aucun plein. Touchez « Ajouter » à la station et scannez le ticket.',
  nom: (r) => `${nombre(r.litres)} L · ${nomVehicule(r)}`, tri: (a, b) => ((b.date || '') + (b.heure || '')).localeCompare((a.date || '') + (a.heure || '')),
  texte: (r) => [r.station, r.lieu, r.conducteur, nomVehicule(r), r.date, r.produit].join(' '),
  filtre: { tous: 'Tous les pleins', test: (r, v) => (v === 'mois' ? (r.date || '').startsWith(today().slice(0, 7)) : v.startsWith('v:') ? r.vehicule === v.slice(2) : r.produit === v), get options() { return [['mois', 'Ce mois-ci'], ...PRODUITS, ...donnees.vehicules.filter((x) => x.genre !== 'remorque').map((x) => [`v:${x.id}`, x.plaque || x.nom, true])]; } },
  get champs() { return champs(); },
  valider: (v) => (v.litres > 0 && v.montant > 0 ? '' : 'Indiquez les litres et le montant.'),
  avantEnvoi: (v) => relier({ ...v, plaque: vehicule(v.vehicule)?.plaque || v.plaque || '' }),
  boutons: `<button type="button" class="btn-secondary btn-sm" data-do="scanTicket">📄 ${tr('Scanner un ticket')}</button><button type="button" class="btn-secondary btn-sm" data-do="photoTicket">📷 ${tr('Photo')}</button><button type="button" class="btn-primary btn-sm" data-do="ajouter">${tr('➕ Ajouter')}</button>`,
  haut() {
    const m = donnees.carburant.filter((r) => (r.date || '').startsWith(today().slice(0, 7)));
    const g = m.filter((r) => r.produit === 'gasoil'); const L = g.reduce((s, r) => s + nombre(r.litres), 0);
    const c = donnees.carburant.map(consommation).filter((x) => x);
    return `<p class="resume">${tr('Ce mois-ci :')} <bdi><strong>${arrondi(L).toLocaleString('fr-FR')} L</strong></bdi> ${tr('de gasoil')} · <strong>${fmtMoney(m.reduce((s, r) => s + nombre(r.montant), 0))}</strong>${L ? ` · <bdi>${fmtMoney(g.reduce((s, r) => s + nombre(r.montant), 0) / L)} / L</bdi>` : ''}${c.length ? ` · ${tr('Consommation moyenne')} <bdi><strong>${arrondi(c.reduce((s, x) => s + x, 0) / c.length)} L/100 km</strong></bdi>` : ''}</p>`;
  },
  colonnes: [
    { label: 'Date', render: (r) => `${fmtDate(r.date)}${r.heure ? `<br><small><bdi>${esc(r.heure)}</bdi></small>` : ''}` },
    { label: 'Véhicule', render: (r) => `<strong class="insecable">${esc(nomVehicule(r))}</strong>${r.conducteur ? `<br><small>${esc(r.conducteur)}</small>` : ''}` },
    { label: 'Station', render: (r) => `${esc(r.station || '—')}${r.lieu ? `<br><small>${esc(r.lieu)}</small>` : ''}` },
    { label: 'Litres', render: (r) => `<bdi><strong>${nombre(r.litres).toLocaleString('fr-FR')} L</strong></bdi><br><small>${esc(tr(lib(PRODUITS, r.produit)))}${r.plein === 'non' ? ` · ${tr('partiel')}` : ''}</small>` },
    { label: 'Montant', render: (r) => `<strong>${fmtMoney(r.montant)}</strong>${nombre(r.litres) ? `<br><small><bdi>${fmtMoney(nombre(r.montant) / nombre(r.litres))} / L</bdi></small>` : ''}` },
    { label: 'Km', render: (r) => (nombre(r.km) ? `<bdi>${nombre(r.km).toLocaleString('fr-FR')}</bdi>${consommation(r) ? `<br><small><bdi>${consommation(r)} L/100</bdi></small>` : ''}` : '—') }
  ],
  actions: (r) => (r.ticket ? bouton('fichier', r.id, '🧾', 'Voir le ticket') : badge('Sans ticket', 'warn')),
  faire(a, r, api) {
    if (a === 'fichier') { ouvrirFichier(r.ticket); return true; }
    if (a === 'scanTicket' || a === 'photoTicket') { ouvrirAvec(api, 'ticket', a === 'photoTicket'); return true; }
    if (a === 'supprimer' && r) {
      if (api.effacer(r) && r.depense && peutModifier('depenses')) { const d = donnees.depenses.find((y) => y.id === r.depense); if (d) mettreCorbeille('depenses', d); }
      return true;
    }
    return false;
  },
  csv: [['Date', (r) => r.date], ['Heure', (r) => r.heure], ['Véhicule', nomVehicule], ['Conducteur', (r) => r.conducteur], ['Produit', (r) => tr(lib(PRODUITS, r.produit))], ['Litres', (r) => nombre(r.litres)], ['Montant TTC', (r) => nombre(r.montant)], ['Prix / L', (r) => (nombre(r.litres) ? arrondi(nombre(r.montant) / nombre(r.litres)) : '')], ['Kilomètres', (r) => nombre(r.km) || ''], ['L/100 km', (r) => consommation(r) || ''], ['Station', (r) => r.station], ['Lieu', (r) => r.lieu], ['Paiement', (r) => r.paiement]]
});

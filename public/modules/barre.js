/* BOUA Admin — Recherche globale et notifications */
import { tr } from './langue.js';
import { $, esc, fmtDate, fmtMoney, today, plusJours, openModal, closeModal } from './outils.js';
import { donnees, peutVoir } from '../cloud.js';
import { echeancesVehicule } from './ressources.js';
import { factureEnRetard, totaux } from './factures.js';

const SOURCES = [
  ['factures', '🧾', (r) => `${r.numero || tr('Brouillon')} ${r.client?.nom || ''}`, (r) => [fmtMoney(totaux(r).net)]],
  ['depenses', '💳', (r) => r.libelle, (r) => [r.fournisseur, fmtDate(r.date)]],
  ['voyages', '🛣️', (r) => `${r.origine} → ${r.destination}`, (r) => [r.conducteur, fmtDate(r.date)]], ['deca', '📄', (r) => r.numero || tr('Brouillon'), (r) => [r.cargador, ...(r.envios || []).flatMap((e) => [e.origen, e.destino]), r.matricula]],
  ['agenda', '📅', (r) => r.titre, (r) => [fmtDate(r.date), r.lieu]],
  ['demandes', '📥', (r) => r.nom, (r) => [(r.message || '').slice(0, 60)]],
  ['documents', '📁', (r) => r.titre, (r) => [r.fichier?.nom]], ['medias', '📷', (r) => r.nom, (r) => [r.album]],
  ['vehicules', '🚚', (r) => r.nom, (r) => [r.plaque, r.conducteur]], ['carburant', '⛽', (r) => `${r.litres} L ${r.station || ''}`, (r) => [r.plaque, fmtDate(r.date), r.lieu]]
];
export function rechercheGlobale(aller) {
  const carte = openModal(`<h2 class="modal-titre">🔎 ${tr('Rechercher partout')}</h2><input type="search" id="q-tout" class="input" aria-label="${tr('Rechercher partout')}" placeholder="${tr('Client, facture, note, document…')}"><div id="res-tout" class="resultats"></div>`);
  const res = $('#res-tout', carte);
  $('#q-tout', carte).oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    if (q.length < 2) { res.innerHTML = ''; return; }
    const l = SOURCES.filter((s) => peutVoir(s[0])).flatMap(([m, i, nom, plus]) => donnees[m].filter((r) => [nom(r), ...plus(r)].join(' ').toLowerCase().includes(q)).slice(0, 5)
      .map((r) => `<button type="button" data-m="${m}" data-q="${esc(m === 'factures' ? r.numero || r.client?.nom : nom(r))}"><span>${i}</span><span><strong>${esc(nom(r))}</strong><small>${esc(plus(r).filter(Boolean).join(' · '))}</small></span></button>`));
    res.innerHTML = l.join('') || `<p class="aide sans">${tr('Aucun résultat.')}</p>`;
  };
  res.onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { closeModal(); aller(b.dataset.m, null, b.dataset.q); } };
}
export function alertes() {
  const j = today(); const bientot = plusJours(j, 30);
  const a = [];
  const n = (l, m, i, texte, grave) => { if (l.length) a.push({ m, i, texte: tr(texte, { n: l.length }), grave }); };
  n(donnees.demandes.filter((d) => d.statut === 'nouvelle'), 'demandes', '📥', '{n} nouvelle(s) demande(s)', 1);
  n(donnees.factures.filter(factureEnRetard), 'factures', '🧾', '{n} facture(s) en retard de paiement', 1);
  n(donnees.agenda.filter((r) => r.date === j), 'agenda', '📅', '{n} rendez-vous aujourd’hui');
  n(donnees.documents.filter((d) => d.expire && d.expire < j), 'documents', '📁', '{n} document(s) expiré(s)', 1);
  n(donnees.documents.filter((d) => d.expire && d.expire >= j && d.expire <= bientot), 'documents', '📁', '{n} document(s) expirent dans les 30 jours');
  n(donnees.pointages.filter((p) => !p.fin && p.date < j), 'pointages', '⏱️', '{n} pointage(s) non terminé(s)');
  n(donnees.vehicules.filter((v) => echeancesVehicule(v).length), 'vehicules', '🚚', '{n} véhicule(s) avec une échéance proche ou dépassée', 1);
  return a;
}
export function voirAlertes() {
  const l = alertes();
  openModal(`<h2 class="modal-titre">🔔 ${tr('Notifications')}</h2><div class="resultats">${l.map((a) => `<a href="#/${a.m}" class="${a.grave ? 'grave' : ''}"><span>${a.i}</span><strong>${esc(a.texte)}</strong></a>`).join('') || `<p class="aide sans">${tr('Rien à signaler. Tout est à jour.')}</p>`}</div>`);
}

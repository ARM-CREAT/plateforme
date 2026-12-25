/* BOUA Admin — Tableau de bord */
import { tr, locale } from './langue.js';
import { $, $$, esc, ico, fmtMoney, fmtDate, today, isoDate, arrondi, nombre, table } from './outils.js';
import { donnees, peutVoir, peutModifier, estProprietaire, utilisateur, nomEmploye } from '../cloud.js';
import { totaux, factureEnRetard } from './factures.js';
import { kmVoyage } from './voyages.js';
import { alertes } from './barre.js';
import { ouvrirBilan, peutBilan } from './bilan.js';

const RAPIDES = [['voyages', 'commencer', 'route', 'Commencer un voyage'], ['carburant', 'scanTicket', 'scan-line', 'Scanner un ticket'], ['carburant', 'ajouter', 'fuel', 'Plein de carburant'], ['deca', 'ajouter', 'file-check-2', 'Nouveau DeCA'],
  ['factures', 'facture', 'receipt-text', 'Nouvelle facture'], ['depenses', 'ajouter', 'wallet', 'Nouvelle dépense'], ['documents', 'scanDoc', 'file-text', 'Scanner un document'], ['medias', 'camera', 'camera', 'Photo ou vidéo'], ['pointages', '', 'timer', 'Pointer mes heures']];
export const rapidesHtml = () => `<div class="rapides">${RAPIDES.filter((x) => peutModifier(x[0]))
  .map(([m, f, i, l]) => `<button type="button" data-action="aller" data-vers="${m}" data-faire="${f}">${ico(i)}<span>${tr(l)}</span></button>`).join('')}</div>`;

/* ---------- Graphiques en barres (une seule échelle par graphique) ---------- */
const joli = (m) => { const p = 10 ** Math.floor(Math.log10(m || 1)); return [1, 2, 3, 4, 6, 8, 10].map((k) => k * p).find((k) => k >= m) || 1; };
const court = (n) => nombre(n).toLocaleString(locale, { notation: 'compact', maximumFractionDigits: 1 });
function graphe({ titre, mois, series, fmt, large }) {
  const max = joli(Math.max(0, ...series.flatMap((s) => s.v)));
  const vide = series.every((s) => s.v.every((x) => !x));
  const dernier = series.length === 1 ? `<p class="gr-chiffre">${fmt(series[0].v.at(-1))} <small>${tr('ce mois-ci')}</small></p>` : `<p class="legende">${series.map((s) => `<span><i class="${s.c}"></i>${tr(s.l)}</span>`).join('')}</p>`;
  return `<section class="gr ${large ? 'gr-large' : ''}"><h3>${tr(titre)}</h3>${dernier}
    ${vide ? `<p class="gr-vide">${tr('Rien à montrer sur les six derniers mois.')}</p>` : `<div class="gr-zone"><div class="gr-lignes" aria-hidden="true">${[1, 0.5, 0].map((k) => `<span style="bottom:${k * 100}%"><b>${court(max * k)}</b></span>`).join('')}</div>
      <div class="gr-barres">${mois.map((m, i) => `<div class="gr-mois" tabindex="0" role="img" aria-label="${esc(m.long)} : ${esc(series.map((s) => `${tr(s.l)} ${fmt(s.v[i])}`).join(', '))}" data-bulle="${esc(`<b>${esc(m.long)}</b>${series.map((s) => `<span><i class="${s.c}"></i>${esc(tr(s.l))} <strong>${fmt(s.v[i])}</strong></span>`).join('')}`)}">
        <div class="gr-paire">${series.map((s) => `<i class="${s.c}" style="height:${s.v[i] > 0 ? Math.max(1, (s.v[i] / max) * 100) : 0}%"></i>`).join('')}</div><span class="gr-nom">${esc(m.nom)}</span></div>`).join('')}</div></div>
    <details class="gr-table"><summary>${tr('Voir les chiffres')}</summary><table><thead><tr><th>${tr('Mois')}</th>${series.map((s) => `<th>${tr(s.l)}</th>`).join('')}</tr></thead><tbody>${mois.map((m, i) => `<tr><td>${esc(m.long)}</td>${series.map((s) => `<td>${fmt(s.v[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`}</section>`;
}
function bulles(z) {
  const b = document.createElement('div'); b.className = 'gr-bulle'; b.hidden = true; z.append(b);
  const voir = (m) => {
    b.innerHTML = m.dataset.bulle; b.hidden = false;
    const r = m.getBoundingClientRect(); const p = z.getBoundingClientRect(); const w = b.offsetWidth;
    b.style.left = `${Math.min(p.width - w, Math.max(0, r.left - p.left + r.width / 2 - w / 2))}px`; b.style.top = `${r.top - p.top - b.offsetHeight - 6}px`;
  };
  $$('.gr-mois', z).forEach((m) => { m.onpointerenter = () => voir(m); m.onfocus = () => voir(m); m.onpointerleave = m.onblur = () => { b.hidden = true; }; });
}

let zone = null; let ouverts = new Set();
const carte = (label, valeur, classe, lien) => !peutVoir(lien) ? '' : `<a class="kpi-card" href="#/${lien}"><div class="label">${label}</div><div class="value ${classe}">${valeur}</div></a>`;
function rafraichir() {
  if (!zone || !zone.isConnected) return;
  ouverts = new Set($$('.gr-table', zone).map((d, i) => (d.open ? i : -1)));
  const annee = today().slice(0, 4);
  const factures = donnees.factures.filter((f) => f.type === 'facture');
  const payees = factures.filter((f) => f.statut === 'payee');
  const jourPaie = (f) => f.datePaiement || f.date || '';
  const somme = (l, f) => arrondi(l.reduce((s, x) => s + f(x), 0));
  const net = (f) => totaux(f).net;
  const encaisse = somme(payees.filter((f) => jourPaie(f).startsWith(annee)), net);
  const dep = somme(donnees.depenses.filter((d) => (d.date || '').startsWith(annee)), (d) => d.montant);
  const attente = somme(factures.filter((f) => f.statut === 'envoyee'), net);
  const retard = factures.filter(factureEnRetard).sort((a, b) => a.echeance.localeCompare(b.echeance));
  const prochains = donnees.agenda.filter((e) => e.date >= today()).sort((a, b) => (a.date + (a.heure || '')).localeCompare(b.date + (b.heure || ''))).slice(0, 5);
  const enRoute = donnees.voyages.filter((v) => !v.finDate).sort((a, b) => (b.date + b.heure).localeCompare(a.date + a.heure)).slice(0, 3);
  const aVoir = alertes();
  const now = new Date();
  const mois = Array.from({ length: 6 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1); return { k: isoDate(d).slice(0, 7), nom: d.toLocaleDateString(locale, { month: 'short' }), long: d.toLocaleDateString(locale, { month: 'long', year: 'numeric' }) }; });
  const par = (l, jour, f) => mois.map((m) => somme(l.filter((x) => jour(x).startsWith(m.k)), f));
  const date = (x) => x.date || '';
  const texteKm = (n) => `\u2066${nombre(n).toLocaleString(locale)} km\u2069`;
  const vide = !factures.length && !donnees.depenses.length && !donnees.voyages.length;
  const prenom = (estProprietaire() ? utilisateur()?.displayName || '' : nomEmploye()).split(' ')[0];

  zone.innerHTML = `
    <div class="bonjour"><div><h2>${prenom ? tr('Bonjour {nom}', { nom: esc(prenom) }) : tr('Bonjour')}</h2><p>${esc(now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }))}</p></div>
      <div class="btn-row">${peutVoir('voyages') ? `<a class="btn-secondary" href="#/carte">${ico('map')} ${tr('Carte des voyages')}</a>` : ''}${peutBilan() ? `<button type="button" class="btn-secondary" data-do="bilan">${ico('chart-column')} ${tr('Bilan du mois')}</button>` : ''}</div></div>
    ${vide && estProprietaire() ? `<div class="accueil"><h2>${tr('Bienvenue 👋')}</h2><p>${tr('Pour bien démarrer :')}</p><ol>
      <li><a class="lien" href="#/parametres">${tr('Complétez les informations de votre entreprise')}</a></li>
      <li><a class="lien" href="#/vehicules">${tr('Ajoutez votre camion')}</a></li>
      <li><a class="lien" href="#/factures">${tr('Créez un devis ou une facture')}</a></li></ol></div>` : ''}
    ${enRoute.map((v) => `<div class="en-route">${ico('truck')}<div><small>${tr('Voyage en cours')}</small><strong><bdi>${esc(v.origine)} → ${esc(v.destination)}</bdi></strong><span><bdi>${esc(v.conducteur)}</bdi> · <bdi>${fmtDate(v.date)}</bdi> <bdi>${esc(v.heure)}</bdi></span></div>
      ${peutModifier('voyages') ? `<button type="button" class="btn-orange" data-action="aller" data-vers="voyages" data-faire="terminer" data-id="${esc(v.id)}">${tr('Terminer')}</button>` : ''}</div>`).join('')}
    ${rapidesHtml()}
    ${aVoir.length ? `<div class="a-voir"><h3>${tr('À vérifier')}</h3>${aVoir.map((a) => `<a href="#/${a.m}" class="${a.grave ? 'grave' : ''}"><span>${esc(a.texte)}</span>${ico('arrow-right')}</a>`).join('')}</div>` : ''}
    <div class="cards-grid">
      ${carte(`${tr('Encaissé')} ${annee}`, fmtMoney(encaisse), '', 'factures')}
      ${carte(`${tr('Dépenses')} ${annee}`, fmtMoney(dep), '', 'depenses')}
      ${!peutVoir('factures') ? '' : carte(`${tr('Résultat')} ${annee}`, fmtMoney(encaisse - dep), encaisse - dep < 0 ? 'warn' : 'ok', 'depenses')}
      ${carte(tr('À encaisser'), fmtMoney(attente), 'hi', 'factures')}
    </div>
    <div class="graphes">
      ${peutVoir('factures') && peutVoir('depenses') ? graphe({ titre: 'Argent encaissé et dépensé', large: true, mois, fmt: fmtMoney, series: [{ l: 'Encaissé', c: 's1', v: par(payees, jourPaie, net) }, { l: 'Dépenses', c: 's2', v: par(donnees.depenses, date, (x) => nombre(x.montant)) }] }) : ''}
      ${peutVoir('carburant') ? graphe({ titre: 'Carburant', mois, fmt: fmtMoney, series: [{ l: 'Carburant', c: 's2', v: par(donnees.carburant, date, (x) => nombre(x.montant)) }] }) : ''}
      ${peutVoir('voyages') ? graphe({ titre: 'Kilomètres parcourus', mois, fmt: texteKm, series: [{ l: 'Kilomètres', c: 's1', v: par(donnees.voyages, date, kmVoyage) }] }) : ''}
    </div>
    ${retard.length ? `<div class="section-head"><h2>${tr('⚠️ Factures en retard')}</h2></div>${table(retard, [
      { label: 'Numéro', render: (r) => esc(r.numero) }, { label: 'Client', render: (r) => esc(r.client?.nom) },
      { label: 'Échéance', render: (r) => fmtDate(r.echeance) }, { label: 'Montant', render: (r) => fmtMoney(net(r)) }])}` : ''}
    ${prochains.length ? `<div class="section-head"><h2>${tr('📅 Prochains rendez-vous')}</h2></div>${table(prochains, [
      { label: 'Date', render: (r) => fmtDate(r.date) + (r.heure ? ' · ' + esc(r.heure) : '') }, { label: 'Titre', render: (r) => esc(r.titre) }, { label: 'Lieu', render: (r) => esc(r.lieu || '—') }])}` : ''}`;
  $$('.gr-table', zone).forEach((d, i) => { d.open = ouverts.has(i); });
  const g = $('.graphes', zone); if (g) bulles(g);
}
export const dashboard = { titre: 'Tableau de bord', rafraichir, rendre(el) { zone = el; el.onclick = (e) => { if (e.target.closest('[data-do=bilan]')) ouvrirBilan(); }; rafraichir(); } };

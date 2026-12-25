/* BOUA Admin — Carte des voyages (Leaflet)
   Les villes viennent d'un fichier du site (donnees-carte/villes.json, GeoNames, CC BY 4.0) : pas de service extérieur.
   Le fond détaillé vient d'OpenStreetMap ; s'il ne répond pas, un fond simple (donnees-carte/pays.json) le remplace. */
import { tr } from './langue.js';
import { $, esc, fmtDate, nombre, today, plusJours, openModal } from './outils.js';
import { donnees, peutModifier } from '../cloud.js';

const cle = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/* ---------- Trouver une ville ---------- */
const PAYS = { espagne: 'ES', espana: 'ES', spain: 'ES', portugal: 'PT', france: 'FR', francia: 'FR', italie: 'IT', italia: 'IT', allemagne: 'DE', alemania: 'DE', germany: 'DE', belgique: 'BE', belgica: 'BE', 'pays bas': 'NL', holanda: 'NL', 'paises bajos': 'NL', suisse: 'CH', suiza: 'CH', luxembourg: 'LU', luxemburgo: 'LU', autriche: 'AT', austria: 'AT', 'royaume uni': 'GB', angleterre: 'GB', 'reino unido': 'GB', inglaterra: 'GB', irlande: 'IE', irlanda: 'IE', pologne: 'PL', polonia: 'PL', maroc: 'MA', marruecos: 'MA', andorre: 'AD', andorra: 'AD', danemark: 'DK', dinamarca: 'DK', suede: 'SE', suecia: 'SE', roumanie: 'RO', rumania: 'RO', hongrie: 'HU', hungria: 'HU', grece: 'GR', grecia: 'GR', tchequie: 'CZ', chequia: 'CZ' };
// Noms français ou espagnols des villes écrites autrement dans le fichier
const AUTRES = { barcelone: 'barcelona', saragosse: 'zaragoza', valence: 'valencia', seville: 'sevilla', cordoue: 'cordoba', grenade: 'granada', cadix: 'cadiz', tolede: 'toledo', salamanque: 'salamanca', leon: 'leon', 'la corogne': 'a coruna', 'la coruna': 'a coruna', coruna: 'a coruna', 'saint sebastien': 'san sebastian', donostia: 'san sebastian', pampelune: 'pamplona', gerone: 'girona', gerona: 'girona', lerida: 'lleida', tarragone: 'tarragona', alicante: 'alicante', carthagene: 'cartagena', vitoria: 'vitoria gasteiz', lisbonne: 'lisbon', lisboa: 'lisbon', oporto: 'porto', londres: 'london', bruxelles: 'brussels', bruselas: 'brussels', anvers: 'antwerpen', amberes: 'antwerpen', gand: 'gent', rome: 'rome', roma: 'rome', milano: 'milan', torino: 'turin', turin: 'turin', genes: 'genoa', genova: 'genoa', venise: 'venice', venezia: 'venice', florence: 'florence', firenze: 'florence', naples: 'naples', napoli: 'naples', geneve: 'geneve', ginebra: 'geneve', munchen: 'munich', koln: 'koln', cologne: 'koln', colonia: 'koln', francfort: 'frankfurt am main', frankfurt: 'frankfurt am main', hambourg: 'hamburg', hamburgo: 'hamburg', berlin: 'berlin', vienne: 'vienna', viena: 'vienna', wien: 'vienna', varsovie: 'warsaw', varsovia: 'warsaw', prague: 'prague', praga: 'prague', copenhague: 'copenhagen', perpinan: 'perpignan', burdeos: 'bordeaux', marsella: 'marseille', tolosa: 'toulouse', estrasburgo: 'strasbourg', 'la haye': 'the hague', bilbo: 'bilbao', tanger: 'tangier', bucarest: 'bucharest', athenes: 'athens', atenas: 'athens' };
// Villes : nom simplifié → [[pays, lat, lon, habitants], …], la plus probable d'abord
let demande = null;
const chargerVilles = () => (demande ||= lireVilles().catch((e) => { demande = null; throw e; }));
async function lireVilles() {
  const r = await fetch('/donnees-carte/villes.json'); if (!r.ok) throw new Error(`villes ${r.status}`);
  const m = new Map();
  for (const [p, l] of Object.entries(await r.json())) for (const x of l.split(';')) {
    const [n, a, b, h] = x.split('|'); const v = [p, Number(a), Number(b), Number(h) * (p === 'ES' ? 8 : 1)];
    for (const k of new Set([cle(n), ...n.split('/').map(cle)])) { if (!m.has(k)) m.set(k, []); m.get(k).push(v); }
  }
  m.forEach((l) => l.sort((x, y) => y[3] - x[3]));
  return m;
}
export function trouver(m, texte) {
  const t = String(texte || '');
  const bouts = t.split(/[,;()/\n]| [-–] /).map((x) => cle(x).replace(/\b[a-z]{0,2}\d{4,5}\b/g, '').trim()).filter(Boolean);
  const pays = bouts.map((b) => PAYS[b]).find(Boolean);
  for (const b of [cle(t), ...bouts]) {
    if (PAYS[b] && bouts.length > 1) continue;
    const l = m.get(b) || m.get(AUTRES[b]); const v = l && (pays ? l.find((x) => x[0] === pays) : l[0]);
    if (v) return [v[1], v[2]];
  }
  // « Yuncos Toledo Espagne » : on essaie les premiers mots
  const mots = cle(t).split(' ').filter((x) => !/\d/.test(x));
  for (let n = Math.min(4, mots.length - 1); n > 0; n--) {
    const b = mots.slice(0, n).join(' '); const l = b.length > 3 && (m.get(b) || m.get(AUTRES[b])); const v = l && (pays ? l.find((x) => x[0] === pays) : l[0]);
    if (v) return [v[1], v[2]];
  }
  return null;
}
/* Très petit lieu absent du fichier : on demande à OpenStreetMap, une fois par seconde au maximum */
const MEMO = 'boua_lieux'; let dernier = 0;
async function demander(nom) {
  let memo = {}; try { memo = JSON.parse(localStorage.getItem(MEMO)) || {}; } catch { /* privé */ }
  const k = cle(nom); if (memo[k]) return memo[k];
  const pause = dernier + 1100 - Date.now(); if (pause > 0) await new Promise((r) => { setTimeout(r, pause); });
  dernier = Date.now();
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&viewbox=-13,60,30,26&q=${encodeURIComponent(nom)}`, { signal: AbortSignal.timeout(6000) });
    const [x] = r.ok ? await r.json() : []; if (!x) return null;
    memo[k] = [Number(x.lat), Number(x.lon)]; try { localStorage.setItem(MEMO, JSON.stringify(memo)); } catch { /* privé */ }
    return memo[k];
  } catch { return null; }
}
/* ---------- Dessin ---------- */
let pret = null;
function charger() {
  pret ||= new Promise((ok, ko) => {
    const rate = () => { pret = null; ko(new Error('leaflet')); };
    const c = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/vendor/leaflet/leaflet.css' });
    const s = Object.assign(document.createElement('script'), { src: '/vendor/leaflet/leaflet.js' });
    const css = new Promise((r) => { c.onload = r; c.onerror = r; });
    s.onload = () => css.then(() => (window.L ? ok(window.L) : rate())); s.onerror = rate;
    document.head.append(c, s);
  });
  return pret;
}
export const itineraire = (v) => `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(v.origine)}&destination=${encodeURIComponent(v.destination)}`;
export const lienCarte = (carte) => () => { if (carte.c) { carte.c.remove(); carte.c = null; } carte.tour = (carte.tour || 0) + 1; };
// h : { c } garde la carte en cours pour pouvoir la fermer
async function dessiner(boite, etat, voyages, km, h) {
  const tour = h.tour = (h.tour || 0) + 1; // un dessin plus récent annule celui-ci
  const L = await charger(); const m = await chargerVilles().catch((e) => { console.warn(e); return new Map(); });
  if (!boite?.isConnected || h.tour !== tour) return;
  if (h.c) h.c.remove();
  const carte = h.c = L.map(boite, { scrollWheelZoom: false }).setView([40.2, -3.8], 5);
  carte.attributionControl.addAttribution('<a href="https://www.geonames.org/" target="_blank" rel="noopener">GeoNames</a>');
  let recues = 0; let secours = false;
  const fond = async () => {
    if (secours || recues || h.c !== carte) return; secours = true;
    try {
      const p = await (await fetch('/donnees-carte/pays.json')).json(); if (h.c !== carte) return;
      tuiles.remove(); L.polygon(p.map((x) => [x]), { color: '#8fa8c0', weight: 1, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(carte).bringToBack();
    } catch (e) { console.warn(e); }
  };
  const tuiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' });
  tuiles.on('tileload', () => { recues++; }).on('tileerror', fond).addTo(carte); setTimeout(fond, 7000);
  new ResizeObserver(() => { if (h.c === carte) carte.invalidateSize(); }).observe(boite);
  const bornes = []; const absents = new Set(); const vu = new Map();
  const lieu = async (n) => { if (!vu.has(n)) vu.set(n, trouver(m, n) || await demander(n)); return vu.get(n); };
  for (const v of voyages) {
    const a = await lieu(v.origine); const b = await lieu(v.destination);
    if (h.c !== carte) return;
    if (!a) absents.add(v.origine); if (!b) absents.add(v.destination);
    const bulle = `<strong>${esc(v.origine)} → ${esc(v.destination)}</strong><br>${fmtDate(v.date)}${km(v) ? ` · ${nombre(km(v))} km` : ''}`;
    if (a && b) L.polyline([a, b], { color: '#1f5f97', weight: 3, opacity: 0.75, dashArray: '8 7' }).bindPopup(bulle).addTo(carte);
    for (const [p, c] of [[a, '#1f5f97'], [b, '#e8730c']]) if (p) { L.circleMarker(p, { radius: 7, color: '#fff', weight: 2, fillColor: c, fillOpacity: 1 }).bindPopup(bulle).addTo(carte); bornes.push(p); }
  }
  if (bornes.length) carte.fitBounds(bornes, { padding: [35, 35], maxZoom: 11 });
  etat(absents.size ? tr('Villes introuvables : {l}. Écrivez aussi le pays, par exemple « Toledo, Espagne ».', { l: [...absents].join(', ') }) : voyages.length ? tr('Bleu : départ. Orange : arrivée.') : '');
}
const NOTE = () => `<p class="aide espace">${tr('Les lignes relient le départ et l’arrivée tout droit : ce n’est pas la route exacte.')}</p>`;
const bouton = (v) => `<a class="btn-primary" href="${esc(itineraire(v))}" target="_blank" rel="noopener">${tr('Ouvrir l’itinéraire dans Google Maps')} ↗</a>`;
const lancer = (z, l, km, h) => {
  const etat = (t) => { const e = $('.carte-etat', z); if (e) e.textContent = t; };
  return dessiner($('.carte', z), etat, l, km, h).catch((e) => { console.error('[Carte]', e); dessin = ''; etat(tr('Carte indisponible. Vérifiez votre connexion internet.')); });
};
// Un seul voyage, dans une fenêtre
export function voirCarte(v, km) {
  const h = {};
  const z = openModal(`<h2 class="modal-titre">${esc(v.origine)} → ${esc(v.destination)}</h2><div class="carte" role="region" aria-label="${tr('Carte des voyages')}"></div><p class="carte-etat aide sans" role="status">${tr('Chargement de la carte…')}</p>${bouton(v)}${NOTE()}`, { large: true, fermeture: lienCarte(h) });
  lancer(z, [v], km, h);
}
/* ---------- Page « Carte » du menu ---------- */
const PERIODES = [['30', 'Derniers 30 jours'], ['mois', 'Ce mois-ci'], ['365', 'Derniers 12 mois'], ['cours', 'En cours']];
let zone = null; let periode = '30'; let choisi = ''; let dessin = ''; const h = {};
const kmDe = (v) => (nombre(v.kmFin) > 0 ? Math.max(0, nombre(v.kmFin) - nombre(v.kmDebut)) : 0);
const liste = () => donnees.voyages.filter((v) => (periode === 'cours' ? !v.finDate : periode === 'mois' ? (v.date || '').startsWith(today().slice(0, 7)) : (v.date || '') >= plusJours(today(), -Number(periode))))
  .sort((a, b) => `${b.date}${b.heure}`.localeCompare(`${a.date}${a.heure}`)).slice(0, 100);
export const carte = {
  titre: 'Carte des voyages',
  rafraichir() {
    if (!zone?.isConnected || !$('.carte', zone)) return;
    const l = liste(); const v = l.find((x) => x.id === choisi);
    const trace = JSON.stringify((v ? [v] : l).map((x) => [x.origine, x.destination, x.date, x.kmFin]));
    $('.carte-liste', zone).innerHTML = l.length ? `${v ? `<button type="button" data-v="">← ${tr('Tous les voyages')}</button>` : ''}${l.map((x) => `<button type="button" data-v="${esc(x.id)}" aria-pressed="${x.id === choisi}"><strong><bdi>${esc(x.origine)} → ${esc(x.destination)}</bdi></strong><small><bdi>${fmtDate(x.date)}</bdi>${kmDe(x) ? ` · <bdi>${kmDe(x)} km</bdi>` : ''}</small></button>`).join('')}`
      : `<p class="aide sans">${tr('Aucun voyage sur cette période.')}</p>${peutModifier('voyages') ? `<button type="button" class="ajout" data-action="aller" data-vers="voyages" data-faire="commencer">${tr('Commencer un voyage')}</button>` : ''}`;
    $('.carte-lien', zone).innerHTML = v ? bouton(v) : '';
    if (trace === dessin) return;
    dessin = trace; lancer(zone, v ? [v] : l, kmDe, h);
  },
  rendre(el) {
    zone = el; choisi = ''; dessin = ''; lienCarte(h)();
    el.innerHTML = `<div class="section-head"><h2>${tr('Carte des voyages')}</h2><select class="input carte-periode" aria-label="${tr('Période')}">${PERIODES.map(([k, l]) => `<option value="${k}" ${k === periode ? 'selected' : ''}>${tr(l)}</option>`).join('')}</select></div>
      <div class="carte-page"><div><div class="carte" role="region" aria-label="${tr('Carte des voyages')}"></div><p class="carte-etat aide sans" role="status">${tr('Chargement de la carte…')}</p><div class="carte-lien"></div>${NOTE()}</div><div class="carte-liste"></div></div>`;
    $('.carte-periode', el).onchange = (e) => { periode = e.target.value; choisi = ''; carte.rafraichir(); };
    el.onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; choisi = b.dataset.v; carte.rafraichir(); if (choisi && innerWidth < 900) $('.carte', zone).scrollIntoView({ block: 'center', behavior: 'smooth' }); };
    carte.rafraichir();
  }
};

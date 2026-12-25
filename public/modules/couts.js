/* BOUA Admin — Prix, coût et gain d'un voyage (tous les montants hors TVA)
   Rangé à part des voyages (collection « couts ») : un chauffeur voit ses voyages, pas les prix. */
import { tr } from './langue.js';
import { $, esc, fmtMoney, nombre, arrondi, toast } from './outils.js';
import { donnees, enregistrer } from '../cloud.js';
import { formulaire } from './crud.js';
import { consommation } from './carburant.js';

export const coutDe = (v) => donnees.couts.find((c) => c.id === v.id);
export function calcul(c, km) {
  const carburant = arrondi(km * nombre(c.conso) / 100 * nombre(c.prixL));
  const total = arrondi(carburant + nombre(c.peages) + nombre(c.autres));
  const gain = arrondi(nombre(c.prix) - total);
  return { prix: nombre(c.prix), carburant, peages: nombre(c.peages), autres: nombre(c.autres), total, gain, parKm: km ? arrondi(gain / km) : 0, sansCarburant: !carburant };
}
// Valeurs proposées : consommation moyenne du véhicule et dernier prix du gasoil, hors TVA
function habitudes(v) {
  const pleins = donnees.carburant.filter((r) => r.produit === 'gasoil' && nombre(r.litres) > 0);
  const moy = pleins.filter((r) => r.vehicule === v.vehicule).map(consommation).filter(Boolean);
  const der = pleins.sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  return {
    conso: moy.length ? arrondi(moy.reduce((s, x) => s + x, 0) / moy.length) : '',
    prixL: der ? Math.round(nombre(der.montant) / nombre(der.litres) / (1 + nombre(der.tva) / 100) * 1000) / 1000 : ''
  };
}
const champs = [
  { n: 'prix', l: 'Prix du voyage (hors TVA)', t: 'number', min: 0, req: true },
  { n: 'peages', l: 'Péages (hors TVA)', t: 'number', min: 0 },
  { n: 'autres', l: 'Autres frais (hors TVA)', t: 'number', min: 0 },
  { n: 'conso', l: 'Consommation (L/100 km)', t: 'number', min: 0, step: '0.1' },
  { n: 'prixL', l: 'Prix du gasoil au litre (hors TVA)', t: 'number', min: 0, step: '0.001' }
];
export const resumeCout = (x) => `<dl class="calcul"><div><dt>${tr('Prix du voyage')}</dt><dd>${fmtMoney(x.prix)}</dd></div>
  <div><dt>${tr('Carburant')}</dt><dd>− ${fmtMoney(x.carburant)}</dd></div><div><dt>${tr('Péages')}</dt><dd>− ${fmtMoney(x.peages)}</dd></div><div><dt>${tr('Autres frais')}</dt><dd>− ${fmtMoney(x.autres)}</dd></div>
  <div class="net ${x.gain < 0 ? 'moins' : 'plus'}"><dt>${tr(x.gain < 0 ? 'Perte' : 'Gain')}</dt><dd>${fmtMoney(x.gain)}</dd></div></dl>
  ${x.sansCarburant ? `<p class="aide sans">${tr('Le carburant n’est pas compté : il manque les kilomètres d’arrivée, la consommation ou le prix du gasoil.')}</p>` : ''}`;
export function editerCout(v, km) {
  const c = coutDe(v);
  formulaire({
    titre: `${tr('Prix et gain')} : ${v.origine} → ${v.destination}`, champs, valeur: c || { id: v.id, ...habitudes(v) }, dossier: 'couts',
    surEnvoi(o) { enregistrer('couts', { ...o, id: v.id, titre: `${v.origine} → ${v.destination}`, date: v.date }); toast('Enregistré', 'success'); }
  });
  const f = $('#form-item'); const z = document.createElement('div'); z.className = 'large'; z.setAttribute('role', 'status');
  $('.form-erreur', f).before(z);
  const maj = () => { z.innerHTML = `<p class="aide sans"><bdi>${km.toLocaleString('fr-FR')} km</bdi></p>${resumeCout(calcul(Object.fromEntries(champs.map((x) => [x.n, f.elements[x.n].value])), km))}`; };
  f.oninput = maj; maj();
}
export const celluleGain = (v, km) => {
  const c = coutDe(v); if (!c) return '—';
  const x = calcul(c, km);
  return `<strong class="${x.gain < 0 ? 'moins' : 'plus'}">${fmtMoney(x.gain)}</strong><br><small>${esc(tr('sur'))} ${fmtMoney(x.prix)}${x.sansCarburant ? ` · ${tr('sans carburant')}` : ''}</small>`;
};

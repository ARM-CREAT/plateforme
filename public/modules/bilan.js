/* BOUA Admin — Bilan du mois en PDF, à remettre au gestor (espagnol ou français) */
import { tr } from './langue.js';
import { $, esc, today, nombre, arrondi, openModal, closeModal, telecharger, versDate } from './outils.js';
import { donnees, peutVoir } from '../cloud.js';
import { totaux } from './document.js';
import { kmVoyage, dureeVoyage } from './voyages.js';
import { coutDe, calcul } from './couts.js';
import { Pdf } from './pdf.js';

const T = {
  es: { loc: 'es-ES', titre: 'RESUMEN MENSUAL', fac: 'Facturas emitidas', num: 'Número', date: 'Fecha', cli: 'Cliente', base: 'Base', iva: 'IVA', ret: 'Retención', tot: 'Total', dep: 'Gastos', con: 'Concepto', cat: 'Categoría', parcat: 'Gastos por categoría', cobro: 'Cobrado en el mes', res: 'Base facturada menos base de gastos', ivadif: 'IVA de facturas menos IVA de gastos', tr: 'Transporte', voy: 'Viajes terminados', km: 'Kilómetros', h: 'Horas de viaje', l: 'Litros de gasóleo', gain: 'Ganancia de los viajes con precio', sin: 'Ninguna en este mes.', justif: 'Gastos sin justificante adjunto', note: 'Documento interno de resumen preparado con BOUA Admin. No sustituye a los libros registro ni a las declaraciones fiscales.', page: 'Página' },
  fr: { loc: 'fr-FR', titre: 'BILAN DU MOIS', fac: 'Factures émises', num: 'Numéro', date: 'Date', cli: 'Client', base: 'HT', iva: 'TVA', ret: 'Retenue', tot: 'Total', dep: 'Dépenses', con: 'Libellé', cat: 'Catégorie', parcat: 'Dépenses par catégorie', cobro: 'Encaissé dans le mois', res: 'HT facturé moins HT des dépenses', ivadif: 'TVA des factures moins TVA des dépenses', tr: 'Transport', voy: 'Voyages terminés', km: 'Kilomètres', h: 'Heures de voyage', l: 'Litres de gasoil', gain: 'Gain des voyages avec prix', sin: 'Aucune ce mois-ci.', justif: 'Dépenses sans justificatif joint', note: 'Document interne préparé avec BOUA Admin. Il ne remplace ni les registres ni les déclarations fiscales.', page: 'Page' }
};
const CAT_ES = { Carburant: 'Combustible', 'Péage': 'Peajes', 'Entretien véhicule': 'Mantenimiento de vehículos', Assurance: 'Seguros', Loyer: 'Alquiler', Fournitures: 'Suministros', 'Téléphone & internet': 'Teléfono e internet', Salaires: 'Salarios', 'Impôts & cotisations': 'Impuestos y cotizaciones', 'Déplacements': 'Desplazamientos', 'Sous-traitance': 'Subcontratación', Autre: 'Otros' };
// Le montant d'une dépense est TTC : on retrouve le hors taxe et la TVA
const partage = (d) => { const ttc = nombre(d.montant); const ht = arrondi(ttc / (1 + nombre(d.tva) / 100)); return { ht, tva: arrondi(ttc - ht), ttc }; };
const somme = (l, f) => arrondi(l.reduce((s, x) => s + f(x), 0));

export function chiffres(mois) {
  const du = (x) => (x || '').startsWith(mois);
  // les brouillons n'ont pas encore de numéro ; ils ne comptent pas
  const fac = donnees.factures.filter((f) => f.type === 'facture' && f.numero && f.statut !== 'brouillon' && du(f.date)).sort((a, b) => a.numero.localeCompare(b.numero));
  const dep = donnees.depenses.filter((d) => du(d.date)).sort((a, b) => a.date.localeCompare(b.date));
  const voy = donnees.voyages.filter((v) => v.finDate && du(v.date));
  const gas = donnees.carburant.filter((r) => r.produit === 'gasoil' && du(r.date));
  const prix = peutVoir('couts') ? voy.filter(coutDe) : [];
  const t = (k) => somme(fac, (f) => totaux(f)[k]); const d = (k) => somme(dep, (x) => partage(x)[k]);
  const cats = {}; dep.forEach((x) => { const k = x.categorie || 'Autre'; cats[k] = arrondi((cats[k] || 0) + nombre(x.montant)); });
  const ticket = (x) => x.justificatif || donnees.carburant.some((r) => r.depense === x.id && r.ticket);
  return {
    fac, dep, cats: Object.entries(cats).sort((a, b) => b[1] - a[1]), ht: t('ht'), tva: t('tva'), retenue: t('retenue'), net: t('net'), dht: d('ht'), dtva: d('tva'), dttc: d('ttc'),
    encaisse: somme(donnees.factures.filter((f) => f.type === 'facture' && f.statut === 'payee' && du(f.datePaiement || f.date)), (f) => totaux(f).net),
    voyages: voy.length, km: somme(voy, kmVoyage), minutes: somme(voy, dureeVoyage), litres: somme(gas, (r) => nombre(r.litres)),
    gain: prix.length ? somme(prix, (v) => calcul(coutDe(v), kmVoyage(v)).gain) : null, nbPrix: prix.length, sansJustificatif: dep.filter((x) => !ticket(x)).length
  };
}
export function pdfBilan(mois, langue) {
  const t = T[langue]; const c = chiffres(mois); const e = donnees.entreprise;
  const dev = { '€': '€', EUR: '€' }[e.devise] || e.devise;
  const n = (x) => (arrondi(x) || 0).toLocaleString(t.loc, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true }).replace(/[\u202f\u00a0]/g, ' ');
  const m = (x) => `${n(x)} ${dev}`; const jour = (d) => versDate(d).toLocaleDateString(t.loc);
  const p = new Pdf(); const G = 40; const D = 555; let y = 50;
  const place = (h) => { if (y + h > 790) { p.nouvelle(); y = 50; return true; } return false; };
  const droite = (x, s, yy, o = {}) => p.texte(x - p.large(s, o.taille || 9, o.gras), yy, s, { taille: 9, ...o });
  const coupe = (s, w, taille = 9) => { let r = String(s || '-').replace(/\s+/g, ' '); if (p.large(r, taille) <= w) return r; while (r && p.large(`${r}…`, taille) > w) r = r.slice(0, -1); return `${r}…`; };
  const nomMois = versDate(`${mois}-01`).toLocaleDateString(t.loc, { month: 'long', year: 'numeric' });
  p.fond(0, 0, 595, 8, 0.2);
  p.texte(G, y, t.titre, { taille: 18, gras: true }); droite(D, nomMois, y, { taille: 13, gras: true }); y += 18;
  p.texte(G, y, [e.nom, e.nif && `NIF ${e.nif}`].filter(Boolean).join(' · '), { taille: 10, gris: 0.3 }); y += 26;
  const ligne = (a, b, gras) => { place(18); p.texte(G + 8, y, a, { taille: 10, gras }); droite(D - 8, b, y, { taille: 10, gras }); y += 6; p.fond(G, y, D - G, 0.5, 0.85); y += 13; };
  const titre = (s) => { place(70); y += 10; p.fond(G, y - 13, D - G, 19, 0.92); p.texte(G + 8, y, s, { taille: 11, gras: true }); y += 22; };
  ligne(`${t.fac} (${c.fac.length}) — ${t.base}`, m(c.ht)); ligne(`${t.fac} — ${t.iva}`, m(c.tva)); if (c.retenue) ligne(`${t.fac} — ${t.ret}`, m(-c.retenue));
  ligne(`${t.dep} (${c.dep.length}) — ${t.base}`, m(c.dht)); ligne(`${t.dep} — ${t.iva}`, m(c.dtva));
  ligne(t.res, m(c.ht - c.dht), true); ligne(t.ivadif, m(c.tva - c.dtva)); ligne(t.cobro, m(c.encaisse)); if (c.sansJustificatif) ligne(t.justif, String(c.sansJustificatif));
  // tableau : [titre, position, largeur, alignement à droite]
  const tableau = (cols, rows, totalL) => {
    if (!rows.length) { p.texte(G + 8, y, t.sin, { gris: 0.4 }); y += 16; return; }
    const tete = () => { cols.forEach(([h, x, , d]) => (d ? droite(x, h, y, { taille: 8, gras: true, gris: 0.35 }) : p.texte(x, y, h, { taille: 8, gras: true, gris: 0.35 }))); y += 14; };
    tete();
    for (const r of [...rows, totalL]) {
      if (place(16)) tete();
      const gras = r === totalL; if (gras) { p.fond(G, y - 10, D - G, 0.8, 0.3); y += 2; }
      cols.forEach(([, x, w, d], i) => { const s = coupe(r[i], w); if (r[i] === '') return; if (d) droite(x, s, y, { gras }); else p.texte(x, y, s, { taille: 9, gras }); }); y += 14;
    }
  };
  titre(t.fac);
  tableau([[t.num, 48, 88], [t.date, 140, 58], [t.cli, 202, 128], [t.base, 385, 52, 1], [t.iva, 435, 48, 1], [t.ret, 487, 50, 1], [t.tot, 547, 58, 1]],
    c.fac.map((f) => { const x = totaux(f); return [f.numero, jour(f.date), f.client?.nom, n(x.ht), n(x.tva), n(-x.retenue), n(x.net)]; }), [t.tot, '', '', n(c.ht), n(c.tva), n(-c.retenue), n(c.net)]);
  titre(t.dep);
  const cat = (k) => (langue === 'es' ? CAT_ES[k] || k : k);
  tableau([[t.date, 48, 58], [t.con, 110, 168], [t.cat, 284, 100], [t.base, 435, 48, 1], [t.iva, 487, 48, 1], [t.tot, 547, 58, 1]],
    c.dep.map((d) => { const x = partage(d); return [jour(d.date), d.libelle, cat(d.categorie || 'Autre'), n(x.ht), n(x.tva), n(x.ttc)]; }), [t.tot, '', '', n(c.dht), n(c.dtva), n(c.dttc)]);
  if (c.cats.length > 1) { titre(t.parcat); c.cats.forEach(([k, v]) => ligne(cat(k), m(v))); }
  titre(t.tr); ligne(t.voy, String(c.voyages)); ligne(t.km, `${c.km.toLocaleString(t.loc).replace(/[\u202f\u00a0]/g, ' ')} km`); ligne(t.h, `${Math.floor(c.minutes / 60)} h ${String(c.minutes % 60).padStart(2, '0')}`); ligne(t.l, `${n(c.litres)} L`);
  if (c.gain !== null) ligne(`${t.gain} (${c.nbPrix})`, m(c.gain));
  place(40); y += 12; p.bloc(G, y, t.note, D - G, { taille: 8, gris: 0.4 });
  p.pages.forEach((pg, i) => { p.p = pg; p.c = pg.c; droite(D, `${t.page} ${i + 1} / ${p.pages.length}`, 820, { taille: 8, gris: 0.4 }); });
  return p.octets({ titre: `${t.titre} ${mois}`, auteur: e.nom });
}
export const peutBilan = () => ['factures', 'depenses', 'voyages', 'carburant'].every(peutVoir);
export function ouvrirBilan() {
  const d = versDate(`${today().slice(0, 7)}-01`);
  const liste = Array.from({ length: 24 }, (_, i) => { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; });
  const nom = (k) => versDate(`${k}-01`).toLocaleDateString(document.documentElement.lang === 'ar' ? 'ar-u-nu-latn' : document.documentElement.lang, { month: 'long', year: 'numeric' });
  const z = openModal(`<h2 class="modal-titre">${tr('Bilan du mois')}</h2><p class="aide sans">${tr('Un PDF avec vos factures, vos dépenses, la TVA, le carburant et les kilomètres, prêt à envoyer au gestor.')}</p>
    <form id="form-bilan" class="form-grid"><div class="form-field"><label for="b-mois">${tr('Mois')}</label><select id="b-mois" class="input">${liste.map((k) => `<option value="${k}">${esc(nom(k))}</option>`).join('')}</select></div>
    <div class="form-field"><label for="b-langue">${tr('Langue du PDF')}</label><select id="b-langue" class="input"><option value="es">Español</option><option value="fr">Français</option></select></div>
    <div class="form-actions large"><button type="button" class="btn-secondary" data-action="close-modal">${tr('Annuler')}</button><button type="submit" class="btn-primary">${tr('Télécharger le PDF')}</button></div></form>`);
  $('#form-bilan', z).onsubmit = (e) => {
    e.preventDefault(); const m = $('#b-mois', z).value;
    const t = pdfBilan(m, $('#b-langue', z).value);
    telecharger(`BOUA-${$('#b-langue', z).value === 'es' ? 'resumen' : 'bilan'}-${m}.pdf`, Uint8Array.from(t, (x) => x.charCodeAt(0)), 'application/pdf'); closeModal();
  };
}

/* BOUA Admin — DeCA : Documento electrónico de Control Administrativo
   Contenu : artículo 6 de la Orden FOM/2861/2012.
   Format : Resolución de 5 de junio de 2026 (PDF natif, QR, adresse unique en téléchargement direct).
   Le document est en espagnol, car il est destiné aux agents de contrôle espagnols. */
import { tr } from './langue.js';
import { $, $$, esc, fmtDate, today, badge, bouton, openModal, closeModal, toast, telecharger } from './outils.js';
import { donnees, enregistrer, codeSecret, lienDeca, publierDeca, peutModifier } from '../cloud.js';
import { creerModule, champHtml, lireFormulaire, formulaire, ouvrirFichier } from './crud.js';
import { partagerLien } from './liens.js';
import { Pdf, imprimable } from './pdf.js';
import qrcode from '../vendor/qrcode.js';

// L'adresse est figée à l'émission : le QR déjà imprimé reste valable
const adresse = (d) => d.url || lienDeca(d.code);
const matrice = (url) => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q; };
const jourES = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const heureES = (iso) => new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });

/* ---------- PDF ---------- */
export function pdfDeca(d, url) {
  const p = new Pdf(); const G = 40; const W = 515; let y = 46;
  const place = (h) => { if (y + h > 800) { p.nouvelle(); y = 46; } };
  const champ = (titre, texte) => {
    const toutes = p.lignes(texte || '—', W - 20, 10.5);
    for (let i = 0; i < toutes.length; i += 40) {
      const l = toutes.slice(i, i + 40); const h = 24 + l.length * 14.2;
      place(h + 6); p.cadre(G, y, W, h); p.texte(G + 10, y + 13, i ? `${titre} (continuación)` : titre, { taille: 7.5, gris: 0.35, gras: true });
      l.forEach((x, k) => p.texte(G + 10, y + 27 + k * 14.2, x, { taille: 10.5 })); y += h + 6;
    }
  };
  const annule = d.statut === 'annule';
  p.texte(G, y, 'DOCUMENTO ELECTRÓNICO DE', { taille: 14, gras: true }); p.texte(G, y + 18, 'CONTROL ADMINISTRATIVO (DeCA)', { taille: 14, gras: true });
  p.texte(G, y + 36, 'Transporte público de mercancías por carretera', { taille: 9, gris: 0.3 });
  p.texte(G, y + 49, 'Orden FOM/2861/2012 · Resolución de 5 de junio de 2026', { taille: 9, gris: 0.3 });
  p.texte(G, y + 70, `N.º ${d.numero}`, { taille: 12, gras: true });
  p.texte(G, y + 85, `Creado: ${heureES(d.emisLe)}`, { taille: 9 });
  if (d.versions?.length) p.texte(G, y + 98, `Última modificación: ${heureES(d.modifieLe)}`, { taille: 9, gras: true });
  const q = matrice(url); const n = q.getModuleCount(); const cote = 122; const m = cote / n; const qx = G + W - cote; const qy = y - 14;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) p.fond(qx + j * m, qy + i * m, m + 0.05, m + 0.05);
  y += 118;
  if (annule) { p.fond(G, y, W, 26, 0); p.texte(G + 10, y + 17, 'DOCUMENTO ANULADO — SIN VALIDEZ', { taille: 13, gras: true, gris: 1 }); y += 34; }
  if (d.versions?.length && !annule) {
    const v = d.versions[d.versions.length - 1]; const t = `MODIFICACIÓN N.º ${d.versions.length} — ${heureES(d.modifieLe)}. Motivo: ${v.motif}. Son válidos los datos siguientes; los anteriores figuran al final, SIN VALIDEZ.`;
    const h = p.lignes(t, W - 20, 9.5, true).length * 12.9 + 12; p.cadre(G, y, W, h, 0); p.bloc(G + 10, y + 15, t, W - 20, { taille: 9.5, gras: true }); y += h + 8;
  }
  champ('a) CARGADOR CONTRACTUAL — nombre, NIF y domicilio', `${d.cargador}\nNIF: ${d.cargadorNif}\n${d.cargadorDom}`);
  champ('b) TRANSPORTISTA EFECTIVO — nombre y NIF', `${d.transportista}\nNIF: ${d.transportistaNif}`);
  d.envios.forEach((e, i) => {
    const num = d.envios.length > 1 ? ` (envío ${i + 1} de ${d.envios.length})` : '';
    champ(`c) ORIGEN Y DESTINO${num}`, `Origen: ${e.origen}\nDestino: ${e.destino}`);
    champ(`d) NATURALEZA Y PESO DE LA MERCANCÍA${num}`, `${e.mercancia}\nPeso o cantidad: ${e.peso}`);
  });
  if (d.autorizacion) champ('e) AUTORIZACIÓN ESPECIAL DE CIRCULACIÓN', d.autorizacion);
  champ('f) FECHA DE REALIZACIÓN DEL TRANSPORTE', jourES(d.date));
  champ('g) MATRÍCULA', `Vehículo: ${d.matricula}${d.remolque ? `\nRemolque o semirremolque: ${d.remolque}` : ''}`);
  if (d.conductor || d.observaciones) champ('h) OTROS DATOS', [d.conductor && `Conductor: ${d.conductor}`, d.observaciones].filter(Boolean).join('\n'));
  place(40); p.texte(G, y + 10, 'Descarga directa de este documento:', { taille: 7.5, gris: 0.35 }); y = p.bloc(G, y + 21, url, W, { taille: 7.5, gris: 0.35 });
  if (d.versions?.length) {
    p.nouvelle(); y = 50; p.texte(G, y, 'DATOS ANTERIORES — SIN VALIDEZ', { taille: 13, gras: true }); y += 20;
    d.versions.forEach((v, i) => champ(`VERSIÓN ${i + 1} — SIN VALIDEZ desde ${heureES(v.quand)} — Motivo: ${v.motif}`.slice(0, 110), resume(v)));
  }
  return p.octets({ titre: `DeCA ${d.numero}`, auteur: d.transportista, cree: new Date(d.emisLe), modifie: new Date(d.modifieLe || d.emisLe) });
}
const DONNEES = ['date', 'cargador', 'cargadorNif', 'cargadorDom', 'transportista', 'transportistaNif', 'envios', 'matricula', 'remolque', 'autorizacion', 'conductor', 'observaciones'];
const resume = (v) => [`Cargador: ${v.cargador} (${v.cargadorNif}), ${v.cargadorDom}`, `Transportista: ${v.transportista} (${v.transportistaNif})`, ...v.envios.map((e) => `${e.origen} - ${e.destino}: ${e.mercancia}, ${e.peso}`), `Fecha: ${jourES(v.date)} · Matrícula: ${v.matricula} ${v.remolque ? `+ ${v.remolque}` : ''}`, v.conductor && `Conductor: ${v.conductor}`, v.autorizacion && `Autorización: ${v.autorizacion}`, v.observaciones].filter(Boolean).join('\n');

/* ---------- Formulaire ---------- */
const haut = [
  { n: 'date', l: 'Date du transport', t: 'date', req: true },
  { n: 'cargador', l: 'Chargeur contractuel (qui vous commande le transport)', req: true },
  { n: 'cargadorNif', l: 'NIF du chargeur', req: true, max: 30 },
  { n: 'cargadorDom', l: 'Adresse complète du chargeur', req: true, large: true, max: 300 },
  { n: 'transportista', l: 'Transporteur effectif', req: true },
  { n: 'transportistaNif', l: 'NIF du transporteur', req: true, max: 30 }
];
const bas = [
  { n: 'matricula', l: 'Immatriculation du camion', req: true, max: 20 },
  { n: 'remolque', l: 'Immatriculation de la remorque', max: 20 },
  { n: 'conductor', l: 'Conducteur', max: 100 },
  { n: 'autorizacion', l: 'Autorisation spéciale de circulation (si nécessaire)', max: 120 },
  { n: 'observaciones', l: 'Observations', t: 'textarea', large: true, max: 1000, rows: 2 }
];
const ENVOI = [['origen', 'Lieu de départ'], ['destino', 'Lieu d’arrivée'], ['mercancia', 'Nature de la marchandise'], ['peso', 'Poids (ex. 12 000 kg)']];
const envoiHtml = (e = {}) => `<div class="envoi">${ENVOI.map(([k, l]) => `<input class="input" data-e="${k}" maxlength="200" placeholder="${tr(l)}" aria-label="${tr(l)}" value="${esc(e[k])}">`).join('')}<button type="button" class="btn-secondary btn-sm" data-l="retirer" aria-label="${tr('Retirer cet envoi')}">✕</button></div>`;
const prochain = (date) => { const b = `DECA-${date.slice(0, 4)}-`; return b + String(donnees.deca.reduce((m, x) => ((x.numero || '').startsWith(b) ? Math.max(m, parseInt(x.numero.slice(b.length), 10) || 0) : m), 0) + 1).padStart(4, '0'); };
const majuscule = (s) => s.toUpperCase().replace(/[\s-]+/g, ' ').trim();

// Chargeurs des DeCA précédents (le plus récent d'abord), pour ne pas tout réécrire
export const chargeurs = () => { const m = new Map(); [...donnees.deca].filter((d) => d.cargador && d.statut !== 'externe').sort((a, b) => (b.date || '').localeCompare(a.date || '')).forEach((d) => { const k = d.cargador.toLowerCase(); if (!m.has(k)) m.set(k, d); }); return [...m.values()].sort((a, b) => a.cargador.localeCompare(b.cargador, 'fr')); };

/* ---------- DeCA reçu ou fait ailleurs : on le scanne ou on importe le PDF ---------- */
const CHAMPS_RECU = [
  { n: 'date', l: 'Date du transport', t: 'date', req: true, def: today },
  { n: 'numero', l: 'Numéro ou référence', max: 60 },
  { n: 'cargador', l: 'Chargeur', max: 200 },
  { n: 'matricula', l: 'Immatriculation du camion', max: 20 },
  { n: 'fichier', l: 'DeCA (scanner, photo ou PDF)', t: 'file', accept: 'application/pdf,image/*', large: true },
  { n: 'observaciones', l: 'Observations', t: 'textarea', large: true, rows: 2 }
];
function recu(r = {}, scan = false) {
  formulaire({ titre: tr(r.id ? 'Modifier le DeCA reçu' : 'Ajouter un DeCA reçu'), champs: CHAMPS_RECU, valeur: r, dossier: 'deca',
    valider: (v) => (!r.fichier && !document.getElementById('f-fichier')?.files.length ? 'Scannez ou choisissez le fichier du DeCA.' : ''),
    surEnvoi(v) { enregistrer('deca', { ...v, matricula: majuscule(v.matricula || ''), statut: 'externe', creeLe: v.creeLe || new Date().toISOString() }); toast('Enregistré', 'success'); } });
  if (scan) document.querySelector('#modal [data-scan=fichier]')?.click();
}

export function editerDeca(r = {}) {
  if (r.statut === 'externe') return recu(r);
  const e = donnees.entreprise; const emis = r.statut === 'emis';
  const v = { date: today(), transportista: e.nom, transportistaNif: e.nif, envios: [{}], ...r };
  const carte = openModal(`<h2 class="modal-titre">📄 ${tr(emis ? 'Modifier le DeCA' : 'Nouveau DeCA')} ${esc(r.numero || '')}</h2>
    <form id="form-deca" novalidate>
      ${emis ? `<div class="form-field espace"><label for="d-motif">${tr('Motif du changement')} *</label><input class="input" id="d-motif" maxlength="200" placeholder="${tr('Ex. : changement de camion')}"><small>${tr('Le QR reste le même. Les anciennes données restent visibles, marquées sans valeur.')}</small></div>`
        : chargeurs().length ? `<div class="form-field espace"><label for="d-client">${tr('Remplir avec un chargeur déjà utilisé')}</label><select class="input" id="d-client"><option value="">${tr('Choisir…')}</option>${chargeurs().map((c, i) => `<option value="${i}">${esc(c.cargador)}</option>`).join('')}</select></div>` : ''}
      <div class="form-grid">${haut.map((c) => champHtml(c, v[c.n])).join('')}</div>
      <h3 class="sous-titre">${tr('Marchandises')}</h3><div id="envois">${v.envios.map(envoiHtml).join('')}</div>
      <button type="button" class="btn-secondary btn-sm" data-l="ajouter">➕ ${tr('Ajouter un envoi (même chargeur)')}</button>
      ${donnees.vehicules.length ? `<div class="form-field espace"><label for="d-vehicule">${tr('Remplir avec un véhicule')}</label><select class="input" id="d-vehicule"><option value="">${tr('Choisir…')}</option>${donnees.vehicules.filter((x) => x.plaque).map((x) => `<option value="${esc(x.id)}">${esc(x.nom)} (${esc(x.plaque)})</option>`).join('')}</select></div>` : ''}
      <div class="form-grid espace">${bas.map((c) => champHtml(c, v[c.n])).join('')}</div>
      <p class="form-erreur hidden" role="alert"></p>
      <div class="form-actions"><button type="button" class="btn-secondary" data-action="close-modal">${tr('Annuler')}</button>${emis ? '' : `<button type="button" class="btn-secondary" id="d-brouillon">${tr('Enregistrer le brouillon')}</button>`}<button type="submit" class="btn-primary">${tr(emis ? 'Enregistrer le changement' : 'Générer le DeCA')}</button></div>
    </form>`, { large: true });
  const f = $('#form-deca', carte);
  const erreur = (m, champ) => { const p = $('.form-erreur', f); p.textContent = tr(m); p.classList.toggle('hidden', !m); if (champ) champ.focus(); };
  f.onclick = (ev) => {
    const b = ev.target.closest('[data-l]'); if (!b) return;
    if (b.dataset.l === 'ajouter') $('#envois', f).insertAdjacentHTML('beforeend', envoiHtml());
    else if ($$('.envoi', f).length > 1) b.parentElement.remove();
  };
  if ($('#d-client', f)) $('#d-client', f).onchange = (ev) => { const c = chargeurs()[ev.target.value]; if (c) { f.elements.cargador.value = c.cargador; f.elements.cargadorNif.value = c.cargadorNif || ''; f.elements.cargadorDom.value = c.cargadorDom || ''; } };
  if ($('#d-vehicule', f)) $('#d-vehicule', f).onchange = (ev) => { const x = donnees.vehicules.find((y) => y.id === ev.target.value); if (x) { f.elements[x.genre === 'remorque' ? 'remolque' : 'matricula'].value = x.plaque; if (x.conducteur && !f.elements.conductor.value) f.elements.conductor.value = x.conducteur; } };
  const lire = () => {
    const o = { ...lireFormulaire(f, haut), ...lireFormulaire(f, bas) };
    o.matricula = majuscule(o.matricula); o.remolque = majuscule(o.remolque);
    o.envios = $$('.envoi', f).map((d) => Object.fromEntries(ENVOI.map(([k]) => [k, $(`[data-e=${k}]`, d).value.trim()]))).filter((x) => Object.values(x).some(Boolean));
    return o;
  };
  if ($('#d-brouillon', f)) $('#d-brouillon', f).onclick = () => { enregistrer('deca', { ...(r.id ? r : { creeLe: new Date().toISOString() }), ...lire(), statut: 'brouillon', conserve: 0, ...(r.voyage ? { voyage: r.voyage } : {}) }); closeModal(); toast('Brouillon enregistré', 'success'); };
  f.onsubmit = async (ev) => {
    ev.preventDefault(); erreur('');
    const o = lire(); const motif = emis ? $('#d-motif', f).value.trim() : '';
    if (emis && !motif) return erreur('Écrivez le motif du changement.', $('#d-motif', f));
    const vide = [...haut, ...bas].find((c) => c.req && !o[c.n]);
    if (vide) return erreur(tr('Le champ « {champ} » est obligatoire.', { champ: tr(vide.l) }), f.elements[vide.n]);
    if (!o.envios.length || o.envios.some((x) => ENVOI.some(([k]) => !x[k]))) return erreur('Complétez le départ, l’arrivée, la marchandise et le poids de chaque envoi.');
    if (!imprimable(JSON.stringify(o) + motif)) return erreur('Utilisez seulement des lettres latines : le document est lu par les agents de contrôle.');
    const b = $('[type=submit]', f); b.disabled = true;
    try {
      const quand = new Date().toISOString();
      const id = emis || r.id ? r.id : undefined;
      const d = emis
        ? { ...r, ...o, modifieLe: quand, versions: [...(r.versions || []), { ...Object.fromEntries(DONNEES.map((k) => [k, r[k] ?? ''])), motif, quand }] }
        : { ...r, ...o, statut: 'emis', numero: prochain(o.date), code: codeSecret(), emisLe: quand, creeLe: r.creeLe || quand, versions: [] };
      const fin = await publier({ ...d, ...(id ? { id } : {}) });
      closeModal(); montrerQr(fin);
    } catch (x) { console.error(x); erreur(x.code ? 'Firebase refuse : publiez les nouvelles règles (firestore.rules).' : x.message); b.disabled = false; }
  };
}
const envoyerPdf = (d) => publierDeca(d.code, { pdf: btoa(pdfDeca(d, adresse(d))), numero: d.numero, conserve: d.conserve });
// Le PDF part dans le cloud AVANT d'être enregistré comme émis : un QR sans document n'existe donc jamais
async function publier(d) {
  if (!navigator.onLine) throw new Error('Connexion internet nécessaire.');
  // conservation : un an au minimum après le transport
  d.conserve = new Date(`${d.date}T23:59`).getTime() + 372 * 86400000;
  d.url = adresse(d);
  await envoyerPdf(d);
  const id = enregistrer('deca', d);
  return { ...d, id };
}
// Vérifie que l'adresse du QR donne bien un PDF, comme le fera un agent
async function verifier(url) {
  try {
    const r = await fetch(url, { cache: 'no-store' }); const t = await r.text();
    if (r.ok && t.startsWith('%PDF')) return 'ok';
    return r.status === 404 && t.startsWith('Documento') ? 'absent' : r.status === 503 ? 'lent' : 'api';
  } catch { return 'lent'; }
}
function montrerQr(d) {
  const url = adresse(d);
  const q = matrice(url);
  const carte = openModal(`<h2 class="modal-titre">📄 ${esc(d.numero)}</h2>
    <div class="qr grand">${q.createSvgTag({ cellSize: 5, margin: 10, scalable: true })}</div>
    <p id="d-etat" class="centre-texte" role="status">⏳ ${tr('Vérification du QR…')}</p>
    <p class="centre-texte"><strong>${esc(d.matricula)}${d.remolque ? ` + ${esc(d.remolque)}` : ''}</strong> · ${fmtDate(d.date)}<br>${d.envios.map((e) => `${esc(e.origen)} → ${esc(e.destino)}`).join('<br>')}</p>
    <div class="btn-row centre"><a class="btn-primary" href="${esc(url)}" target="_blank" rel="noopener">⬇️ ${tr('Ouvrir le PDF')}</a><button type="button" class="btn-secondary" id="d-partager">📤 ${tr('Envoyer au conducteur')}</button></div>
    <p class="aide sans espace">${tr('Le conducteur doit avoir ce document avant le départ, sur son téléphone ou imprimé.')}</p>`);
  $('#d-partager', carte).onclick = () => partagerLien(url, `DeCA ${d.numero}`, 'Ce lien télécharge directement le DeCA.');
  (async () => {
    let s = await verifier(url);
    if (s === 'absent' && peutModifier('deca')) { try { await envoyerPdf(d); s = await verifier(url); } catch (x) { console.error(x); } }
    const e = $('#d-etat', carte); if (!e || !e.isConnected) return;
    e.textContent = tr({ ok: '✅ Le QR fonctionne : le PDF se télécharge.', api: '⚠️ Le QR ne marche pas : le dossier « api » manque sur votre site. Ajoutez-le dans GitHub.' }[s] || '⚠️ Le QR ne répond pas encore. Attendez une minute puis rouvrez ce DeCA. Ne partez pas sans cette vérification.');
    e.className = `centre-texte ${s === 'ok' ? 'bon' : 'form-erreur'}`;
  })();
}

const ETATS = { brouillon: ['Brouillon', 'warn'], emis: ['Émis', 'success'], annule: ['Annulé', 'danger'], externe: ['Reçu (scanné)', 'info'] };
export const deca = creerModule({
  col: 'deca', titre: 'DeCA', singulier: 'DeCA', icone: '📄', vide: 'Aucun DeCA. Créez-en un avant chaque transport national.',
  nom: (r) => r.numero || tr('Brouillon'), tri: (a, b) => (b.date || '').localeCompare(a.date || '') || (b.creeLe || '').localeCompare(a.creeLe || ''),
  texte: (r) => [r.numero || tr('Brouillon'), r.cargador, r.matricula, r.remolque, r.conductor, ...(r.envios || []).flatMap((e) => [e.origen, e.destino, e.mercancia])].join(' '),
  filtre: { tous: 'Tous les statuts', valeur: (r) => r.statut, options: [['emis', 'Émis'], ['brouillon', 'Brouillons'], ['annule', 'Annulés'], ['externe', 'Reçus (scannés)']] },
  boutons: `<button type="button" class="btn-secondary btn-sm" data-do="scanRecu">📄 ${tr('Scanner un DeCA reçu')}</button><button type="button" class="btn-primary btn-sm" data-do="ajouter">${tr('➕ Ajouter')}</button>`,
  champs: [],
  haut: () => `<p class="aide sans">${tr('Obligatoire en Espagne pour le transport public national de marchandises. Pour un transport international, c’est le CMR.')}</p>`,
  colonnes: [
    { label: 'Numéro', render: (r) => `<strong class="insecable">${esc(r.numero || '—')}</strong><br><small>${fmtDate(r.date)}</small>` },
    { label: 'Chargeur', render: (r) => esc(r.cargador || '—') },
    { label: 'Trajet', render: (r) => (r.envios || []).map((e) => `${esc(e.origen)} → ${esc(e.destino)}`).join('<br>') || '—' },
    { label: 'Véhicule', render: (r) => `<span class="insecable">${esc(r.matricula || '—')}</span>${r.remolque ? `<br><small>${esc(r.remolque)}</small>` : ''}` },
    { label: 'Statut', render: (r) => badge(...(ETATS[r.statut] || ETATS.brouillon)) + (r.versions?.length ? `<br><small>${tr('Modifié')} ×${r.versions.length}</small>` : '') }
  ],
  standard: (r) => r.statut === 'brouillon' || r.statut === 'externe',
  actions: (r) => r.statut === 'externe' ? (r.fichier ? bouton('ouvrirRecu', r.id, '👁️', 'Ouvrir le fichier') : '') : r.statut === 'brouillon' ? '' : bouton('voir', r.id, '🔳', 'Voir le QR et le PDF') + bouton('fichier', r.id, '⬇️', 'Télécharger le PDF')
    + (r.statut === 'emis' ? bouton('changer', r.id, '✏️', 'Modifier (changement en route)') + bouton('annuler', r.id, '🚫', 'Annuler ce DeCA', 'danger') : '') + (peutModifier('deca') ? bouton('copier', r.id, '📋', 'Copier pour un nouveau DeCA') : ''),
  faire(a, r) {
    const nettoyer = (x) => Object.fromEntries(DONNEES.map((k) => [k, x[k] ?? '']));
    const actions = {
      ajouter: () => editerDeca(), modifier: () => editerDeca(r), scanRecu: () => recu({}, true), ouvrirRecu: () => ouvrirFichier(r.fichier), changer: () => editerDeca(r), voir: () => montrerQr(r),
      fichier: () => telecharger(`${r.numero}.pdf`, pdfDeca(r, adresse(r)), 'application/pdf'),
      copier: () => editerDeca({ ...nettoyer(r), date: today() }),
      annuler: async () => {
        if (!confirm(tr('Annuler {n} ? Le PDF du QR indiquera qu’il n’est plus valable.', { n: r.numero }))) return;
        try { await publier({ ...r, statut: 'annule', modifieLe: new Date().toISOString() }); toast('DeCA annulé', 'success'); } catch (x) { console.error(x); toast(x.code ? 'Firebase refuse : publiez les nouvelles règles (firestore.rules).' : x.message, 'error', 8000); }
      }
    };
    if (!actions[a]) return false;
    actions[a](); return true;
  },
  csv: [['Numéro', (r) => r.numero], ['Date', (r) => r.date], ['Chargeur', (r) => r.cargador], ['NIF', (r) => r.cargadorNif], ['Trajet', (r) => (r.envios || []).map((e) => `${e.origen} - ${e.destino}`).join(' / ')], ['Marchandises', (r) => (r.envios || []).map((e) => `${e.mercancia} (${e.peso})`).join(' / ')], ['Camion', (r) => r.matricula], ['Remorque', (r) => r.remolque], ['Conducteur', (r) => r.conductor], ['Statut', (r) => tr((ETATS[r.statut] || [''])[0])]]
});

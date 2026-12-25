/* BOUA Admin — Documents, photos et vidéos (avec la caméra de l'appareil) */
import { tr } from './langue.js';
import { $, $$, esc, fmtDate, fmtTaille, today, newId, badge, bouton, openModal, closeModal, toast } from './outils.js';
import { enregistrer, mettreCorbeille, envoyerFichier, urlFichier, donnees, publierMedia, retirerMedia as retirer } from '../cloud.js';
import { creerModule, ouvrirFichier, ouvrirAvec } from './crud.js';
import { scanner } from './scanner.js';
import { analyser, RESEAUX, vignette, lecteurHtml } from './reseaux.js';

/* ---------- Documents ---------- */
const CATS = ['Contrat', 'Facture', 'Justificatif', 'Feuille de route', 'Ticket', 'DeCA', 'Véhicule', 'Assurance', 'Personnel', 'Administration', 'Autre'].map((c) => [c, c]);
// Un scan s'appelle « scan-… » ; on les retrouve dans tous les modules, sans copier les fichiers
const estScan = (f, col) => !!f && (col === 'medias' ? /^scan-/ : /^(scan|photo)-/).test(f.nom || '');
const SOURCES_SCANS = [['documents', 'fichier', 'Documents', (r) => r.titre], ['depenses', 'justificatif', 'Dépenses', (r) => r.libelle], ['carburant', 'ticket', 'Carburant', (r) => `${r.litres} L ${r.station || ''}`],
  ['voyages', 'feuille', 'Voyages', (r) => `${r.origine} → ${r.destination}`], ['deca', 'fichier', 'DeCA', (r) => r.numero || 'DeCA'], ['medias', 'fichier', 'Médias', (r) => r.nom]];
export const tousLesScans = () => SOURCES_SCANS.flatMap(([col, champ, lib, titre]) => (donnees[col] || []).filter((r) => estScan(r[champ], col))
  .map((r) => ({ id: `scan:${col}:${r.id}`, titre: titre(r), categorie: lib, date: (r.date || r.creeLe || '').slice(0, 10), fichier: r[champ], ailleurs: col })))
  .concat((donnees.factures || []).flatMap((r) => (r.pieces || []).filter((f) => estScan(f)).map((f, i) => ({ id: `scan:factures:${r.id}:${i}`, titre: `${r.numero || tr('Brouillon')} — ${r.client?.nom || ''}`, categorie: 'Factures', date: (r.date || '').slice(0, 10), fichier: f, ailleurs: 'factures' }))));
let coches = null; // documents cochés, ou null hors du mode sélection
let docsVus = [];
export const documents = creerModule({
  col: 'documents', titre: 'Documents', singulier: 'document', icone: '📁', vide: 'Aucun document déposé.',
  nom: (r) => r.titre, tri: (a, b) => (b.date || '').localeCompare(a.date || ''),
  texte: (r) => [r.titre, r.categorie, r.fichier?.nom, r.notes].join(' '),
  filtre: { tous: 'Toutes les catégories', valeur: (r) => r.categorie, options: [['scans', '🗂️ Tous les scans du site'], ...CATS] },
  source: (f) => (f === 'scans' ? tousLesScans() : null),
  standard: (r) => !r.ailleurs,
  haut: () => `<div class="selection" role="toolbar" aria-label="${tr('Sélection')}">${coches ? `<strong>${tr('{n} choisi(s)', { n: coches.size })}</strong>
      <button type="button" class="btn-secondary btn-sm" data-do="toutCocher">☑️ ${tr('Tout choisir')}</button>
      <select class="input" id="classer" aria-label="${tr('Classer dans…')}" ${coches.size ? '' : 'disabled'}><option value="">${tr('Classer dans…')}</option>${CATS.map(([c]) => `<option value="${esc(c)}">${esc(tr(c))}</option>`).join('')}</select>
      <button type="button" class="btn-danger btn-sm" data-do="supprimerCoches" ${coches.size ? '' : 'disabled'}>🗑️ ${tr('Supprimer')}</button>
      <button type="button" class="btn-secondary btn-sm" data-do="finirCoches">✕ ${tr('Terminer')}</button>`
      : `<button type="button" class="btn-secondary btn-sm" data-do="cocherMode">☑️ ${tr('Sélectionner')}</button>`}</div><p class="aide sans">${tr('Tous vos scans (tickets, feuilles de route, DeCA, justificatifs…) sont gardés et regroupés dans « Tous les scans du site ».')}</p>`,
  champs: [
    { n: 'titre', l: 'Titre', req: true, large: true },
    { n: 'categorie', l: 'Catégorie', t: 'select', options: CATS },
    { n: 'date', l: 'Date', t: 'date', def: today },
    { n: 'expire', l: 'Expire le (facultatif)', t: 'date' },
    { n: 'fichier', l: 'Fichier (scanner, PDF, image, Word, Excel — 50 Mo max)', t: 'file', accept: 'application/pdf,image/*,.doc,.docx,.xlsx,.pptx', large: true },
    { n: 'notes', l: 'Notes', t: 'textarea', large: true }
  ],
  get colonnes() { return [
    ...(coches ? [{ label: 'Choix', render: (r) => (r.ailleurs ? '' : `<button type="button" class="case" data-do="cocher" data-id="${esc(r.id)}" aria-pressed="${coches.has(r.id)}" aria-label="${esc(r.titre)}">${coches.has(r.id) ? '✓' : ''}</button>`) }] : []),
    { label: 'Titre', render: (r) => `<strong>${esc(r.titre)}</strong>${r.fichier ? `<br><small>${esc(r.fichier.nom)} · ${fmtTaille(r.fichier.taille)}</small>` : ''}` },
    { label: 'Catégorie', render: (r) => badge(r.categorie || 'Autre') },
    { label: 'Date', render: (r) => fmtDate(r.date) },
    { label: 'Expire', render: (r) => fmtDate(r.expire) + (r.expire && r.expire < today() ? ' ' + badge('Expiré', 'danger') : '') }
  ]; },
  liste(vus, vide, tous) { docsVus = tous.filter((r) => !r.ailleurs); return null; },
  apres(zone) { const s = $('#classer', zone); if (s) s.onchange = () => { const l = donnees.documents.filter((x) => coches.has(x.id)); if (!s.value) return; l.forEach((x) => enregistrer('documents', { ...x, categorie: s.value })); coches = null; documents.rafraichir(); toast('Enregistré', 'success'); }; },
  boutons: `<button type="button" class="btn-secondary btn-sm" data-do="scanDoc">📄 ${tr('Scanner un document')}</button><button type="button" class="btn-secondary btn-sm" data-do="photoDoc">📷 ${tr('Photo')}</button><button type="button" class="btn-secondary btn-sm" data-do="importerDocs">🗂️ ${tr('Choisir des fichiers')}</button><button type="button" class="btn-primary btn-sm" data-do="ajouter">${tr('➕ Ajouter')}</button>`,
  actions: (r) => r.fichier ? bouton('fichier', r.id, '👁️', 'Ouvrir le fichier') : '',
  faire(a, r, api) {
    if (a === 'fichier') { ouvrirFichier(r.fichier); return true; }
    const actions = {
      scanDoc: () => ouvrirAvec(api, 'fichier'), photoDoc: () => ouvrirAvec(api, 'fichier', true), importerDocs: () => $('#import-docs').click(),
      cocherMode: () => { coches = new Set(); api.rafraichir(); }, finirCoches: () => { coches = null; api.rafraichir(); },
      cocher: () => { if (!coches.delete(r.id)) coches.add(r.id); api.rafraichir(); $(`.case[data-id="${CSS.escape(r.id)}"]`)?.focus({ preventScroll: true }); },
      toutCocher: () => { coches = new Set(coches.size === docsVus.length ? [] : docsVus.map((x) => x.id)); api.rafraichir(); },
      supprimerCoches: () => {
        const l = donnees.documents.filter((x) => coches.has(x.id));
        if (!confirm(tr('Mettre {n} fichier(s) à la corbeille ?', { n: l.length }))) return;
        l.forEach((x) => mettreCorbeille('documents', x)); coches = null; api.rafraichir(); toast('Déplacé dans la corbeille', 'success');
      }
    };
    if (!actions[a]) return false;
    actions[a](); return true;
  }
});
/* Plusieurs fichiers d'un coup : un document par fichier, rangés dans la même catégorie */
const PERMIS = /^(application\/pdf|image\/|application\/msword|application\/vnd\.openxmlformats-officedocument)/;
function importerDocs(liste) {
  const bons = liste.filter((f) => PERMIS.test(f.type));
  liste.filter((f) => !bons.includes(f)).forEach((f) => toast(`${f.name} : ${tr('ce type de fichier n’est pas accepté.')}`, 'error'));
  if (!bons.length) return;
  const carte = openModal(`<h2 class="modal-titre">${tr('{n} fichier(s) choisi(s)', { n: bons.length })}</h2>
    <form id="form-docs"><div class="form-field"><label for="d-cat">${tr('Catégorie')}</label><select class="input" id="d-cat">${CATS.map(([c]) => `<option value="${esc(c)}">${esc(tr(c))}</option>`).join('')}</select></div>
    <ul class="docs-choisis">${bons.map((f, i) => `<li><input class="input" data-i="${i}" maxlength="200" aria-label="${tr('Titre')}" value="${esc(f.name.replace(/\.\w+$/, '').slice(0, 200))}"><small>${fmtTaille(f.size)}</small></li>`).join('')}</ul>
    <p class="form-erreur hidden" role="alert"></p>
    <div class="form-actions"><button type="button" class="btn-secondary" data-action="close-modal">${tr('Annuler')}</button><button type="submit" class="btn-primary">${tr('Enregistrer')}</button></div></form>`);
  const form = $('#form-docs', carte);
  form.onsubmit = async (e) => {
    e.preventDefault(); const b = $('[type=submit]', form); b.disabled = true; const cat = $('#d-cat', form).value; const rates = [];
    for (const [i, f] of bons.entries()) {
      const champ = $(`[data-i="${i}"]`, form); if (champ.dataset.fait) continue;
      try {
        const fichier = await envoyerFichier(f, 'documents', (p) => { b.textContent = `${i + 1}/${bons.length} · ${p} %`; });
        enregistrer('documents', { titre: champ.value.trim() || f.name, categorie: cat, date: today(), expire: '', notes: '', fichier, creeLe: new Date().toISOString() });
        champ.dataset.fait = '1'; champ.disabled = true;
      } catch (x) { console.error(x); rates.push(`${f.name} : ${tr(x.message)}`); }
    }
    if (!rates.length) { if (form.isConnected) closeModal(); toast('Enregistré', 'success'); return; }
    if (!form.isConnected) return toast(rates[0], 'error', 9000);
    const p = $('.form-erreur', form); p.textContent = rates.join('\n'); p.classList.remove('hidden'); b.disabled = false; b.textContent = tr('Réessayer');
  };
}
const rendreDocs = documents.rendre;
documents.rendre = (el) => {
  coches = null; rendreDocs(el);
  el.insertAdjacentHTML('beforeend', '<input type="file" id="import-docs" class="visuel-cache" accept="application/pdf,image/*,.doc,.docx,.xlsx,.pptx" multiple tabindex="-1" aria-hidden="true">');
  $('#import-docs', el).onchange = (e) => { const l = [...e.target.files]; e.target.value = ''; importerDocs(l); };
};

/* ---------- Photos & vidéos ---------- */
let album = ''; // album ouvert : les nouveaux fichiers y sont rangés
let choix = null; // ensemble des médias cochés, ou null hors du mode sélection
const sansPage = () => { if (donnees.page) return false; toast('Créez d’abord votre page publique (menu « Page publique »).', 'error', 7000); return true; };
async function ajouterMedia(fichier, progression, publier = false) {
  const f = await envoyerFichier(fichier, 'medias', progression);
  const m = { id: newId(), nom: f.nom, album, genre: f.type.startsWith('video') ? 'video' : 'photo', date: new Date().toISOString(), fichier: f };
  enregistrer('medias', m);
  if (publier) await publierMedia(m, true).catch((e) => { console.error(e); throw new Error('Fichier ajouté, mais pas publié. Touchez 🌐 pour réessayer.'); });
}
/* Avant l'envoi : on voit les fichiers et on coche ceux à montrer sur le site */
function preparer(liste) {
  const bons = liste.filter((f) => /^(image|video)\//.test(f.type));
  liste.filter((f) => !bons.includes(f)).forEach((f) => toast(`${f.name} : ${tr('ce n’est ni une photo ni une vidéo.')}`, 'error'));
  if (!bons.length) return;
  const vues = bons.map((f) => URL.createObjectURL(f));
  const enLigne = !!donnees.page;
  const carte = openModal(`<h2 class="modal-titre">⬆️ ${tr('{n} fichier(s) choisi(s)', { n: bons.length })}</h2>
    <p class="aide sans">${tr(enLigne ? 'Touchez les fichiers à publier sur votre site. Les autres restent privés.' : 'Vos fichiers restent privés. Pour les publier, créez d’abord votre page publique.')}</p>
    ${enLigne ? `<div class="btn-row"><button type="button" class="btn-secondary btn-sm" id="p-tout">🌐 ${tr('Tout publier')}</button><button type="button" class="btn-secondary btn-sm" id="p-rien">🔒 ${tr('Tout garder privé')}</button></div>` : ''}
    <div class="media-grid petit espace">${bons.map((f, i) => `<label class="media-card choix"><span class="thumb">${f.type.startsWith('video') ? `<video src="${vues[i]}#t=0.1" muted playsinline preload="metadata"></video><span class="lecture">▶</span>` : `<img src="${vues[i]}" alt="">`}</span>${enLigne ? `<input type="checkbox" data-i="${i}">` : ''}<span class="meta"><span class="name">${esc(f.name)}</span><span class="date">${fmtTaille(f.size)}</span></span></label>`).join('')}</div>
    <div class="form-actions"><button type="button" class="btn-secondary" data-action="close-modal">${tr('Annuler')}</button><button type="button" class="btn-primary" id="p-envoyer">${tr('Envoyer')}</button></div>`, { large: true, fermeture: () => vues.forEach((u) => URL.revokeObjectURL(u)) });
  const cases = () => $$('input[data-i]', carte);
  const tous = (v) => () => cases().forEach((c) => { c.checked = v; });
  if (enLigne) { $('#p-tout', carte).onclick = tous(true); $('#p-rien', carte).onclick = tous(false); }
  $('#p-envoyer', carte).onclick = () => { const p = new Set(cases().filter((c) => c.checked).map((c) => bons[c.dataset.i])); closeModal(); importer(bons, p); };
}
/* Lien YouTube, Facebook ou TikTok : on colle l'adresse, rien d'autre */
function ajouterLien() {
  const enLigne = !!donnees.page;
  const carte = openModal(`<h2 class="modal-titre">🔗 ${tr('YouTube, Facebook ou TikTok')}</h2>
    <form id="form-lien" novalidate><div class="form-field"><label for="l-urls">${tr('Collez l’adresse de la vidéo ou de la publication (une par ligne)')}</label>
      <textarea class="input" id="l-urls" dir="ltr" rows="4" maxlength="5000" inputmode="url" placeholder="https://www.youtube.com/watch?v=…"></textarea></div>
      <p id="l-vus" class="aide sans" role="status"></p>
      <div class="form-field espace"><label for="l-nom">${tr('Titre (facultatif)')}</label><input class="input" id="l-nom" maxlength="120"></div>
      ${enLigne ? `<label class="accord espace"><input type="checkbox" id="l-publier" checked> <span>${tr('Publier tout de suite sur mon site')}</span></label>` : `<p class="aide sans">${tr('Pour publier ces liens, créez d’abord votre page publique.')}</p>`}
      <p class="form-erreur hidden" role="alert"></p>
      <div class="form-actions"><button type="button" class="btn-secondary" data-action="close-modal">${tr('Annuler')}</button><button type="submit" class="btn-primary">${tr('Ajouter')}</button></div></form>`);
  const lire = () => $('#l-urls', carte).value.split(/\s+/).filter(Boolean).map((u) => [u, analyser(u)]);
  const er = (m) => { const p = $('.form-erreur', carte); p.textContent = tr(m); p.classList.toggle('hidden', !m); };
  $('#l-urls', carte).oninput = () => { er(''); $('#l-vus', carte).textContent = lire().map(([, a]) => (a ? `${RESEAUX[a.reseau][1]} ${RESEAUX[a.reseau][0]}${a.lecteur ? '' : ` (${tr('s’ouvrira dans un nouvel onglet')})`}` : '❓')).join(' · '); };
  $('#form-lien', carte).onsubmit = async (e) => {
    e.preventDefault();
    const l = lire(); const faux = l.find(([, a]) => !a);
    if (!l.length) return er('Collez au moins une adresse.');
    if (faux) return er(tr('Adresse non reconnue : {u}. Utilisez un lien YouTube, Facebook ou TikTok.', { u: faux[0].slice(0, 80) }));
    const publier = $('#l-publier', carte)?.checked; const titre = $('#l-nom', carte).value.trim();
    const neufs = l.map(([, a], i) => ({ id: newId(), nom: titre ? titre + (l.length > 1 ? ` ${i + 1}` : '') : RESEAUX[a.reseau][0], album, genre: 'lien', reseau: a.reseau, url: a.url, date: new Date().toISOString() }));
    neufs.forEach((m) => enregistrer('medias', m));
    closeModal();
    if (publier) await publierPlusieurs(neufs, true); else toast(tr('{n} lien(s) ajouté(s)', { n: neufs.length }), 'success');
  };
}
async function publierPlusieurs(l, visible) {
  let ok = 0;
  for (const m of l) { try { await publierMedia(m, visible); ok++; } catch (e) { console.error(e); } }
  if (ok) toast(tr(visible ? '{n} élément(s) visible(s) sur votre site' : '{n} élément(s) retiré(s) du site', { n: ok }), 'success');
  if (ok < l.length) toast('Publication impossible. Vérifiez internet et les règles Firebase.', 'error', 8000);
}
async function importer(liste, aPublier = new Set()) {
  let ok = 0;
  const barre = $('#progression');
  for (const f of liste) {
    const dire = (p) => { if (barre) { barre.hidden = false; barre.textContent = `${tr('Envoi…')} ${f.name} ${p} %`; } };
    dire(0);
    try { await ajouterMedia(f, dire, aPublier.has(f)); ok++; } catch (e) { toast(`${f.name} : ${tr(e.message)}`, 'error', 8000); }
  }
  if (barre) barre.hidden = true;
  if (ok) toast(tr('{n} fichier(s) ajouté(s)', { n: ok }), 'success');
}

async function camera() {
  if (!navigator.mediaDevices?.getUserMedia) { toast('Caméra non disponible dans ce navigateur. Utilisez « Importer ».', 'error'); return; }
  let flux = null; let enreg = null; let face = 'environment'; let chrono = 0; let ferme = false;
  const couper = () => flux && flux.getTracks().forEach((t) => t.stop());
  const carte = openModal(`
    <h2 class="modal-titre">${tr('📷 Caméra')}</h2>
    <div class="media-viewer"><video id="cam" autoplay playsinline muted></video></div>
    <p class="form-erreur hidden" role="alert"></p>
    <div class="btn-row centre">
      <button type="button" class="btn-primary" id="cam-photo">${tr('📸 Photo')}</button>
      <button type="button" class="btn-danger" id="cam-video">${tr('⏺️ Filmer')}</button>
      <button type="button" class="btn-secondary" id="cam-tourner">${tr('🔄 Changer de caméra')}</button>
    </div>`, { large: true, fermeture: () => { ferme = true; if (enreg && enreg.state !== 'inactive') enreg.stop(); else couper(); } });
  const video = $('#cam', carte);
  const boutons = $$('.btn-row button', carte);
  const erreur = (m) => { const p = $('.form-erreur', carte); if (p) { p.textContent = tr(m); p.classList.toggle('hidden', !m); } else if (m) toast(m, 'error', 8000); };
  const ouvrir = async () => {
    couper();
    try {
      try { flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: face }, audio: true }); }
      catch (e) { if (e.name === 'NotAllowedError') throw e; flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: face } }); }
      if (ferme) { couper(); return; }
      video.srcObject = flux;
      erreur('');
    } catch (e) {
      erreur(e.name === 'NotAllowedError' ? 'Accès à la caméra refusé. Autorisez-la dans les réglages du navigateur.' : 'Aucune caméra utilisable sur cet appareil.');
    }
  };
  const envoyer = async (blob, ext) => {
    const nom = `${blob.type.startsWith('video') ? 'video' : 'photo'}-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.${ext}`;
    toast('Envoi…');
    try { await ajouterMedia(new File([blob], nom, { type: blob.type.split(';')[0] })); toast('Ajouté à la galerie', 'success'); }
    catch (e) { erreur(e.message); }
  };
  $('#cam-photo', carte).onclick = () => {
    if (!video.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    c.toBlob((b) => b && envoyer(b, 'jpg'), 'image/jpeg', 0.88);
  };
  $('#cam-video', carte).onclick = (e) => {
    const b = e.currentTarget;
    if (enreg && enreg.state === 'recording') { enreg.stop(); return; }
    if (!flux || !window.MediaRecorder) { erreur('Vidéo non disponible dans ce navigateur. Utilisez « Importer ».'); return; }
    const mime = ['video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
    const morceaux = [];
    enreg = new MediaRecorder(flux, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 1500000 });
    enreg.ondataavailable = (x) => x.data.size && morceaux.push(x.data);
    enreg.onstop = () => {
      boutons.forEach((x) => { x.disabled = false; });
      clearInterval(chrono); b.textContent = tr('⏺️ Filmer');
      if (ferme) couper();
      const type = (enreg.mimeType || 'video/webm').split(';')[0];
      if (morceaux.length) envoyer(new Blob(morceaux, { type }), type.includes('mp4') ? 'mp4' : 'webm');
    };
    enreg.start(1000);
    boutons.forEach((x) => { x.disabled = x !== b; });
    const debut = Date.now();
    const dire = () => { const s = Math.floor((Date.now() - debut) / 1000); b.textContent = `⏹️ ${tr('Arrêter')} ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    dire(); chrono = setInterval(dire, 500);
  };
  $('#cam-tourner', carte).onclick = () => { face = face === 'environment' ? 'user' : 'environment'; ouvrir(); };
  await ouvrir();
}

async function voir(r) {
  if (r.genre === 'lien') { const a = analyser(r.url || ''); if (a) openModal(lecteurHtml(a, r.nom), { large: true }); return; }
  const carte = openModal(`<h2 class="modal-titre">${esc(r.nom)}</h2><div class="media-viewer"><p>${tr('Chargement…')}</p></div>`, { large: true });
  const url = await urlFichier(r.fichier).catch(() => '');
  const zone = $('.media-viewer', carte);
  if (zone) zone.innerHTML = !url ? `<p>${tr('Fichier indisponible. Vérifiez votre connexion.')}</p>` : r.genre === 'video' ? `<video src="${esc(url)}" controls autoplay playsinline></video>` : `<img src="${esc(url)}" alt="${esc(r.nom)}">`;
}

async function partager(r) {
  const url = r.genre === 'lien' ? r.url : await urlFichier(r.fichier).catch(() => '');
  if (!url) return toast('Fichier indisponible. Vérifiez votre connexion.', 'error');
  try {
    if (navigator.canShare && url.startsWith('blob:')) {
      const b = await (await fetch(url)).blob();
      const f = new File([b], r.nom, { type: b.type });
      if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: r.nom }); return; }
    } else if (navigator.share) { await navigator.share({ title: r.nom, url }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = url; if (r.genre !== 'lien') a.download = r.nom; a.target = '_blank'; a.rel = 'noopener';
  a.click();
}
const albums = () => [...new Set(donnees.medias.map((m) => m.album).filter(Boolean))].sort((a, b) => a.localeCompare(b));

let affiches = []; // médias visibles à l'écran, pour « Tout choisir »
export const medias = creerModule({
  col: 'medias', titre: 'Médias', singulier: 'média', icone: '📷', vide: 'Aucune photo ni vidéo ici.',
  nom: (r) => r.nom, tri: (a, b) => (b.date || '').localeCompare(a.date || ''),
  texte: (r) => [r.nom, r.album].join(' '),
  filtre: { tous: 'Tous les médias', test: (r, v) => (v === 'publie' ? !!r.publie : v === 'prive' ? !r.publie : r.genre === v), options: [['photo', 'Photos'], ['video', 'Vidéos'], ['lien', 'YouTube, Facebook, TikTok'], ['publie', 'Publiés sur le site'], ['prive', 'Non publiés']] },
  champs: [{ n: 'nom', l: 'Nom', req: true, large: true }, { n: 'album', l: 'Album', large: true }],
  boutons: ' ',
  haut: () => `
    <div class="media-actions">
      <button type="button" class="gros photo" data-do="camera"><span>📸</span>${tr('Prendre une photo')}</button>
      <button type="button" class="gros video" data-do="filmer"><span>🎬</span>${tr('Filmer')}</button>
      <button type="button" class="gros scan" data-do="scan"><span>📄</span>${tr('Scanner')}</button>
      <button type="button" class="gros import" data-do="importer"><span>⬆️</span>${tr('Choisir des fichiers')}</button>
      <button type="button" class="gros lien-reseau" data-do="lien"><span>🔗</span>YouTube · Facebook · TikTok</button>
    </div>
    <p class="depot">${tr('Sur ordinateur, vous pouvez aussi glisser vos photos et vidéos ici.')}</p>
    <div class="selection" role="toolbar" aria-label="${tr('Sélection')}">${choix ? `<strong>${tr('{n} choisi(s)', { n: choix.size })}</strong>
      <button type="button" class="btn-secondary btn-sm" data-do="toutChoisir">☑️ ${tr('Tout choisir')}</button>
      <button type="button" class="btn-primary btn-sm" data-do="publierChoix" ${choix.size ? '' : 'disabled'}>🌐 ${tr('Publier sur le site')}</button>
      <button type="button" class="btn-secondary btn-sm" data-do="retirerChoix" ${choix.size ? '' : 'disabled'}>🔒 ${tr('Retirer du site')}</button>
      <button type="button" class="btn-danger btn-sm" data-do="supprimerChoix" ${choix.size ? '' : 'disabled'}>🗑️ ${tr('Supprimer')}</button>
      <button type="button" class="btn-secondary btn-sm" data-do="finirChoix">✕ ${tr('Terminer')}</button>`
      : `<button type="button" class="btn-primary btn-sm" data-do="choisir">☑️ ${tr('Choisir les fichiers à publier')}</button>`}</div>
    <div class="albums" role="group" aria-label="${tr('Albums')}">
      <button type="button" class="puce ${album ? '' : 'active'}" data-do="album" data-album="">${tr('Tous les albums')}</button>
      ${[...new Set([...albums(), album].filter(Boolean))].map((x) => `<button type="button" class="puce ${x === album ? 'active' : ''}" data-do="album" data-album="${esc(x)}">📂 ${esc(x)}</button>`).join('')}
      <button type="button" class="puce" data-do="nouvelAlbum">➕ ${tr('Nouvel album')}</button>
    </div>`,
  garder: (r) => !album || r.album === album,
  liste(rs, vide, tous = rs) {
    affiches = tous;
    const image = (r) => { if (r.genre !== 'lien') return r.genre === 'video' ? `<video data-media="${esc(r.id)}" muted playsinline preload="metadata"></video><span class="lecture">▶</span>` : `<img data-media="${esc(r.id)}" alt="" loading="lazy">`; const a = analyser(r.url || ''); return a ? vignette(a) : '🔗'; };
    return rs.length ? `<div class="media-grid">${rs.map((r) => `<div class="media-card ${choix?.has(r.id) ? 'coche' : ''}">
      <button type="button" class="thumb" data-do="${choix ? 'cocher' : 'voir'}" data-id="${esc(r.id)}" aria-label="${esc(r.nom)}" ${choix ? `aria-pressed="${choix.has(r.id)}"` : ''}>${image(r)}${choix ? `<span class="marque">${choix.has(r.id) ? '✓' : ''}</span>` : ''}</button>
      <div class="meta"><span class="name">${r.publie ? '🌐 ' : ''}${esc(r.nom)}</span><span class="date">${fmtDate((r.date || '').slice(0, 10))}${r.genre === 'lien' ? ` · ${RESEAUX[r.reseau]?.[0] || ''}` : ` · ${fmtTaille(r.fichier?.taille)}`}</span>
        ${choix ? '' : `<div class="acts">${bouton('modifier', r.id, '✏️', 'Renommer ou ranger')}${bouton('partager', r.id, '📤', 'Partager ou télécharger')}${bouton('publier', r.id, r.publie ? '🔒' : '🌐', r.publie ? 'Retirer de la page publique' : 'Montrer sur la page publique')}${bouton('supprimerMedia', r.id, '🗑️', 'Supprimer', 'danger')}</div>`}</div></div>`).join('')}</div>`
      : `<div class="empty-state"><div class="icon">📷</div><p>${esc(tr(vide))}</p></div>`;
  },
  apres(zone) {
    for (const el of $$('[data-media]', zone)) {
      const r = medias.element(el.dataset.media);
      urlFichier(r?.fichier).then((u) => { if (u) el.src = el.tagName === 'VIDEO' ? u + '#t=0.1' : u; }).catch(() => {});
    }
  },
  faire(a, r, api, b) {
    const lot = async (visible) => {
      if (sansPage()) return;
      b.disabled = true;
      const l = donnees.medias.filter((x) => choix.has(x.id) && !!x.publie !== visible);
      choix = null;
      if (l.length) await publierPlusieurs(l, visible); else toast(visible ? 'Ces fichiers sont déjà sur le site.' : 'Ces fichiers ne sont pas sur le site.');
      api.rafraichir();
    };
    const actions = {
      camera: () => camera(), filmer: () => camera(),
      importer: () => $('#import-media').click(), lien: () => ajouterLien(),
      scan: async () => { const l = await scanner({ sortie: 'jpg', nom: 'scan' }); if (l.length) preparer(l); },
      choisir: () => { choix = new Set(); api.rafraichir(); }, finirChoix: () => { choix = null; api.rafraichir(); },
      cocher: () => { if (!choix.delete(r.id)) choix.add(r.id); api.rafraichir(); $(`.thumb[data-id="${CSS.escape(r.id)}"]`)?.focus({ preventScroll: true }); },
      toutChoisir: () => { choix = new Set(choix.size === affiches.length ? [] : affiches.map((x) => x.id)); api.rafraichir(); },
      publierChoix: () => lot(true), retirerChoix: () => lot(false),
      supprimerChoix: () => {
        const l = donnees.medias.filter((x) => choix.has(x.id));
        if (!confirm(tr('Mettre {n} fichier(s) à la corbeille ?', { n: l.length }))) return;
        l.forEach((x) => { mettreCorbeille('medias', { ...x, publie: false }); if (x.publie && donnees.page) retirer(x); });
        choix = null; api.rafraichir(); toast('Déplacé dans la corbeille', 'success');
      },
      album: () => { album = b.dataset.album; api.rafraichir(); },
      nouvelAlbum: () => { const n = (prompt(tr('Nom du nouvel album :')) || '').trim().slice(0, 60); if (n) { album = n; api.rafraichir(); } },
      voir: () => voir(r), partager: () => partager(r),
      publier: async () => {
        if (sansPage()) return;
        b.disabled = true;
        try { await publierMedia(r, !r.publie); toast(r.publie ? 'Retiré de la page publique' : 'Visible sur la page publique', 'success'); }
        catch (e) { console.error(e); toast('Publication impossible. Vérifiez internet et les règles Firebase.', 'error'); b.disabled = false; }
      },
      supprimerMedia: () => { if (api.effacer({ ...r, publie: false }) && r.publie && donnees.page) retirer(r); }
    };
    if (!actions[a]) return false;
    actions[a]();
    return true;
  }
});
const rendreBase = medias.rendre;
medias.rendre = (el) => {
  choix = null;
  rendreBase(el);
  el.insertAdjacentHTML('beforeend', '<input type="file" id="import-media" class="visuel-cache" accept="image/*,video/*" multiple tabindex="-1" aria-hidden="true"><p id="progression" class="progression" role="status" hidden></p>');
  $('#import-media', el).onchange = (e) => { const l = [...e.target.files]; e.target.value = ''; preparer(l); };
  const zone = $('#liste', el);
  zone.ondragover = (e) => { e.preventDefault(); zone.classList.add('survol'); };
  zone.ondragleave = () => zone.classList.remove('survol');
  zone.ondrop = (e) => { e.preventDefault(); zone.classList.remove('survol'); preparer([...e.dataTransfer.files]); };
};

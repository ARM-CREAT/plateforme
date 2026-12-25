/* BOUA Admin — Pages ouvertes avec un lien secret, sans compte :
   /s/…  lire et signer un contrat ou un devis      /c/…  espace client (devis et factures) */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getFirestore, collection, doc, getDoc, getDocs, updateDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-lite.js';
import { tr, traduirePage } from './modules/langue.js';
import { $, esc, lignesHtml, fmtDate, fmtMoney, setDevise, badge, today, arrondi, table, bouton, apercu, imprimer, openModal, closeModal } from './modules/outils.js';
import { firebaseConfig } from './modules/config.js';
import { documentHtml, totaux, logoHtml, imageSure } from './modules/document.js';

const db = getFirestore(initializeApp(firebaseConfig));
const zone = $('#pp');
const [genre, cle = ''] = location.pathname.split('/').filter(Boolean);
const [owner, code] = cle.split('.');
traduirePage();
const ecran = (titre, texte) => { zone.innerHTML = `<div class="pp-attente"><h1>${tr(titre)}</h1><p>${tr(texte)}</p></div>`; };
const invalide = () => ecran('Lien non valable', 'Ce lien n’existe pas ou a été retiré. Demandez un nouveau lien à l’entreprise.');

/* ---------- Signature ---------- */
async function signer() {
  const r = doc(db, 'users', owner, 'signatures', code);
  const s = await getDoc(r);
  if (!s.exists()) return invalide();
  const d = s.data();
  const e = d.entreprise || {};
  setDevise(e.devise);
  $('#pp-nom').textContent = e.nom;
  document.title = `${d.titre} – ${e.nom}`;
  const corps = d.type === 'devis' ? documentHtml(d.document, e)
    : `${logoHtml(e.logo)}<div class="from-to"><strong>${esc(e.nom)}</strong>${[e.nif && `NIF : ${e.nif}`, e.adresse].filter(Boolean).map(lignesHtml).join('<br>')}</div><h1>${esc(d.titre)}</h1><p><strong>${tr('Client')} : ${esc(d.client)}</strong></p><p>${lignesHtml(d.corps)}</p>`;
  const preuve = (x) => {
    const quand = x.signeLe?.toDate ? x.signeLe.toDate().toLocaleString() : new Date().toLocaleString();
    return x.statut === 'signe'
      ? `<div class="preuve"><strong>✍️ ${tr('Signé par')} ${esc(x.signataire)}</strong><br>${esc(quand)}<br>${imageSure(x.signature) ? `<img class="signature-img" src="${imageSure(x.signature)}" alt="">` : ''}<br><small>${tr('Référence')} : ${esc(code)}</small></div>`
      : `<div class="preuve"><strong>✖️ ${tr('Refusé par')} ${esc(x.signataire)}</strong><br>${esc(quand)}${x.motif ? `<br>${lignesHtml(x.motif)}` : ''}</div>`;
  };
  const fini = (x) => {
    zone.innerHTML = `<section>${x.nouveau ? `<div class="pp-merci"><h2>${tr(x.statut === 'signe' ? 'Document signé. Merci !' : 'Votre refus a été envoyé.')}</h2></div>` : ''}<p class="espace"><button type="button" class="pp-btn" id="s-imprimer">🖨️ ${tr('Imprimer / Enregistrer en PDF')}</button></p><div class="paper">${corps}${preuve(x)}</div></section>`;
    $('#s-imprimer').onclick = () => imprimer(`<div class="paper">${corps}${preuve(x)}</div>`, d.titre);
    window.scrollTo(0, 0);
  };
  if (d.statut !== 'attente') return fini(d);
  zone.innerHTML = `<section><div class="paper">${corps}</div></section>
    <section class="bloc"><h2>✍️ ${tr('Votre signature')}</h2><form id="form-sign" class="form-grid">
      <div class="form-field large"><label for="s-nom">${tr('Votre nom complet')} *</label><input class="input" id="s-nom" maxlength="120" autocomplete="name" required></div>
      <div class="large"><p>${tr('Signez dans le cadre avec le doigt ou la souris.')}</p><canvas id="sig" class="signature-zone" width="600" height="200" aria-label="${tr('Zone de signature')}"></canvas><button type="button" class="btn-secondary btn-sm" id="s-effacer">${tr('Effacer')}</button></div>
      <label class="large accord"><input type="checkbox" id="s-ok"> ${tr('J’ai lu ce document et j’accepte son contenu.')}</label>
      <p class="form-erreur large hidden" role="alert"></p>
      <div class="form-actions large"><button type="button" class="btn-secondary" id="s-refuser">${tr('Refuser')}</button><button type="submit" class="pp-btn">${tr('Signer')}</button></div></form></section>`;
  const c = $('#sig'); const g = c.getContext('2d'); let trace = false; let signe = false;
  g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#0f172a';
  const pos = (ev) => { const b = c.getBoundingClientRect(); return [(ev.clientX - b.left) * c.width / b.width, (ev.clientY - b.top) * c.height / b.height]; };
  c.onpointerdown = (ev) => { c.setPointerCapture(ev.pointerId); trace = true; g.beginPath(); g.moveTo(...pos(ev)); };
  c.onpointermove = (ev) => { if (trace) { signe = true; g.lineTo(...pos(ev)); g.stroke(); } };
  c.onpointerup = c.onpointercancel = () => { trace = false; };
  $('#s-effacer').onclick = () => { g.clearRect(0, 0, c.width, c.height); signe = false; };
  const erreur = (m) => { const p = $('#form-sign .form-erreur'); p.textContent = tr(m); p.classList.toggle('hidden', !m); };
  const envoyer = async (v) => {
    erreur('');
    zone.querySelectorAll('#form-sign button').forEach((b) => { b.disabled = true; });
    try { await updateDoc(r, { ...v, signeLe: serverTimestamp() }); fini({ ...d, ...v, nouveau: true }); }
    catch (x) { console.error(x); erreur('Envoi impossible. Vérifiez internet, ou rechargez la page : le document a peut-être déjà reçu une réponse.'); zone.querySelectorAll('#form-sign button').forEach((b) => { b.disabled = false; }); }
  };
  $('#form-sign').onsubmit = (ev) => {
    ev.preventDefault();
    const nom = $('#s-nom').value.trim();
    if (!nom) return erreur('Le nom est obligatoire.');
    if (!signe) return erreur('Signez d’abord dans le cadre.');
    if (!$('#s-ok').checked) return erreur('Cochez la case pour confirmer que vous acceptez.');
    envoyer({ statut: 'signe', signataire: nom, signature: c.toDataURL('image/png'), motif: '' });
  };
  $('#s-refuser').onclick = () => {
    const nom = $('#s-nom').value.trim();
    if (!nom) return erreur('Écrivez d’abord votre nom.');
    const motif = prompt(tr('Pourquoi refusez-vous ? (facultatif)'));
    if (motif !== null) envoyer({ statut: 'refuse', signataire: nom, signature: '', motif: motif.slice(0, 1000) });
  };
}

/* ---------- Espace client ---------- */
const STATUTS = { envoyee: ['À payer', 'info'], payee: ['Payée', 'success'], rectifiee: ['Annulée', 'warn'], rectificative: ['Rectificative', 'warn'], acceptee: ['Accepté', 'success'], refusee: ['Refusé', 'danger'] };
async function espaceClient() {
  const s = await getDoc(doc(db, 'users', owner, 'portails', code));
  if (!s.exists()) return invalide();
  const p = s.data(); const e = p.entreprise || {};
  setDevise(e.devise);
  $('#pp-nom').textContent = e.nom;
  document.title = `${p.client} – ${e.nom}`;
  const l = (await getDocs(collection(db, 'users', owner, 'portails', code, 'documents'))).docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const du = l.filter((f) => f.type === 'facture' && f.statut === 'envoyee');
  const etat = (f) => f.type === 'devis' && f.statut === 'envoyee' ? ['En attente', 'info'] : f.statut === 'envoyee' && f.echeance && f.echeance < today() ? ['En retard', 'danger'] : STATUTS[f.statut] || [f.statut, 'info'];
  const liste = (t) => table(l.filter((f) => f.type === t), [
    { label: 'Numéro', render: (f) => `<strong class="insecable">${esc(f.numero)}</strong>` }, { label: 'Date', render: (f) => fmtDate(f.date) }, { label: t === 'devis' ? 'Validité' : 'Échéance', render: (f) => fmtDate(f.echeance) },
    { label: 'Montant', render: (f) => `<strong>${fmtMoney(totaux(f).net)}</strong>` }, { label: 'Statut', render: (f) => badge(...etat(f)) },
    { label: 'Actions', render: (f) => `<div class="actions">${bouton('voir', f.id, '🖨️', 'Voir, imprimer ou PDF')}${t === 'devis' && f.signature ? `<a class="btn-secondary btn-sm" href="/s/${esc(owner)}.${esc(f.signature)}">✍️ ${tr(f.statut === 'envoyee' ? 'Signer' : 'Signature')}</a>` : ''}</div>` }
  ], 'Rien pour le moment.');
  zone.innerHTML = `<section class="pp-hero">${logoHtml(e.logo)}<h1>${esc(p.client)}</h1><p>${tr('Vos devis et factures')} — ${esc(e.nom)}</p></section>
    <section id="app-client">${du.length ? `<p class="resume">${tr('Reste à payer :')} <strong>${fmtMoney(arrondi(du.reduce((x, f) => x + totaux(f).net, 0)))}</strong></p>` : ''}
      <h2>🧾 ${tr('Factures')}</h2>${liste('facture')}<h2 class="espace">📄 ${tr('Devis')}</h2>${liste('devis')}</section>
    <section><h2>${tr('Contact')}</h2><ul class="pp-contact">${[e.telephone && `📞 <a dir="ltr" href="tel:${esc(String(e.telephone).replace(/[^\d+]/g, ''))}">${esc(e.telephone)}</a>`, e.email && `✉️ <a href="mailto:${esc(e.email)}">${esc(e.email)}</a>`].filter(Boolean).map((x) => `<li>${x}</li>`).join('')}</ul></section>`;
  zone.onclick = (ev) => { const f = l.find((x) => x.id === ev.target.closest('[data-do=voir]')?.dataset.id); if (f) apercu(documentHtml(f, e), f.numero); };
}

document.addEventListener('click', (e) => { if (e.target.closest('[data-action=close-modal]')) closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
(async () => {
  if (!/^[A-Za-z0-9]{10,60}$/.test(owner || '') || !/^[a-z2-7]{32}$/.test(code || '')) return invalide();
  try { await (genre === 's' ? signer() : espaceClient()); }
  catch (e) { console.error(e); if (e.code === 'permission-denied') invalide(); else ecran('Connexion impossible', 'Vérifiez votre connexion internet puis rechargez la page.'); }
})();

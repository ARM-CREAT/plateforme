/* BOUA Admin — Page publique d'une entreprise (visiteurs, sans compte) */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-lite.js';
import { tr, traduirePage } from './modules/langue.js';
import { $, $$, esc, lignesHtml, fmtDate, badge, today, openModal, closeModal } from './modules/outils.js';
import { firebaseConfig } from './modules/config.js';
import { analyser, vignette, lecteurHtml } from './modules/reseaux.js';
import { heuresDuJour, joursOuverts, idCreneau } from './modules/creneaux.js';

const db = getFirestore(initializeApp(firebaseConfig));
const zone = $('#pp');
const ico = (n) => `<svg class="ico" aria-hidden="true"><use href="/icones/menu.svg#${n}"></use></svg>`;
const imageSure = (u) => (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(u || '') ? u : '');
const slug = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '').toLowerCase();
const TYPES = [['contact', 'Question'], ['devis', 'Demande de devis'], ['rdv', 'Rendez-vous'], ['reclamation', 'Réclamation']];
const STATUTS = { nouvelle: ['Reçue', 'info'], en_cours: ['En cours', 'warn'], traitee: ['Traitée', 'success'], refusee: ['Refusée', 'danger'] };
const urlSure = (u) => (/^(https:\/\/firebasestorage\.googleapis\.com\/|data:(image|video)\/)/.test(u || '') ? u : '');
traduirePage();

function introuvable(reseau) {
  zone.innerHTML = `<div class="pp-attente"><h1>${tr(reseau ? 'Connexion impossible' : 'Page introuvable')}</h1><p>${tr(reseau ? 'Vérifiez votre connexion internet puis rechargez la page.' : 'Cette page n’existe pas ou n’est pas en ligne.')}</p></div>`;
}
async function demarrer() {
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) return introuvable();
  let p;
  try { const s = await getDoc(doc(db, 'pages', slug)); if (!s.exists() || !s.data().publie) return introuvable(); p = s.data(); }
  catch (e) { console.error(e); return introuvable(e.code === 'unavailable'); }
  document.title = p.nom;
  document.body.dataset.couleur = p.couleur || 'bleu';
  $('#pp-nom').textContent = p.nom;
  const logo = p.logoPublic === false ? '' : imageSure(p.logo);
  if (logo) { $('#pp-logo').src = logo; $('#pp-logo').hidden = false; }
  const services = (p.services || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const tel = (p.telephone || '').replace(/[^\d+]/g, ''); const wa = (p.whatsapp || '').replace(/\D/g, '');
  zone.innerHTML = `
    <section class="pp-hero"><div><h1>${esc(p.nom)}</h1>${p.slogan ? `<p>${esc(p.slogan)}</p>` : ''}
      <div class="btn-row"><a class="pp-btn fort" href="#demande">${ico('mail')} ${tr('Envoyer une demande')}</a>${p.resaActif ? `<a class="pp-btn clair" href="#reserver">${ico('calendar-days')} ${tr('Réserver un rendez-vous')}</a>` : ''}
      ${tel ? `<a class="pp-btn clair" href="tel:${esc(tel)}">${ico('phone')} ${tr('Appeler')}</a>` : ''}${wa ? `<a class="pp-btn clair" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">${ico('message-circle')} WhatsApp</a>` : ''}</div></div>
      ${logo ? `<img class="pp-logo" src="${logo}" alt="">` : ''}
      <svg class="pp-arc" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true"><path d="M0 120V96C340 18 780 6 1200 62V120Z"/><path class="trait" d="M0 96C340 18 780 6 1200 62"/></svg></section>
    ${services.length ? `<section><h2>${tr('Nos services')}</h2><ul class="pp-services">${services.map((x) => `<li>${ico('check')}<span>${esc(x)}</span></li>`).join('')}</ul></section>` : ''}
    ${p.description ? `<section class="pp-presentation"><p class="pp-texte">${lignesHtml(p.description)}</p></section>` : ''}
    <section id="galerie" hidden><h2>${tr('Photos et vidéos')}</h2><div class="media-grid"></div></section>
    ${p.resaActif ? `<section id="reserver"><h2>${tr('Réserver un rendez-vous')}</h2><p>${tr('Choisissez un jour puis une heure libre.')}</p><div id="r-jours" class="albums"></div><div id="r-heures" class="albums" role="status"></div></section>` : ''}
    <section id="demande"><h2>${tr('Envoyer une demande')}</h2>
      <form id="form-demande" class="form-grid">
        <p id="v-creneau" class="large creneau-choisi" hidden>📅 ${tr('Rendez-vous choisi :')} <strong><span></span></strong> <button type="button" class="btn-lien">${tr('Retirer')}</button></p>
        <div class="form-field"><label for="v-nom">${tr('Votre nom')} *</label><input id="v-nom" class="input" maxlength="100" autocomplete="name" required></div>
        <div class="form-field"><label for="v-type">${tr('Type de demande')}</label><select id="v-type" class="input">${TYPES.map(([v, l]) => `<option value="${v}">${esc(tr(l))}</option>`).join('')}</select></div>
        <div class="form-field"><label for="v-email">${tr('Email')}</label><input id="v-email" type="email" class="input" maxlength="120" autocomplete="email"></div>
        <div class="form-field"><label for="v-tel">${tr('Téléphone')}</label><input id="v-tel" type="tel" class="input" maxlength="40" autocomplete="tel"></div>
        <div class="form-field"><label for="v-date">${tr('Date souhaitée (facultatif)')}</label><input id="v-date" type="date" class="input" min="${today()}"></div>
        <div class="form-field large"><label for="v-msg">${tr('Votre message')} *</label><textarea id="v-msg" class="input" rows="5" maxlength="3000" required></textarea></div>
        <div class="piege" aria-hidden="true"><label for="v-site">Site</label><input id="v-site" tabindex="-1" autocomplete="off"></div>
        <label class="large accord"><input type="checkbox" id="v-ok" required> ${tr('J’accepte que ces informations soient transmises à {nom} pour traiter ma demande.', { nom: esc(p.nom) })}</label>
        <p class="form-erreur large hidden" role="alert"></p>
        <div class="form-actions large"><button type="submit" class="pp-btn">${tr('Envoyer')}</button></div></form></section>
    <section><h2>${tr('Suivre ma demande')}</h2><form id="form-suivi" class="pp-suivi"><input class="input" id="v-code" aria-label="${tr('Code de suivi')}" placeholder="${tr('Code de suivi')}" maxlength="40" dir="ltr" required><button type="submit" class="pp-btn">${tr('Voir')}</button></form><div id="suivi" role="status"></div></section>
    <section><h2>${tr('Contact')}</h2><ul class="pp-contact">${[p.adresse && `${ico('map-pin')}<a href="https://www.google.com/maps/search/?api=1&query=${esc(encodeURIComponent(p.adresse))}" target="_blank" rel="noopener">${esc(p.adresse)}</a>`, p.horaires && `${ico('clock')}<span>${esc(p.horaires)}</span>`, tel && `${ico('phone')}<a dir="ltr" href="tel:${esc(tel)}">${esc(p.telephone)}</a>`, p.email && `${ico('mail')}<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>`].filter(Boolean).map((x) => `<li>${x}</li>`).join('')}</ul></section>
    <nav class="pp-barre" aria-label="${tr('Contact')}">${tel ? `<a href="tel:${esc(tel)}">${ico('phone')}<span>${tr('Appeler')}</span></a>` : ''}${wa ? `<a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">${ico('message-circle')}<span>WhatsApp</span></a>` : ''}<a class="fort" href="#demande">${ico('mail')}<span>${tr('Demande')}</span></a></nav>`;
  galerie();
  if (p.resaActif) reserver(p);
  $('#form-demande').onsubmit = envoyer;
  $('#form-suivi').onsubmit = (e) => { e.preventDefault(); suivre($('#v-code').value.trim()); };
  const code = new URLSearchParams(location.search).get('suivi');
  if (code) { $('#v-code').value = code; suivre(code); $('#form-suivi').scrollIntoView(); }
}
let creneau = '';
const locale2 = document.documentElement.lang === 'ar' ? 'ar-u-nu-latn' : document.documentElement.lang;
async function reserver(p) {
  const zj = $('#r-jours'); const zh = $('#r-heures');
  let pris;
  try { pris = new Set((await getDocs(collection(db, 'pages', slug, 'creneaux'))).docs.map((d) => d.id)); }
  catch (e) { console.warn(e); zh.innerHTML = `<p>${tr('Réservation indisponible pour le moment. Utilisez le formulaire.')}</p>`; return; }
  const maintenant = new Date(Date.now() + 3600000); // au moins une heure à l'avance
  const libres = (j) => heuresDuJour(p, j).filter((h) => !pris.has(idCreneau(j, h)) && new Date(`${j}T${h}`) > maintenant);
  const jours = joursOuverts(p, 45).filter((j) => libres(j).length).slice(0, 14);
  if (!jours.length) { zh.innerHTML = `<p>${tr('Aucun créneau libre pour le moment. Utilisez le formulaire.')}</p>`; return; }
  const choisirJour = (j) => {
    zj.innerHTML = jours.map((x) => `<button type="button" class="puce ${x === j ? 'active' : ''}" data-j="${x}" aria-pressed="${x === j}">${esc(new Date(`${x}T12:00`).toLocaleDateString(locale2, { weekday: 'short', day: 'numeric', month: 'short' }))}</button>`).join('');
    zh.innerHTML = libres(j).map((h) => `<button type="button" class="puce" data-h="${h}"><bdi>${h}</bdi></button>`).join('');
    zj.onclick = (e) => { const b = e.target.closest('[data-j]'); if (b) choisirJour(b.dataset.j); };
    zh.onclick = (e) => {
      const b = e.target.closest('[data-h]'); if (!b) return;
      $$('[data-h]', zh).forEach((x) => x.classList.toggle('active', x === b));
      creneau = idCreneau(j, b.dataset.h);
      $('#v-type').value = 'rdv'; $('#v-date').value = j;
      $('#v-creneau').hidden = false;
      $('#v-creneau span').textContent = `${fmtDate(j)} · ${b.dataset.h}`;
      $('#demande').scrollIntoView({ behavior: 'smooth' }); $('#v-nom').focus({ preventScroll: true });
    };
  };
  choisirJour(jours[0]);
  $('#v-creneau button').onclick = () => { creneau = ''; $('#v-creneau').hidden = true; $$('[data-h]', zh).forEach((x) => x.classList.remove('active')); };
}
async function galerie() {
  try {
    const s = await getDocs(collection(db, 'pages', slug, 'medias'));
    const l = s.docs.map((d) => d.data()).map((m) => (m.genre === 'lien' ? { ...m, res: analyser(String(m.url || '')) } : { ...m, src: urlSure(m.url || m.data) })).filter((m) => m.src || m.res).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    if (!l.length) return;
    const g = $('#galerie'); g.hidden = false;
    $('.media-grid', g).innerHTML = l.map((m, i) => `<button type="button" class="thumb media-card" data-i="${i}" aria-label="${esc(m.nom)}">${m.res ? vignette(m.res) : m.genre === 'video' ? `<video src="${esc(m.src)}#t=0.1" muted playsinline preload="metadata"></video><span class="lecture">▶</span>` : `<img src="${esc(m.src)}" alt="${esc(m.nom)}" loading="lazy">`}</button>`).join('');
    $$('[data-i]', g).forEach((b) => { b.onclick = () => { const m = l[b.dataset.i]; if (m.res) { openModal(lecteurHtml(m.res, m.nom), { large: true }); return; } openModal(`<div class="media-viewer">${m.genre === 'video' ? `<video src="${esc(m.src)}" controls autoplay playsinline></video>` : `<img src="${esc(m.src)}" alt="${esc(m.nom)}">`}</div>`, { large: true }); }; });
  } catch (e) { console.warn(e); }
}
async function envoyer(e) {
  e.preventDefault();
  const f = e.target; const b = $('[type=submit]', f); const er = $('.form-erreur', f);
  const v = (id) => $('#v-' + id).value.trim();
  const erreur = (m) => { er.textContent = tr(m); er.classList.toggle('hidden', !m); };
  erreur('');
  if (!v('nom') || !v('msg')) return erreur('Le nom et le message sont obligatoires.');
  if (!v('email') && !v('tel')) return erreur('Indiquez un email ou un téléphone pour que l’on puisse vous répondre.');
  if (v('site')) return; // robot
  b.disabled = true;
  try {
    const r = doc(collection(db, 'pages', slug, 'demandes'));
    const demande = { nom: v('nom'), email: v('email'), telephone: v('tel'), type: v('type'), souhait: v('date'), message: v('msg'), statut: 'nouvelle', creeLe: serverTimestamp() };
    if (creneau) {
      const lot = writeBatch(db);
      lot.set(r, { ...demande, type: 'rdv', souhait: creneau.slice(0, 10), creneau });
      lot.set(doc(db, 'pages', slug, 'creneaux', creneau), { origine: 'visiteur', demande: r.id });
      await lot.commit();
    } else await setDoc(r, demande);
    f.outerHTML = `<div class="pp-merci"><h3>✅ ${tr('Demande envoyée')}</h3><p>${tr('Gardez ce code pour suivre la réponse :')}</p><p class="code" dir="ltr">${esc(r.id)}</p><p><a class="lien" href="?suivi=${esc(r.id)}">${tr('Lien de suivi')}</a></p></div>`;
  } catch (x) { console.error(x); erreur(creneau && x.code === 'permission-denied' ? 'Ce créneau vient d’être pris. Rechargez la page et choisissez-en un autre.' : 'Envoi impossible. Vérifiez votre connexion puis réessayez.'); b.disabled = false; }
}
async function suivre(code) {
  const z = $('#suivi');
  if (!/^[A-Za-z0-9]{20}$/.test(code)) { z.innerHTML = `<p class="form-erreur">${tr('Ce code n’est pas valide.')}</p>`; return; }
  try {
    const s = await getDoc(doc(db, 'pages', slug, 'suivi', code));
    const d = s.data();
    const [l, g] = STATUTS[d?.statut] || STATUTS.nouvelle;
    z.innerHTML = d ? `<p>${badge(l, g)} <small>${fmtDate((d.maj || '').slice(0, 10))}</small></p>${d.reponse ? `<blockquote class="message">${lignesHtml(d.reponse)}</blockquote>` : ''}` : `<p>${tr('Pas encore de réponse pour ce code. Revenez plus tard.')}</p>`;
  } catch (x) { console.error(x); z.innerHTML = `<p class="form-erreur">${tr('Connexion impossible')}</p>`; }
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-action=close-modal]') || e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
demarrer();

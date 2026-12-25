/* BOUA Admin — Page publique de l'entreprise et demandes des visiteurs */
import { tr } from './langue.js';
import { $, esc, lignesHtml, fmtDate, badge, bouton, openModal, closeModal, toast, imprimer } from './outils.js';
import { donnees, enregistrerPage, repondreDemande, supprimerDemande, enregistrer, peutModifier } from '../cloud.js';
import { creerModule, champHtml, lireFormulaire } from './crud.js';
import qrcode from '../vendor/qrcode.js';

export const adressePage = (slug) => `${location.origin}/p/${slug}`;
const versSlug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
export function qrSvg(texte) {
  const q = qrcode(0, 'M'); q.addData(texte); q.make();
  return q.createSvgTag({ cellSize: 5, margin: 10, scalable: true });
}

/* ---------- Page publique ---------- */
const champs = [
  { n: 'nom', l: 'Nom affiché', req: true, max: 120 },
  { n: 'slogan', l: 'Slogan', max: 160 },
  { n: 'description', l: 'Présentation', t: 'textarea', large: true, rows: 5, max: 4000 },
  { n: 'services', l: 'Services (un par ligne)', t: 'textarea', large: true, rows: 5, max: 3000 },
  { n: 'telephone', l: 'Téléphone public', t: 'tel', max: 40 },
  { n: 'whatsapp', l: 'WhatsApp (avec indicatif, ex. +34…)', t: 'tel', max: 40 },
  { n: 'email', l: 'Email public', t: 'email', max: 120 },
  { n: 'adresse', l: 'Adresse ou zone desservie', max: 300 },
  { n: 'horaires', l: 'Horaires', max: 300 },
  { n: 'couleur', l: 'Couleur', t: 'select', options: [['bleu', 'Bleu et orange'], ['vert', 'Vert'], ['rouge', 'Rouge'], ['noir', 'Noir']] },
  { n: 'logoPublic', l: 'Logo de l’entreprise', t: 'select', options: [['oui', 'Affiché sur la page'], ['non', 'Caché']] },
  { n: 'resaActif', l: 'Réservation en ligne', t: 'select', options: [['non', 'Non'], ['oui', 'Oui, les visiteurs choisissent un créneau']] },
  { n: 'resaJours', l: 'Jours ouverts', t: 'select', options: [['12345', 'Lundi à vendredi'], ['123456', 'Lundi à samedi'], ['1234567', 'Tous les jours'], ['67', 'Week-end']] },
  { n: 'resaDebut', l: 'Première heure', t: 'time', def: '09:00' },
  { n: 'resaFin', l: 'Dernière heure', t: 'time', def: '17:00' },
  { n: 'resaDuree', l: 'Durée d’un rendez-vous (minutes)', t: 'select', options: [['30', '30'], ['60', '60'], ['15', '15'], ['45', '45'], ['90', '90'], ['120', '120']], def: '60' },
  { n: 'publie', l: 'Visibilité', t: 'select', options: [['oui', 'En ligne, visible par tous'], ['non', 'Hors ligne']] }
];
let zone = null;
export const page = {
  titre: 'Page publique',
  rafraichir() { if (zone?.isConnected && zone.dataset.slug !== (donnees.page?.slug || '')) page.rendre(zone); },
  rendre(el) {
    zone = el;
    const p = donnees.page; const e = donnees.entreprise;
    el.dataset.slug = p?.slug || '';
    const v = p ? { ...p, publie: p.publie ? 'oui' : 'non', resaActif: p.resaActif ? 'oui' : 'non', logoPublic: p.logoPublic === false ? 'non' : 'oui' } : { nom: e.nom === 'Mon Entreprise' ? '' : e.nom, telephone: '', email: '', publie: 'oui' };
    const url = p && adressePage(p.slug);
    el.innerHTML = `
      ${p ? `<section class="bloc lien-public"><div><h2>🌐 ${tr('Votre page est ici')}</h2><p><a class="lien" href="${esc(url)}" target="_blank" rel="noopener" dir="ltr">${esc(url)}</a></p>
        <p>${p.publie ? badge('En ligne', 'success') : badge('Hors ligne', 'warn')}</p>
        <div class="btn-row"><button type="button" class="btn-primary" data-do="partager">📤 ${tr('Partager le lien')}</button><button type="button" class="btn-secondary" data-do="qr">🖨️ ${tr('Imprimer le QR code')}</button></div></div>
        <div class="qr">${qrSvg(url)}</div></section>`
        : `<section class="bloc"><h2>🌐 ${tr('Créez votre page publique')}</h2><p class="aide sans">${tr('Vos clients y voient vos services et vos photos, et vous envoient des demandes. Elles arrivent dans le menu « Demandes ».')}</p></section>`}
      <section class="bloc"><form id="form-page" class="form-grid">
        ${p ? '' : `<div class="form-field large"><label for="f-slug">${tr('Adresse de la page')} *</label><div class="adresse" dir="ltr"><span>${esc(location.host)}/p/</span><input class="input" id="f-slug" name="slug" required minlength="3" maxlength="40" pattern="[a-z0-9][a-z0-9\\-]*[a-z0-9]" value="${esc(versSlug(v.nom))}"></div><small>${tr('Lettres minuscules, chiffres et tirets. Elle ne pourra plus changer.')}</small></div>`}
        ${champs.map((c) => champHtml(c, v[c.n] ?? c.def)).join('')}
        <p class="aide sans large">${tr('Photos, vidéos et liens YouTube, Facebook ou TikTok : choisissez dans « Médias » ce que vous montrez ici.')} <a class="lien" href="#/medias">${tr('Ouvrir les médias')}</a></p>
        <p class="form-erreur large hidden" role="alert"></p>
        <div class="form-actions large"><button type="submit" class="btn-primary">${tr(p ? 'Enregistrer' : 'Créer ma page')}</button></div></form></section>`;
    if (!p) { const n = $('#f-nom', el); const s = $('#f-slug', el); let touche = false; s.oninput = () => { touche = true; }; n.oninput = () => { if (!touche) s.value = versSlug(n.value); }; }
    $('#form-page', el).onsubmit = async (ev) => {
      ev.preventDefault();
      const f = ev.target; const b = $('[type=submit]', f); const er = $('.form-erreur', f);
      const o = lireFormulaire(f, champs);
      b.disabled = true; er.classList.add('hidden');
      try { await enregistrerPage(p ? p.slug : f.elements.slug.value, { ...o, publie: o.publie === 'oui', resaActif: o.resaActif === 'oui', logoPublic: o.logoPublic === 'oui', logo: o.logoPublic === 'oui' ? donnees.entreprise.logo || '' : '' }); toast('Page publique enregistrée', 'success'); }
      catch (x) { console.error(x); er.textContent = tr(x.code ? 'Firebase refuse l’enregistrement : publiez les nouvelles règles (firestore.rules).' : x.message); er.classList.remove('hidden'); }
      b.disabled = false;
    };
    el.onclick = async (ev) => {
      const a = ev.target.closest('[data-do]')?.dataset.do;
      if (a === 'qr') imprimer(`<div class="paper affiche"><h1>${esc(p.nom)}</h1><div class="qr">${qrSvg(url)}</div><p dir="ltr">${esc(url)}</p></div>`, 'QR ' + p.slug);
      if (a === 'partager') {
        try { if (navigator.share) await navigator.share({ title: p.nom, url }); else { await navigator.clipboard.writeText(url); toast('Lien copié', 'success'); } }
        catch (x) { if (x.name !== 'AbortError') toast(url); }
      }
    };
  }
};

/* ---------- Demandes reçues ---------- */
export const TYPES = [['contact', 'Question'], ['devis', 'Demande de devis'], ['rdv', 'Rendez-vous'], ['reclamation', 'Réclamation']];
const STATUTS = [['nouvelle', 'Nouvelle'], ['en_cours', 'En cours'], ['traitee', 'Traitée'], ['refusee', 'Refusée']];
const GENRE = { nouvelle: 'danger', en_cours: 'info', traitee: 'success', refusee: 'warn' };
const lib = (l, v) => (l.find((x) => x[0] === v) || [0, v])[1];
const reponse = [{ n: 'statut', l: 'Statut', t: 'select', options: STATUTS }, { n: 'reponse', l: 'Réponse visible par le visiteur', t: 'textarea', large: true, rows: 5, max: 3000 }];

const heureDe = (d) => `${d.creneau.slice(11, 13)}:${d.creneau.slice(13, 15)}`;
function ouvrir(d) {
  const carte = openModal(`<h2 class="modal-titre">${esc(tr(lib(TYPES, d.type)))} — ${esc(d.nom)}</h2>
    <p>${[d.email && `<a class="lien" href="mailto:${esc(encodeURIComponent(d.email).replace('%40', '@'))}">${esc(d.email)}</a>`, d.telephone && `<a class="lien" dir="ltr" href="tel:${esc(d.telephone.replace(/[^\d+]/g, ''))}">${esc(d.telephone)}</a>`].filter(Boolean).join(' · ')}</p>
    ${d.souhait ? `<p>📅 ${tr('Date souhaitée')} : <strong>${fmtDate(d.souhait)}${d.creneau ? ` · ${heureDe(d)}` : ''}</strong></p>` : ''}
    ${d.creneau && !d.rdv && d.statut !== 'refusee' ? `<p class="aide sans">${tr('Créneau réservé en ligne. Si vous répondez « En cours » ou « Traitée », il est ajouté à l’agenda. « Refusée » le libère.')}</p>` : ''}
    <blockquote class="message">${lignesHtml(d.message)}</blockquote>
    <div class="btn-row">${d.souhait && !d.creneau ? `<button type="button" class="btn-secondary btn-sm" id="d-rdv">📅 ${tr('Mettre à l’agenda')}</button>` : ''}</div>
    <form id="form-rep" class="form-grid espace">${reponse.map((c) => champHtml(c, c.n === 'statut' && d.statut === 'nouvelle' ? 'en_cours' : d[c.n])).join('')}
      <p class="aide sans large">${tr('Le visiteur voit le statut et la réponse avec son code de suivi. Aucun email n’est envoyé automatiquement.')}</p>
      <div class="form-actions large"><button type="button" class="btn-secondary" data-action="close-modal">${tr('Annuler')}</button><button type="submit" class="btn-primary">${tr('Enregistrer')}</button></div></form>`);
  const fait = (b, m) => { b.disabled = true; toast(m, 'success'); };
  if (d.souhait && !d.creneau) $('#d-rdv', carte).onclick = (e) => { enregistrer('agenda', { titre: d.nom, date: d.souhait, heure: '', lieu: '', notes: d.message, creeLe: new Date().toISOString() }); fait(e.currentTarget, 'Ajouté à l’agenda'); };
  $('#form-rep', carte).onsubmit = (e) => { e.preventDefault(); const v = { ...d, ...lireFormulaire(e.target, reponse) };
    if (d.creneau && ['en_cours', 'traitee'].includes(v.statut) && !d.rdv && peutModifier('agenda')) {
      v.rdv = enregistrer('agenda', { titre: d.nom, date: d.creneau.slice(0, 10), heure: heureDe(d), fin: '', journee: 'non', lieu: '', notes: [d.telephone, d.email, d.message].filter(Boolean).join('\n'), creeLe: new Date().toISOString() });
    }
    repondreDemande(v); closeModal(); toast('Réponse enregistrée', 'success'); };
}
export const demandes = creerModule({
  col: 'demandes', titre: 'Demandes', singulier: 'demande', icone: '📥', vide: 'Aucune demande. Partagez votre page publique pour en recevoir.',
  nom: (r) => r.nom, tri: (a, b) => (b.creeLe || '').localeCompare(a.creeLe || ''),
  texte: (r) => [r.nom, r.email, r.telephone, r.message, r.id].join(' '),
  filtre: { tous: 'Tous les statuts', valeur: (r) => r.statut, options: STATUTS },
  boutons: `<a class="btn-secondary btn-sm" href="#/page">🌐 ${tr('Page publique')}</a>`,
  colonnes: [
    { label: 'Reçue le', render: (r) => fmtDate((r.creeLe || '').slice(0, 10)) },
    { label: 'Nom', render: (r) => `<strong>${esc(r.nom)}</strong><br><small>${esc(r.email || r.telephone)}</small>` },
    { label: 'Type', render: (r) => esc(tr(lib(TYPES, r.type))) + (r.creneau ? `<br><small>📅 ${fmtDate(r.creneau.slice(0, 10))} ${heureDe(r)}</small>` : '') },
    { label: 'Message', render: (r) => esc((r.message || '').slice(0, 80)) + ((r.message || '').length > 80 ? '…' : '') },
    { label: 'Statut', render: (r) => badge(lib(STATUTS, r.statut), GENRE[r.statut]) }
  ],
  standard: () => false,
  actions: (r) => bouton('lire', r.id, '👁️', 'Lire et répondre') + bouton('effacer', r.id, '🗑️', 'Supprimer', 'danger'),
  faire(a, r) {
    if (a === 'lire') { ouvrir(r); return true; }
    if (a === 'effacer') { if (confirm(tr('Supprimer définitivement « {nom} » ?', { nom: r.nom }))) supprimerDemande(r); return true; }
  },
  csv: [['Reçue le', (r) => r.creeLe], ['Nom', (r) => r.nom], ['Email', (r) => r.email], ['Téléphone', (r) => r.telephone], ['Type', (r) => tr(lib(TYPES, r.type))], ['Message', (r) => r.message], ['Statut', (r) => tr(lib(STATUTS, r.statut))]]
});

/* BOUA Admin — Paramètres : entreprise, apparence, mot de passe, sauvegarde */
import { tr } from './langue.js';
import { $, $$, esc, today, toast, telecharger, newId } from './outils.js';
import { donnees, LISTES, enregistrer, enregistrerEntreprise, changerMotDePasse, messageErreur, utilisateur } from '../cloud.js';
import { champHtml, lireFormulaire } from './crud.js';
import { logoHtml } from './document.js';
import { sectionHtml, brancher } from './notifications.js';
import { estProprietaire, quitterEquipe, nomEmploye, fermerAnciensLiens } from '../cloud.js';

const champs = [
  { n: 'nom', l: 'Nom de l’entreprise', req: true, large: true },
  { n: 'nif', l: 'NIF / CIF / N° TVA' },
  { n: 'telephone', l: 'Téléphone', t: 'tel' },
  { n: 'email', l: 'Email', t: 'email' },
  { n: 'iban', l: 'IBAN (affiché sur les factures)' },
  { n: 'adresse', l: 'Adresse complète', t: 'textarea', large: true },
  { n: 'tva', l: 'TVA / IVA par défaut (%)', t: 'number', min: 0, maxi: 100 },
  { n: 'retenue', l: 'Retenue IRPF par défaut (%)', t: 'number', min: 0, maxi: 100 },
  { n: 'devise', l: 'Devise', max: 5 },
  { n: 'mentions', l: 'Mentions en bas des factures', t: 'textarea', large: true }
];
export const appliquerTheme = (sombre) => { document.documentElement.dataset.theme = sombre ? 'dark' : 'light'; };
export const themeSombre = () => { try { return localStorage.getItem('boua_theme') === 'dark'; } catch { return false; } };

function exporter() {
  const copie = Object.fromEntries([...LISTES, 'entreprise'].map((k) => [k, donnees[k]]));
  telecharger(`boua-admin-sauvegarde-${today()}.json`, JSON.stringify({ application: 'BOUA Admin', version: 13, date: new Date().toISOString(), donnees: copie }, null, 1), 'application/json');
}
async function importer(fichier) {
  try {
    const { application, donnees: d } = JSON.parse(await fichier.text());
    if (application !== 'BOUA Admin' || !d || typeof d !== 'object') throw new Error();
    const items = LISTES.flatMap((k) => (Array.isArray(d[k]) ? d[k] : []).filter((x) => x && typeof x === 'object').map((x) => [k, x]));
    if (!confirm(tr('Restaurer {n} éléments ? Les éléments identiques seront remplacés, les autres sont conservés.', { n: items.length }))) return;
    for (const [k, x] of items) enregistrer(k, { ...x, id: /^[\w-]{1,100}$/.test(x.id) ? x.id : newId() }, { silencieux: true });
    if (d.entreprise && typeof d.entreprise === 'object') enregistrerEntreprise({ ...donnees.entreprise, ...lisible(d.entreprise) });
    toast('Sauvegarde restaurée', 'success');
  } catch { toast('Ce fichier n’est pas une sauvegarde BOUA Admin valide.', 'error'); }
}
const lisible = (e) => Object.fromEntries(champs.filter((c) => c.n in e).map((c) => [c.n, c.t === 'number' ? Number(e[c.n]) || 0 : String(e[c.n])]));

function signature(c) {
  const g = c.getContext('2d');
  let trace = false; let signe = false;
  g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0f172a';
  const pos = (e) => { const b = c.getBoundingClientRect(); return [(e.clientX - b.left) * c.width / b.width, (e.clientY - b.top) * c.height / b.height]; };
  if (donnees.entreprise.signature) { const i = new Image(); i.onload = () => { g.drawImage(i, 0, 0); signe = true; }; i.src = donnees.entreprise.signature; }
  c.onpointerdown = (e) => { c.setPointerCapture(e.pointerId); trace = true; signe = true; g.beginPath(); g.moveTo(...pos(e)); };
  c.onpointermove = (e) => { if (trace) { g.lineTo(...pos(e)); g.stroke(); } };
  c.onpointerup = c.onpointercancel = () => { trace = false; };
  return { vide: () => !signe, image: () => c.toDataURL('image/png'), vider() { g.clearRect(0, 0, c.width, c.height); signe = false; } };
}

// Réduit le logo pour qu'il reste léger dans chaque document (80 Ko environ)
async function reduireLogo(fichier) {
  const img = await createImageBitmap(fichier);
  for (const cote of [480, 320, 220]) {
    const k = Math.min(1, cote / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const png = c.toDataURL('image/png');
    if (png.length < 110000) return png;
    const webp = c.toDataURL('image/webp', 0.85);
    if (webp.startsWith('data:image/webp') && webp.length < 110000) return webp;
  }
  throw new Error('trop lourd');
}

export const parametres = {
  titre: 'Paramètres',
  rafraichir() {}, // ne pas effacer une saisie en cours
  rendre(el) {
    const u = utilisateur();
    el.innerHTML = `
      <section class="bloc"><h2>${tr('🏢 Mon entreprise')}</h2><p class="aide">${tr('Ces informations apparaissent sur vos factures, devis et DeCA.')}</p>
        <form id="form-ent" class="form-grid">${champs.map((c) => champHtml(c, donnees.entreprise[c.n])).join('')}
        <div class="form-actions large"><button type="submit" class="btn-primary">${tr('Enregistrer')}</button></div></form></section>
      <section class="bloc"><h2>🖼️ ${tr('Logo de mon entreprise')}</h2><p class="aide">${tr('Il apparaît sur vos factures et vos devis.')}</p>
        <div id="logo-vue">${logoHtml(donnees.entreprise.logo)}</div>
        <div class="btn-row"><label class="btn-primary">${tr('Choisir une image')}<input type="file" id="logo-fichier" class="visuel-cache" accept="image/png,image/jpeg,image/webp"></label><button type="button" class="btn-secondary" data-do="logoBoua">🚚 ${tr('Utiliser le logo BOUA Trans')}</button><button type="button" class="btn-secondary" data-do="logoNon">${tr('Retirer le logo')}</button></div></section>
      <section class="bloc"><h2>${tr('🎨 Apparence et application')}</h2><div class="btn-row">
        <button type="button" class="btn-secondary" data-do="theme">${tr('🌓 Thème clair / sombre')}</button>
        <button type="button" class="btn-secondary" data-action="installer">${tr('📲 Installer l’application')}</button></div></section>
      ${sectionHtml()}
      <section class="bloc"><h2>${tr('💾 Sauvegarde')}</h2><p class="aide">${tr('Vos données sont dans le cloud. Vous pouvez en garder une copie (sans les fichiers joints).')}</p><div class="btn-row">
        <button type="button" class="btn-secondary" data-do="exporter">${tr('⬇️ Télécharger une sauvegarde')}</button>
        <label class="btn-secondary">${tr('⬆️ Restaurer')}<input type="file" id="import-json" class="visuel-cache" accept="application/json,.json"></label></div></section>
      ${estProprietaire() ? `<section class="bloc"><h2>🔒 ${tr('Anciens liens')}</h2><p class="aide">${tr('Les espaces clients et les contrats ont été retirés. Leurs anciens liens peuvent encore s’ouvrir : fermez-les ici.')}</p><button type="button" class="btn-secondary" data-do="fermerLiens">🔒 ${tr('Fermer les anciens liens')}</button></section>` : ''}
      <section class="bloc"><h2>${tr('🔐 Mon compte')}</h2><p class="aide">${tr('Connecté avec')} ${esc(u?.email)}</p>
        <form id="form-mdp" class="form-grid">
          <input type="email" autocomplete="username" value="${esc(u?.email)}" hidden>
          <div class="form-field"><label for="mdp1">${tr('Mot de passe actuel')}</label><input id="mdp1" type="password" class="input" autocomplete="current-password" required></div>
          <div class="form-field"><label for="mdp2">${tr('Nouveau mot de passe (8 caractères min.)')}</label><input id="mdp2" type="password" class="input" autocomplete="new-password" minlength="8" required></div>
          <div class="form-actions large"><button type="submit" class="btn-primary">${tr('Changer le mot de passe')}</button></div></form></section>`;
    if (!estProprietaire()) {
      // Un employé ne voit que l'apparence et son propre compte
      $$('.bloc', el).filter((b) => !b.querySelector('[data-do=theme], #form-mdp, #notif-zone')).forEach((b) => b.remove());
      el.insertAdjacentHTML('beforeend', `<section class="bloc"><h2>👥 ${tr('Mon équipe')}</h2><p class="aide">${esc(tr('Vous travaillez dans l’espace de {nom}.', { nom: donnees.entreprise.nom }))} (${esc(nomEmploye())})</p><button type="button" class="btn-danger" data-do="quitter">${tr('Quitter cette équipe')}</button></section>`);
    }
    brancher(el);
    const logoFichier = $('#logo-fichier', el);
    if (logoFichier) logoFichier.onchange = async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      try { const logo = await reduireLogo(f); enregistrerEntreprise({ ...donnees.entreprise, logo }); $('#logo-vue', el).innerHTML = logoHtml(logo); toast('Logo enregistré', 'success'); }
      catch { toast('Cette image ne peut pas être utilisée. Essayez un PNG ou un JPG plus simple.', 'error'); }
    };
    const sig = $('#sig', el) && signature($('#sig', el));
    if (estProprietaire()) $('#form-ent', el).onsubmit = (e) => { e.preventDefault(); enregistrerEntreprise({ ...donnees.entreprise, ...lireFormulaire(e.target, champs) }); toast('Entreprise enregistrée', 'success'); };
    $('#form-mdp', el).onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target; const b = $('[type=submit]', f); b.disabled = true;
      try { await changerMotDePasse($('#mdp1', f).value, $('#mdp2', f).value); f.reset(); toast('Mot de passe changé', 'success'); }
      catch (err) { toast(messageErreur(err), 'error'); }
      b.disabled = false;
    };
    if (estProprietaire()) $('#import-json', el).onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importer(f); };
    el.onclick = async (e) => {
      const a = e.target.closest('[data-do]')?.dataset.do;
      if (a === 'exporter') exporter();
      if (a === 'logoBoua') { try { const logo = await reduireLogo(await (await fetch('/icones/logo-512.png')).blob()); enregistrerEntreprise({ ...donnees.entreprise, logo }); $('#logo-vue', el).innerHTML = logoHtml(logo); toast('Logo enregistré', 'success'); } catch { toast('Connexion internet indisponible.', 'error'); } }
      if (a === 'fermerLiens') { if (!confirm(tr('Fermer tous les anciens espaces clients et les contrats en attente de signature ?'))) return; try { const n = await fermerAnciensLiens(); toast(tr('{n} lien(s) fermé(s)', { n }), 'success'); } catch (x) { console.error(x); toast(x.code ? 'Firebase refuse : publiez les nouvelles règles (firestore.rules).' : x.message, 'error'); } }
      if (a === 'logoNon') { enregistrerEntreprise({ ...donnees.entreprise, logo: '' }); $('#logo-vue', el).innerHTML = ''; }
      if (a === 'quitter' && confirm(tr('Quitter cette équipe ? Il faudra une nouvelle invitation pour revenir.'))) quitterEquipe().then(() => location.replace('/'));
      if (a === 'sigNon') { sig.vider(); enregistrerEntreprise({ ...donnees.entreprise, signature: '' }); }
      if (a === 'sigOk') { if (sig.vide()) toast('Signez d’abord dans le cadre.', 'error'); else { enregistrerEntreprise({ ...donnees.entreprise, signature: sig.image() }); toast('Signature enregistrée', 'success'); } }
      if (a === 'theme') { const s = !themeSombre(); try { localStorage.setItem('boua_theme', s ? 'dark' : 'light'); } catch { /* privé */ } appliquerTheme(s); }
    };
  }
};

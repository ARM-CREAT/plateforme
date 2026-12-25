/* =========================================================
   BOUA Admin v13 — Démarrage, navigation, connexion, installation
   Les modules sont dans le dossier /modules (un fichier par domaine).
   ========================================================= */
import { tr, traduirePage } from './modules/langue.js';
import { $, $$, openModal, toast, closeModal, modaleOuverte, setDevise } from './modules/outils.js';

let cloud = null;
let modules = null;
let barre = null;
let tableau = null;
let notif = null;
let courant = null;
let dernierUtilisateur = null;
let apresConnexion = null;
// Lien d'invitation reçu par un employé
let invitation = new URLSearchParams(location.search).get('invitation');
try { if (invitation) sessionStorage.setItem('boua_invitation', invitation); else invitation = sessionStorage.getItem('boua_invitation'); } catch { /* privé */ }
// Les employés ont leur propre compte : ils entrent par le lien d'équipe (/?equipe=1) ou leur invitation
const equipe = !!invitation || new URLSearchParams(location.search).has('equipe');
function oublierInvitation() { invitation = null; try { sessionStorage.removeItem('boua_invitation'); } catch { /* privé */ } history.replaceState(null, '', location.pathname + location.hash); }

const memoire = {
  lire(k) { try { return localStorage.getItem(k); } catch { return null; } },
  ecrire(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* mode privé */ } }
};
const voir = (id) => ['landing', 'app', 'chargement'].forEach((x) => $('#' + x).classList.toggle('hidden', x !== id));

/* ---------- Droits ---------- */
const PROPRIO = ['page', 'equipe', 'corbeille', 'historique'];
function autorise(m) {
  if (m === 'dashboard' || m === 'parametres') return true;
  if (cloud.estProprietaire()) return true;
  if (PROPRIO.includes(m)) return false;
  return cloud.peutVoir(m === 'carte' ? 'voyages' : m);
}
function afficherMenus() {
  $$('[data-module]').forEach((a) => a.classList.toggle('hidden', !autorise(a.dataset.module)));
  $$('.nav-groupe').forEach((g) => {
    let n = g.nextElementSibling; let visible = false;
    while (n && n.matches('[data-module]')) { visible ||= !n.classList.contains('hidden'); n = n.nextElementSibling; }
    g.classList.toggle('hidden', !visible);
  });
}

/* ---------- Navigation ---------- */
function naviguer() {
  if (!modules || !dernierUtilisateur) return;
  const nom = location.hash.replace('#/', '');
  const cle = Object.hasOwn(modules, nom) && autorise(nom) ? nom : 'dashboard';
  closeModal();
  courant = modules[cle];
  $$('[data-module]').forEach((a) => {
    a.classList.toggle('active', a.dataset.module === cle);
    if (a.dataset.module === cle) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  $('#topbar-title').textContent = tr(courant.titre);
  document.title = `${tr(courant.titre)} – BOUA Admin`;
  menu(false);
  $('#main-content').classList.remove('lecture');
  courant.rendre($('#main-content'));
  window.scrollTo(0, 0);
}
// Ouvre un module, lance une action (ex. nouvelle facture) ou une recherche
function aller(module, faire, recherche, id) {
  if (location.hash !== '#/' + module) { history.pushState(null, '', '#/' + module); naviguer(); }
  if (faire) $(`#main-content [data-do="${faire}"]${id ? `[data-id="${CSS.escape(id)}"]` : ''}`)?.click();
  const q = $('#recherche');
  if (recherche && q) { q.value = recherche; q.dispatchEvent(new Event('input')); }
}
function majAlertes() {
  const n = barre.alertes().length;
  $('#nb-alertes').textContent = n || '';
  const d = cloud.donnees.demandes.filter((x) => x.statut === 'nouvelle').length;
  $('#nb-demandes').textContent = d || '';
}
function menu(ouvert) {
  $('#sidebar').classList.toggle('open', ouvert);
  $('#voile').classList.toggle('hidden', !ouvert);
  $('#btn-menu').setAttribute('aria-expanded', String(ouvert));
}
window.addEventListener('hashchange', () => { if (location.hash.startsWith('#/') || !location.hash) naviguer(); });

/* ---------- Connexion ---------- */
function message(sel, texte, ok = false) {
  const p = $(sel);
  p.textContent = tr(texte || '');
  p.classList.toggle('hidden', !texte);
  p.classList.toggle('ok', ok);
}
function ongletAuth(inscription) {
  $('#login-form').classList.toggle('hidden', inscription);
  $('#register-form').classList.toggle('hidden', !inscription);
  $('#auth-titre').textContent = tr(inscription ? 'Créer un compte' : 'Connexion');
  message('#login-error'); message('#reg-error');
  $('#login-equipe').classList.toggle('hidden', !equipe);
  $(inscription ? '#reg-name' : equipe ? '#login-email' : '#login-password').focus();
}
function ouvrirAuth() { $('#auth-modal').classList.remove('hidden'); ongletAuth(false); }
const fermerAuth = () => $('#auth-modal').classList.add('hidden');

async function soumettre(form, zone, action) {
  const b = $('[type=submit]', form);
  b.disabled = true;
  message(zone);
  try {
    await chargement;
    if (!cloud) throw { code: 'auth/network-request-failed' };
    await action();
    form.reset();
  } catch (e) {
    console.error('[Connexion]', e.code || e);
    message(zone, cloud ? cloud.messageErreur(e) : 'Connexion au service impossible. Vérifiez internet puis rechargez la page.');
  }
  b.disabled = false;
}
$('#login-form').addEventListener('submit', (e) => {
  e.preventDefault();
  soumettre(e.target, '#login-error', async () => {
    const mdp = $('#login-password').value; const email = equipe ? $('#login-email').value.trim() : '';
    const { user } = email ? await cloud.connexion(email, mdp) : await cloud.connexionSimple(mdp, memoire.lire('boua_compte'));
    memoire.ecrire('boua_compte', user.email);
  });
});
$('#mdp-voir').addEventListener('click', (e) => { const i = $('#login-password'); const v = i.type === 'password'; i.type = v ? 'text' : 'password'; e.currentTarget.setAttribute('aria-pressed', v); i.focus(); });
$('#register-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const nom = $('#reg-name').value.trim();
  if (!nom) return message('#reg-error', 'Le nom est obligatoire.');
  soumettre(e.target, '#reg-error', async () => {
    await cloud.inscription(nom, $('#reg-email').value.trim(), $('#reg-password').value);
    memoire.ecrire('boua_compte', $('#reg-email').value.trim());
    $('#user-badge').textContent = '👤 ' + nom;
  });
});
async function seDeconnecter() {
  if (!(await cloud.toutEstEnvoye()) && !confirm(tr('Certaines modifications ne sont pas encore envoyées au cloud et seront perdues. Se déconnecter quand même ?'))) return;
  memoire.ecrire('boua_session', null);
  await Promise.race([notif.desabonner().catch((e) => console.warn(e)), new Promise((r) => { setTimeout(r, 3000); })]);
  await cloud.deconnexion();
  location.replace('/');
}

/* ---------- Installation (Android, ordinateur, iPhone) ---------- */
let invite = null;
const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const majInstaller = () => $$('.btn-installer').forEach((b) => b.classList.toggle('hidden', installee()));
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invite = e; });
window.addEventListener('appinstalled', () => { invite = null; $$('.btn-installer').forEach((b) => b.classList.add('hidden')); toast('Application installée', 'success'); });
async function installer() {
  if (installee()) return toast('L’application est déjà installée.');
  if (invite) { const i = invite; invite = null; i.prompt(); return; }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const etapes = ios
    ? ['Ouvrez ce site dans Safari.', 'Touchez le bouton Partager (carré avec une flèche vers le haut).', 'Choisissez « Sur l’écran d’accueil », puis « Ajouter ».']
    : ['Ouvrez ce site dans Chrome ou Edge.', 'Ouvrez le menu du navigateur (⋮).', 'Choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».'];
  openModal(`<h2 class="modal-titre">📲 ${tr('Installer l’application')}</h2><ol class="etapes">${etapes.map((x) => `<li>${tr(x)}</li>`).join('')}</ol>`);
}

/* ---------- Clics et clavier ---------- */
document.addEventListener('click', (e) => {
  const action = e.target.closest('[data-action]')?.dataset.action;
  const source = e.target.closest('[data-action]');
  if (action === 'open-auth') {
    apresConnexion = source.dataset.vers ? [source.dataset.vers, source.dataset.faire] : null;
    if (dernierUtilisateur) voir('app'); else ouvrirAuth();
  }
  if (action === 'aller') { closeModal(); aller(source.dataset.vers, source.dataset.faire, null, source.dataset.id); }
  if (action === 'plus' && tableau) openModal(`<h2 class="modal-titre">${tr('Que voulez-vous faire ?')}</h2>${tableau.rapidesHtml()}`);
  if (action === 'chercher' && barre) barre.rechercheGlobale(aller);
  if (action === 'alertes' && barre) barre.voirAlertes();
  if (action === 'close-auth') fermerAuth();
  if (action === 'vers-inscription') ongletAuth(true);
  if (action === 'vers-connexion') ongletAuth(false);
  if (action === 'close-modal') closeModal();
  if (action === 'installer') installer();
  if (action === 'menu') menu(!$('#sidebar').classList.contains('open'));
  if (e.target.closest('#btn-logout')) seDeconnecter();
});
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && dernierUtilisateur && barre) { e.preventDefault(); barre.rechercheGlobale(aller); return; }
  if (e.key !== 'Escape') return;
  if (modaleOuverte()) closeModal(); else { fermerAuth(); menu(false); }
});
const reseau = () => $('#hors-ligne').classList.toggle('hidden', navigator.onLine);
window.addEventListener('online', reseau);
window.addEventListener('offline', reseau);

/* ---------- Démarrage ---------- */
traduirePage();
if (memoire.lire('boua_session')) voir('chargement');
majInstaller();
reseau();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('[PWA]', e));

const chargement = (async () => {
  try {
    const [c, gestion, fact, med, tab, par, travail, pub, bar, res, equ, syn, voy, dec, car, not, crt] = await Promise.all([
      import('./cloud.js'), import('./modules/gestion.js'), import('./modules/factures.js'), import('./modules/medias.js'),
      import('./modules/tableau.js'), import('./modules/parametres.js'),
      import('./modules/travail.js'), import('./modules/public.js'), import('./modules/barre.js'),
      import('./modules/ressources.js'), import('./modules/equipe.js'), import('./modules/synchro.js'), import('./modules/voyages.js'), import('./modules/deca.js'), import('./modules/carburant.js'), import('./modules/notifications.js'), import('./modules/carte.js')
    ]);
    cloud = c;
    barre = bar; tableau = tab; notif = not;
    modules = { dashboard: tab.dashboard, ...gestion, factures: fact.factures, documents: med.documents, medias: med.medias, parametres: par.parametres, pointages: travail.pointages, demandes: pub.demandes, page: pub.page, vehicules: res.vehicules, voyages: voy.voyages, carte: crt.carte, deca: dec.deca, carburant: car.carburant, equipe: equ.equipe, corbeille: equ.corbeille, historique: equ.historique };
    cloud.quandErreur((m) => toast(m, 'error', 8000));
    let attente = 0; let rappel = 0;
    cloud.surConnexion(async (user) => {
      if (!user) {
        dernierUtilisateur = null; memoire.ecrire('boua_session', null); par.appliquerTheme(false); voir('landing'); if (invitation) { ouvrirAuth(); ongletAuth(true); message('#reg-error', 'Vous êtes invité dans une équipe : créez votre compte, ou connectez-vous si vous en avez déjà un.', true); } else if (equipe) ouvrirAuth(); return;
      }
      memoire.ecrire('boua_session', '1');
      fermerAuth(); voir('chargement');
      if (invitation) {
        try { const n = await cloud.accepterInvitation(invitation); toast(tr('Bienvenue dans l’équipe de {nom}', { nom: n }), 'success', 7000); }
        catch (e) { console.warn(e); toast(e.code ? 'Cette invitation n’est pas valable.' : e.message, 'error', 9000); }
        oublierInvitation();
      }
      const etat = await cloud.ouvrirEspace();
      if (etat === 'ferme') toast('Votre accès à cette équipe a été fermé. Vous voyez maintenant votre espace personnel.', 'error', 9000);
      if (etat === 'hors-ligne') toast('Connexion internet indisponible.', 'error');
      if (cloud.utilisateur()?.uid !== user.uid) return;
      dernierUtilisateur = user;
      afficherMenus();
      par.appliquerTheme(par.themeSombre());
      if (user.displayName) $('#user-badge').textContent = '👤 ' + user.displayName;
      else $('#user-badge').textContent ||= '👤 ' + (user.email || '');
      fermerAuth();
      voir('app');
      naviguer();
      cloud.ecouter(() => {
        setDevise(cloud.donnees.entreprise.devise);
        cancelAnimationFrame(attente);
        attente = requestAnimationFrame(() => { if (courant) courant.rafraichir(); majAlertes(); syn.synchroniser(); clearTimeout(rappel); rappel = setTimeout(() => notif.rappelDuJour(barre.alertes()).catch((e) => console.warn(e)), 4000); });
      });
      if (apresConnexion) { aller(...apresConnexion); apresConnexion = null; }
    });
  } catch (e) {
    console.error('[Démarrage]', e);
    voir('landing');
  }
})();

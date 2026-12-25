/* =========================================================
   BOUA Admin — Couche Firebase (Auth + Firestore + Storage)
   NB : la config web Firebase est publique par conception.
        La sécurité repose sur firestore.rules / storage.rules.
   Les données sont lues en temps réel et gardées en cache :
   l'application continue de fonctionner sans connexion.
   ========================================================= */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, onAuthStateChanged,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, updateProfile,
  updatePassword, reauthenticateWithCredential, EmailAuthProvider
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp,
  writeBatch, query, orderBy, limit, Timestamp,
  waitForPendingWrites, terminate, clearIndexedDbPersistence
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import {
  getStorage, ref, uploadBytesResumable, getDownloadURL, deleteObject
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js';
import { firebaseConfig, COMPTES } from './modules/config.js';
import { newId } from './modules/outils.js';

const app = initializeApp(firebaseConfig);
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
auth.languageCode = 'fr';
let db;
try {
  db = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
  });
} catch {
  db = getFirestore(app); // navigateur sans IndexedDB (mode privé…)
}
const storage = getStorage(app);
storage.maxUploadRetryTime = 60000;

/* ---------- Données en mémoire, tenues à jour en temps réel ---------- */
export const LISTES = ['factures', 'depenses', 'agenda', 'documents', 'medias', 'pointages',
  'vehicules', 'voyages', 'deca', 'carburant', 'couts'];
export const ENTREPRISE_DEFAUT = {
  nom: 'Mon Entreprise', nif: '', adresse: '', email: '', telephone: '',
  iban: '', devise: '€', tva: 21, retenue: 0, mentions: '', signature: '', logo: ''
};
export const donnees = Object.fromEntries(LISTES.map((k) => [k, []]));
donnees.demandes = []; // reçues par la page publique
donnees.page = null; // page publique
Object.assign(donnees, { creneaux: [], signatures: [], membres: [], invitations: [], corbeille: [] });
donnees.entreprise = { ...ENTREPRISE_DEFAUT };

const uid = () => {
  if (!auth.currentUser) throw new Error('Non connecté');
  return auth.currentUser.uid;
};
export const utilisateur = () => auth.currentUser;

/* ---------- Espace de travail : le sien, ou celui de son employeur ----------
   droits : { factures: 'l' (voir) ou 'm' (modifier), … } ; absent = pas d'accès.
   Les mêmes droits sont contrôlés par Firebase dans firestore.rules. */
let espace = null; // { owner, droits, nom } pour un employé, null pour le propriétaire
const base = () => (espace ? espace.owner : uid());
export const estProprietaire = () => !espace;
export const peutVoir = (col) => !espace || ['l', 'm'].includes(espace.droits[col]);
export const peutModifier = (col) => !espace || espace.droits[col] === 'm';
export const nomEmploye = () => espace?.nom || '';
const nomUtilisateur = () => espace?.nom || auth.currentUser?.displayName || auth.currentUser?.email || '';
export async function ouvrirEspace() {
  espace = null;
  const moi = uid();
  try {
    const lien = await getDoc(doc(db, 'users', moi, 'meta', 'espace'));
    const owner = lien.data()?.owner;
    if (!owner || owner === moi) return 'personnel';
    const m = await getDoc(doc(db, 'users', owner, 'membres', moi));
    if (!m.exists() || !m.data().actif) return 'ferme';
    espace = { owner, droits: m.data().droits || {}, nom: m.data().nom };
    return 'employe';
  } catch (e) { console.warn('[Espace]', e); return e.code === 'unavailable' ? 'hors-ligne' : 'personnel'; }
}

const dernieres = new Map(); // évite d'afficher dix fois le même message
let surErreur = () => {};
export const quandErreur = (f) => { surErreur = f; };
function signaler(err) {
  console.error('[Cloud]', err);
  const m = {
    'permission-denied': 'Accès refusé par Firebase : publiez le fichier firestore.rules dans la console Firebase.',
    'resource-exhausted': 'Quota Firebase gratuit atteint pour aujourd’hui. Réessayez demain.',
    'invalid-argument': 'Cet élément est trop volumineux ou invalide : il n’a pas été enregistré.'
  };
  const texte = espace && err?.code === 'permission-denied' ? 'Vous n’avez pas l’autorisation pour cette action.' : m[err && err.code] || 'Erreur de synchronisation avec le cloud.';
  if (Date.now() - (dernieres.get(texte) || 0) < 15000) return;
  dernieres.set(texte, Date.now());
  surErreur(texte);
}

const charges = new Set();
export const estCharge = (...cols) => cols.every((c) => charges.has(c));
const lireDate = (d) => (d?.toDate ? d.toDate().toISOString() : String(d || ''));
let arrets = [];
let arretsPage = [];
export function ecouter(surChangement) {
  arreter();
  const u = base();
  const suivre = (source, nom, f) => onSnapshot(source, (x) => { f(x); charges.add(nom); surChangement(nom); }, signaler);
  for (const col of LISTES.filter(peutVoir)) {
    arrets.push(suivre(collection(db, 'users', u, col), col, (x) => { donnees[col] = x.docs.map((d) => ({ ...d.data(), id: d.id })); }));
  }
  arrets.push(suivre(doc(db, 'users', u, 'meta', 'entreprise'), 'entreprise', (x) => { donnees.entreprise = { ...ENTREPRISE_DEFAUT, ...(x.data() || {}) }; }));
  if (peutVoir('factures')) {
    arrets.push(suivre(collection(db, 'users', u, 'signatures'), 'signatures', (x) => {
      donnees.signatures = x.docs.map((d) => { const v = d.data({ serverTimestamps: 'estimate' }); return { ...v, id: d.id, creeLe: lireDate(v.creeLe), signeLe: lireDate(v.signeLe) }; });
    }));
  }
  if (estProprietaire()) {
    arrets.push(suivre(collection(db, 'users', u, 'membres'), 'membres', (x) => { donnees.membres = x.docs.map((d) => ({ ...d.data(), id: d.id })); }));
    arrets.push(suivre(collection(db, 'users', u, 'invitations'), 'invitations', (x) => { donnees.invitations = x.docs.map((d) => ({ ...d.data(), id: d.id, expire: lireDate(d.data().expire) })); }));
    arrets.push(suivre(collection(db, 'users', u, 'corbeille'), 'corbeille', (x) => { donnees.corbeille = x.docs.map((d) => ({ ...d.data(), id: d.id })); }));
  } else {
    // si le propriétaire change les droits ou ferme l'accès, on recharge
    const avant = JSON.stringify(espace.droits);
    arrets.push(onSnapshot(doc(db, 'users', u, 'membres', uid()), (x) => {
      const trie = (o) => JSON.stringify(Object.entries(o || {}).sort());
      if (!x.exists() || !x.data().actif || trie(x.data().droits) !== trie(JSON.parse(avant))) location.reload();
    }, () => location.reload()));
  }
  if (!peutVoir('demandes') && !peutVoir('medias') && !peutVoir('agenda')) return;
  let slug = null;
  arrets.push(onSnapshot(doc(db, 'users', u, 'meta', 'page'), (s) => {
    const neuf = s.data()?.slug || null;
    if (neuf === slug) return;
    slug = neuf;
    arretsPage.forEach((f) => f()); arretsPage = [];
    if (!slug) { donnees.page = null; donnees.demandes = []; surChangement('page'); return; }
    arretsPage.push(onSnapshot(doc(db, 'pages', slug), (p) => { donnees.page = p.exists() ? { ...p.data(), slug } : null; surChangement('page'); }, (e) => { if (!espace) signaler(e); }));
    if (peutVoir('demandes')) {
      arretsPage.push(suivre(collection(db, 'pages', slug, 'demandes'), 'demandes', (q) => {
        donnees.demandes = q.docs.map((d) => { const x = d.data({ serverTimestamps: 'estimate' }); return { ...x, id: d.id, creeLe: lireDate(x.creeLe) }; });
      }));
    }
    if (peutVoir('demandes') || peutVoir('agenda')) {
      arretsPage.push(suivre(collection(db, 'pages', slug, 'creneaux'), 'creneaux', (q) => { donnees.creneaux = q.docs.map((d) => ({ ...d.data(), id: d.id })); }));
    }
  }, signaler));
}
function arreter() { [...arrets, ...arretsPage].forEach((f) => f()); arrets = []; arretsPage = []; charges.clear(); }
const refItem = (col, id) => col === 'demandes'
  ? doc(db, 'pages', donnees.page.slug, 'demandes', String(id))
  : doc(db, 'users', base(), col, String(id));
const propre = (o) => JSON.parse(JSON.stringify(o));

/* ---------- Historique ---------- */
const titreDe = (x) => String(x.numero || x.nom || x.titre || (x.origine && `${x.origine} → ${x.destination}`) || x.libelle || x.objet || x.personne || x.employe || x.client?.nom || '').slice(0, 120);
function noter(action, col, titre) {
  setDoc(doc(db, 'users', base(), 'journal', newId()), { uid: uid(), nom: nomUtilisateur().slice(0, 100), action, col, titre, date: serverTimestamp() })
    .catch((e) => console.warn('[Historique]', e.code));
}
export async function lireJournal() {
  const s = await getDocs(query(collection(db, 'users', base(), 'journal'), orderBy('date', 'desc'), limit(300)));
  return s.docs.map((d) => ({ ...d.data(), id: d.id, date: lireDate(d.data().date) }));
}

// L'écriture est immédiate en local puis envoyée au cloud : on n'attend pas le réseau
let apresEcriture = () => {};
export const surEcriture = (f) => { apresEcriture = f; };
export function enregistrer(col, item, { silencieux = false } = {}) {
  const { id = newId(), ...data } = item;
  const existe = (donnees[col] || []).some((x) => x.id === id);
  setDoc(refItem(col, id), propre(data)).catch(signaler);
  if (!silencieux) noter(existe ? 'modification' : 'creation', col, titreDe(data));
  apresEcriture(col, { ...data, id });
  return id;
}
export const majKm = (id, km) => updateDoc(doc(db, 'users', base(), 'vehicules', id), { km }).catch(signaler);
export function supprimer(col, id) {
  deleteDoc(refItem(col, id)).catch(signaler);
}

/* ---------- Corbeille (30 jours) ---------- */
export function mettreCorbeille(col, item) {
  const { id, ...data } = item;
  const b = writeBatch(db);
  b.set(doc(db, 'users', base(), 'corbeille', newId()), { col, idItem: id, item: propre(data), titre: titreDe(data), par: nomUtilisateur(), date: new Date().toISOString() });
  b.delete(refItem(col, id));
  b.commit().catch(signaler);
  noter('suppression', col, titreDe(data));
}
export function restaurer(c) {
  const b = writeBatch(db);
  b.set(doc(db, 'users', base(), c.col, c.idItem), propre(c.item));
  b.delete(doc(db, 'users', base(), 'corbeille', c.id));
  b.commit().catch(signaler);
  noter('restauration', c.col, c.titre);
}
export function viderCorbeille(liste) {
  for (const c of liste) {
    Object.values(c.item || {}).flat().filter((v) => v && typeof v === 'object' && (v.cle || v.chemin)).forEach(supprimerFichier);
    deleteDoc(doc(db, 'users', base(), 'corbeille', c.id)).catch(signaler);
  }
}
export function purgerCorbeille() {
  const limite = new Date(Date.now() - 30 * 86400000).toISOString();
  viderCorbeille(donnees.corbeille.filter((c) => c.date < limite));
}

/* ---------- Équipe ---------- */
export const codeSecret = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) => 'abcdefghijklmnopqrstuvwxyz234567'[n % 32]).join('');
export async function inviter(nom, droits) {
  const code = codeSecret();
  await setDoc(doc(db, 'users', uid(), 'invitations', code), { nom, droits, entreprise: donnees.entreprise.nom, expire: Timestamp.fromMillis(Date.now() + 7 * 86400000) });
  return `${location.origin}/?invitation=${uid()}.${code}`;
}
export const annulerInvitation = (code) => deleteDoc(doc(db, 'users', uid(), 'invitations', code)).catch(signaler);
export const modifierMembre = (id, v) => updateDoc(doc(db, 'users', uid(), 'membres', id), v).catch(signaler);
export const retirerMembre = (id) => deleteDoc(doc(db, 'users', uid(), 'membres', id)).catch(signaler);
export async function accepterInvitation(texte) {
  const [owner, code] = String(texte).split('.');
  if (!owner || !code) throw new Error('Cette invitation n’est pas valable.');
  if (owner === uid()) throw new Error('C’est votre propre invitation : envoyez le lien à votre employé.');
  const r = doc(db, 'users', owner, 'invitations', code);
  const s = await getDoc(r).catch(() => null);
  if (!s || !s.exists() || s.data().expire.toMillis() < Date.now()) throw new Error('Cette invitation a expiré ou a déjà été utilisée. Demandez un nouveau lien.');
  const i = s.data();
  const b = writeBatch(db);
  b.set(doc(db, 'users', owner, 'membres', uid()), { nom: i.nom, email: auth.currentUser.email, code, droits: i.droits, actif: true, depuis: serverTimestamp() });
  b.delete(r);
  try { await b.commit(); } catch (e) { console.error(e); throw new Error('Invitation refusée. Vous faites peut-être déjà partie de cette équipe.'); }
  await setDoc(doc(db, 'users', uid(), 'meta', 'espace'), { owner });
  return i.entreprise;
}
export async function quitterEquipe() {
  if (espace) await deleteDoc(doc(db, 'users', espace.owner, 'membres', uid())).catch(() => {});
  await deleteDoc(doc(db, 'users', uid(), 'meta', 'espace'));
}

/* ---------- Signatures et espace client ----------
   Les pages des clients s'ouvrent avec un lien contenant un code secret de 32 caractères. */
const lienSecret = (page, code) => `${location.origin}/${page}/${base()}.${code}`;
export const lienSignature = (code) => lienSecret('s', code);
const carteEntreprise = () => { const { nom, nif, adresse, email, telephone, devise, logo } = donnees.entreprise; return { nom, nif, adresse, email, telephone, devise, logo: logo || '' }; };
export async function demanderSignature(contenu) {
  if (!navigator.onLine) throw new Error('Connexion internet nécessaire.');
  const code = codeSecret();
  await setDoc(doc(db, 'users', base(), 'signatures', code), { ...propre(contenu), entreprise: carteEntreprise(), statut: 'attente', creeLe: serverTimestamp() });
  return code;
}
export const retirerSignature = (code) => deleteDoc(doc(db, 'users', base(), 'signatures', code)).catch(signaler);
// Anciens espaces clients (avant la version 9) et anciens contrats en attente : on peut tout fermer
export async function fermerAnciensLiens() {
  if (!navigator.onLine) throw new Error('Connexion internet nécessaire.');
  let n = 0;
  for (const p of (await getDocs(collection(db, 'users', uid(), 'portails'))).docs) {
    const docs = await getDocs(collection(db, 'users', uid(), 'portails', p.id, 'documents'));
    await Promise.all(docs.docs.map((d) => deleteDoc(doc(db, 'users', uid(), 'portails', p.id, 'documents', d.id))));
    await deleteDoc(doc(db, 'users', uid(), 'portails', p.id)); n++;
  }
  for (const s of donnees.signatures.filter((x) => x.type === 'contrat' && x.statut === 'attente')) { await deleteDoc(doc(db, 'users', uid(), 'signatures', s.id)); n++; }
  return n;
}

/* ---------- Appareils à prévenir (notifications) ---------- */
export const noterAppareil = (id, a) => setDoc(doc(db, 'users', base(), 'appareils', id), { ...a, uid: uid() });
export const oublierAppareil = (id) => deleteDoc(doc(db, 'users', base(), 'appareils', id));
export const jetonConnexion = () => auth.currentUser.getIdToken();

/* ---------- DeCA : le PDF est lisible par toute personne qui a le QR ---------- */
// Toujours l'adresse définitive du site, même depuis une version d'essai Vercel ou l'application Android
const siteFixe = /\.vercel\.app$|^localhost$/.test(location.hostname) ? 'https://plateforme-gold.vercel.app' : location.origin;
export const lienDeca = (code) => `${siteFixe}/d/${base()}.${code}.pdf`;
export const publierDeca = (code, contenu) => Promise.race([
  setDoc(doc(db, 'users', base(), 'decapub', code), contenu),
  new Promise((_, ko) => { setTimeout(() => ko(new Error('Connexion internet nécessaire.')), 20000); })
]);

/* ---------- Créneaux de réservation ---------- */
export const bloquerCreneau = (id) => setDoc(doc(db, 'pages', donnees.page.slug, 'creneaux', id), { origine: 'agenda', demande: '' }).catch(signaler);
export const libererCreneau = (id) => deleteDoc(doc(db, 'pages', donnees.page.slug, 'creneaux', id)).catch(signaler);

export function enregistrerEntreprise(data) {
  donnees.entreprise = { ...ENTREPRISE_DEFAUT, ...data }; // deux enregistrements rapprochés ne s'écrasent pas
  setDoc(doc(db, 'users', uid(), 'meta', 'entreprise'), data).catch(signaler);
  noter('modification', 'entreprise', data.nom || '');
}

/* ---------- Fichiers ----------
   1) Firebase Storage si disponible (50 Mo maximum)
   2) sinon, petits fichiers gardés dans Firestore (700 Ko maximum) */
const LIMITE_LOCALE = 700 * 1024;
const LIMITE_STORAGE = 50 * 1024 * 1024;
const enDataURL = (blob) => new Promise((ok, ko) => {
  const r = new FileReader();
  r.onload = () => ok(r.result); r.onerror = () => ko(r.error);
  r.readAsDataURL(blob);
});
async function reduireImage(blob, cote, qualite) {
  const img = await createImageBitmap(blob);
  const k = Math.min(1, cote / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('Image illisible'))), 'image/jpeg', qualite));
}

export async function envoyerFichier(fichier, dossier, progression = () => {}) {
  const u = uid();
  let blob = fichier;
  let nom = String(fichier.name || 'fichier').slice(-100);
  const estImage = /^image\/(?!gif|svg)/.test(fichier.type);
  if (estImage && fichier.size > 400 * 1024) {
    try { blob = await reduireImage(fichier, 2000, 0.82); nom = nom.replace(/\.\w+$/, '') + '.jpg'; } catch { blob = fichier; }
  }
  if (blob.size >= LIMITE_STORAGE) throw new Error('Fichier trop lourd : 50 Mo maximum.');
  const type = (blob.type || fichier.type || 'application/octet-stream').split(';')[0];
  const infos = { nom, type, taille: blob.size };

  let cause = null;
  if (navigator.onLine) {
    try {
      const chemin = `users/${u}/${dossier}/${newId()}-${nom.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const r = ref(storage, chemin);
      const tache = uploadBytesResumable(r, blob, { contentType: type });
      await new Promise((ok, ko) => tache.on('state_changed',
        (s) => progression(Math.round((s.bytesTransferred / Math.max(1, s.totalBytes)) * 100)), ko, ok));
      return { ...infos, chemin, url: await getDownloadURL(r) };
    } catch (e) { cause = e; console.warn('[Storage]', e.code || e); }
  }
  if (estImage && blob.size > LIMITE_LOCALE) {
    try { blob = await reduireImage(blob, 1200, 0.65); } catch { /* on garde l'image d'origine */ }
  }
  if (blob.size > LIMITE_LOCALE) {
    throw new Error(cause
      ? 'Envoi impossible : Firebase Storage n’est pas activé ou refuse le fichier. Sans Storage, la limite est de 700 Ko.'
      : 'Hors connexion, la limite est de 700 Ko par fichier. Réessayez avec internet.');
  }
  const cle = 'fichier_' + newId();
  setDoc(doc(db, 'users', base(), 'meta', cle), { data: await enDataURL(blob), type: blob.type || type }).catch(signaler);
  return { ...infos, taille: blob.size, type: blob.type || type, cle };
}

const urls = new Map();
export async function urlFichier(f) {
  if (!f) return '';
  if (f.url) return f.url;
  if (!f.cle) return '';
  if (!urls.has(f.cle)) {
    const s = await getDoc(doc(db, 'users', base(), 'meta', f.cle));
    if (!s.exists()) return '';
    const [tete, b64] = s.data().data.split(',');
    const octets = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    urls.set(f.cle, URL.createObjectURL(new Blob([octets], { type: tete.slice(5).split(';')[0] })));
  }
  return urls.get(f.cle);
}
export function supprimerFichier(f) {
  if (!f) return;
  if (f.chemin) deleteObject(ref(storage, f.chemin)).catch((e) => console.warn('[Storage]', e.code));
  if (f.cle && !espace) deleteDoc(doc(db, 'users', uid(), 'meta', f.cle)).catch(signaler);
}

/* ---------- Page publique ----------
   pages/{adresse}            contenu visible par tous si « publie »
   pages/{adresse}/medias     photos et vidéos choisies
   pages/{adresse}/demandes   messages des visiteurs, lisibles par le propriétaire seulement
   pages/{adresse}/suivi      statut et réponse, lisibles avec le code de suivi */
export async function enregistrerPage(slug, data) {
  if (!navigator.onLine) throw new Error('Connexion internet nécessaire pour modifier la page publique.');
  const r = doc(db, 'pages', slug);
  if (!donnees.page) {
    const s = await getDoc(r).catch((e) => { if (e.code === 'permission-denied') return { exists: () => true, data: () => ({}) }; throw e; });
    if (s.exists() && s.data().owner !== uid()) throw new Error('Cette adresse est déjà prise ou Firebase refuse l’accès. Essayez une autre adresse, puis vérifiez que les nouvelles règles sont publiées.');
  }
  await setDoc(r, { ...data, owner: uid() });
  await setDoc(doc(db, 'users', uid(), 'meta', 'page'), { slug });
}
export async function publierMedia(m, visible) {
  const r = doc(db, 'pages', donnees.page.slug, 'medias', m.id);
  if (!visible) await deleteDoc(r);
  else {
    const f = m.fichier;
    const contenu = m.genre === 'lien' ? { url: m.url } : f.url ? { url: f.url } : { data: (await getDoc(doc(db, 'users', base(), 'meta', f.cle))).data().data };
    await setDoc(r, { nom: m.nom, genre: m.genre, date: m.date, ...contenu });
  }
  enregistrer('medias', { ...m, publie: visible });
}
export const retirerMedia = (m) => deleteDoc(doc(db, 'pages', donnees.page.slug, 'medias', m.id)).catch(signaler);
export function repondreDemande(d) {
  enregistrer('demandes', d);
  if (d.statut === 'refusee' && d.creneau) libererCreneau(d.creneau);
  setDoc(doc(db, 'pages', donnees.page.slug, 'suivi', d.id), { statut: d.statut, reponse: d.reponse || '', maj: new Date().toISOString() }).catch(signaler);
}
export function supprimerDemande(d) {
  supprimer('demandes', d.id);
  if (d.creneau) libererCreneau(d.creneau);
  noter('suppression', 'demandes', d.nom);
  deleteDoc(doc(db, 'pages', donnees.page.slug, 'suivi', d.id)).catch(signaler);
}

/* ---------- Comptes ---------- */
const ERREURS = {
  'auth/invalid-credential': 'Email ou mot de passe incorrect.',
  'auth/wrong-password': 'Email ou mot de passe incorrect.',
  'auth/user-not-found': 'Email ou mot de passe incorrect.',
  'auth/mot-de-passe': 'Mot de passe incorrect.',
  'auth/user-disabled': 'Ce compte a été désactivé.',
  'auth/invalid-email': 'Adresse email invalide.',
  'auth/email-already-in-use': 'Un compte existe déjà avec cet email.',
  'auth/weak-password': 'Mot de passe trop faible (8 caractères minimum).',
  'auth/too-many-requests': 'Trop de tentatives. Réessayez dans quelques minutes.',
  'auth/network-request-failed': 'Connexion internet indisponible.',
  'auth/operation-not-allowed': 'Connexion par email non activée : Firebase → Authentication → Méthode de connexion → Email/Mot de passe.',
  'auth/configuration-not-found': 'Authentification non activée : ouvrez Firebase → Authentication → Commencer.'
};
export const messageErreur = (e) => ERREURS[e && e.code] || 'Une erreur est survenue. Réessayez.';

export const surConnexion = (f) => onAuthStateChanged(auth, f);
export const connexion = (email, mdp) => signInWithEmailAndPassword(auth, email, mdp);
/* Un seul mot de passe, sans adresse à taper : on l'essaie sur les comptes du site.
   Il n'est jamais écrit dans le code ; c'est Firebase qui le vérifie. */
const REFUS = ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-login-credentials'];
export async function connexionSimple(mdp, connu) {
  for (const email of new Set([connu, ...COMPTES].filter(Boolean))) {
    try { return await connexion(email, mdp); } catch (e) { if (!REFUS.includes(e.code)) throw e; }
  }
  throw Object.assign(new Error('refus'), { code: 'auth/mot-de-passe' });
}
export async function inscription(nom, email, mdp) {
  const { user } = await createUserWithEmailAndPassword(auth, email, mdp);
  await updateProfile(user, { displayName: nom }).catch(() => {});
  setDoc(doc(db, 'users', user.uid), { nom, email, role: 'admin', createdAt: serverTimestamp() }).catch(signaler);
  return user;
}
export async function changerMotDePasse(ancien, nouveau) {
  const u = auth.currentUser;
  await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, ancien));
  await updatePassword(u, nouveau);
}

// true si tout est bien arrivé dans le cloud
export const toutEstEnvoye = () => Promise.race([
  waitForPendingWrites(db).then(() => true),
  new Promise((r) => setTimeout(() => r(false), 4000))
]);
export async function deconnexion() {
  arreter();
  await signOut(auth);
  try { await terminate(db); await clearIndexedDbPersistence(db); } catch { /* autre onglet ouvert */ }
}

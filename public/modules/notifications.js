/* BOUA Admin — Notifications sur téléphone et ordinateur
   1. à l'ouverture du site : une fois par jour, sans aucun réglage ;
   2. site fermé : envoyées chaque matin par api/rappels.js (il faut la clé de service dans Vercel). */
import { tr, langue } from './langue.js';
import { $, today, toast } from './outils.js';
import { noterAppareil, oublierAppareil, jetonConnexion } from '../cloud.js';

const possible = () => 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window;
const lire = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const ecrire = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* privé */ } };
const actives = () => possible() && Notification.permission === 'granted' && lire('boua_notif') === 'oui';
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export const identifiant = async (endpoint) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)))].slice(0, 20).map((x) => x.toString(16).padStart(2, '0')).join('');
const iphone = /iphone|ipad/i.test(navigator.userAgent);

// Abonne cet appareil. Renvoie 'complet' (même site fermé) ou 'ouverture' (clé de service absente)
async function abonner() {
  const reg = await navigator.serviceWorker.ready;
  const r = await fetch('/api/rappels', { cache: 'no-store' }).catch(() => null);
  const d = r?.ok ? await r.json().catch(() => null) : null;
  if (!d?.cle) return 'ouverture';
  const cle = b64(d.cle);
  let s = await reg.pushManager.getSubscription();
  const memeCle = s && s.options?.applicationServerKey && [...new Uint8Array(s.options.applicationServerKey)].join() === [...cle].join();
  if (s && !memeCle) { await s.unsubscribe(); s = null; }
  s ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle });
  const j = s.toJSON();
  await noterAppareil(await identifiant(j.endpoint), { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, langue });
  return 'complet';
}
export async function desabonner() {
  ecrire('boua_notif', null);
  if (!possible()) return;
  const s = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (!s) return;
  await oublierAppareil(await identifiant(s.endpoint)).catch((e) => console.warn(e));
  await s.unsubscribe();
}
// À l'ouverture : une seule notification par jour, seulement s'il y a quelque chose à dire
export async function rappelDuJour(alertes) {
  if (!actives()) return;
  // renouvelle l'abonnement une fois par jour (nouvelle clé, abonnement expiré…)
  if (navigator.onLine && lire('boua_notif_abo') !== today()) { ecrire('boua_notif_abo', today()); abonner().catch((e) => console.warn('[Notifications]', e)); }
  if ( !alertes.length || lire('boua_notif_jour') === today()) return;
  ecrire('boua_notif_jour', today());
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification('BOUA Admin', { body: alertes.map((a) => `• ${a.texte}`).join('\n'), icon: '/icones/logo-192.png', badge: '/icones/favicon-48.png', tag: 'boua-jour', data: { url: `/#/${alertes[0].m}` } });
}
export const sectionHtml = () => `<section class="bloc" id="notif"><h2>${tr('Notifications')}</h2><p class="aide">${tr('Soyez prévenu pour l’ITV, l’assurance, les factures en retard, les documents qui expirent et les rendez-vous.')}</p><div id="notif-zone"></div></section>`;
export function brancher(el) {
  const z = $('#notif-zone', el); if (!z) return;
  const bouton = (a, t, c = 'btn-secondary') => `<button type="button" class="${c}" data-notif="${a}">${tr(t)}</button>`;
  const montrer = (m = '') => {
    if (!possible()) { z.innerHTML = `<p>${tr(iphone ? 'Sur iPhone, installez d’abord l’application sur l’écran d’accueil, puis ouvrez-la et revenez ici.' : 'Ce navigateur ne permet pas les notifications.')}</p>`; return; }
    if (Notification.permission === 'denied') { z.innerHTML = `<p>${tr('Les notifications sont bloquées. Autorisez-les dans les réglages du navigateur pour ce site.')}</p>`; return; }
    z.innerHTML = `${m ? `<p role="status">${tr(m)}</p>` : ''}<div class="btn-row">${actives() ? bouton('essai', 'Envoyer un essai') + bouton('non', 'Désactiver sur cet appareil') : bouton('oui', 'Activer sur cet appareil', 'btn-primary')}</div>`;
  };
  montrer();
  z.onclick = async (e) => {
    const b = e.target.closest('[data-notif]'); if (!b) return;
    b.disabled = true;
    try {
      if (b.dataset.notif === 'non') { await desabonner(); montrer(); return; }
      if (b.dataset.notif === 'oui') {
        if (await Notification.requestPermission() !== 'granted') { montrer(); return; }
        ecrire('boua_notif', 'oui');
        const etat = await abonner();
        montrer(etat === 'complet' ? 'Activé : vous serez prévenu chaque matin, même quand le site est fermé.' : 'Activé, mais seulement quand vous ouvrez le site. Pour être prévenu quand il est fermé, ajoutez la clé de service dans Vercel (voir README).');
        return;
      }
      const r = await fetch('/api/rappels', { method: 'POST', headers: { Authorization: `Bearer ${await jetonConnexion()}` } }).catch(() => null);
      if (r?.ok) toast('Essai envoyé. La notification arrive dans quelques secondes.', 'success', 6000);
      else {
        await (await navigator.serviceWorker.ready).showNotification('BOUA Admin', { body: tr('Essai réussi sur cet appareil.'), icon: '/icones/logo-192.png', tag: 'boua-essai' });
        toast(r?.status === 503 ? 'Marche à l’ouverture du site. La clé de service manque encore dans Vercel.' : 'L’envoi à distance ne répond pas. Désactivez puis réactivez les notifications.', '', 8000);
      }
      b.disabled = false;
    } catch (x) { console.error(x); toast('Activation impossible. Vérifiez internet et les règles Firebase.', 'error', 8000); if (z.isConnected) montrer(); }
  };
}

/* BOUA Admin — Rappels envoyés chaque matin, même si le site est fermé.
   GET  /api/rappels            clé publique pour abonner un appareil
   GET  avec le cron de Vercel  envoie les rappels du jour (une seule fois par jour)
   POST avec un compte connecté envoie un essai sur les appareils de cette personne
   Réglage unique dans Vercel : FIREBASE_SERVICE_ACCOUNT = contenu du fichier JSON de la clé de service.
   Facultatif : CRON_SECRET (Vercel l'envoie alors tout seul). */
const crypto = require('node:crypto');

const PROJET = 'plateforme-ee894';
const API_KEY = 'AIzaSyCP2UoD8ZQFIfGSrwlNSL4Hg3QyxJXQTrU'; // publique, comme dans modules/config.js
const RACINE = `projects/${PROJET}/databases/(default)/documents`;
const FS = `https://firestore.googleapis.com/v1/${RACINE}`;
const SITE = 'https://plateforme-gold.vercel.app';
const b64u = (b) => Buffer.from(b).toString('base64url');
const delai = (ms) => ({ signal: AbortSignal.timeout(ms) });

function compte() {
  try {
    const c = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '');
    return c.project_id === PROJET && c.client_email && c.private_key ? { ...c, private_key: c.private_key.replace(/\\n/g, '\n') } : null;
  } catch { return null; }
}
/* ---------- Web Push (RFC 8291 et 8292), sans bibliothèque ---------- */
// La paire de clés est toujours calculée à partir de la clé de service : rien d'autre à régler
function vapid(c) {
  const ecdh = crypto.createECDH('prime256v1');
  for (let i = 0; ; i++) {
    const d = Buffer.from(crypto.hkdfSync('sha256', c.private_key, 'boua-admin', `vapid-${i}`, 32));
    try { ecdh.setPrivateKey(d); } catch { continue; }
    const pub = ecdh.getPublicKey();
    return { pub, cle: crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: b64u(d), x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) } }) };
  }
}
const jwt = (tete, corps, signer) => { const t = `${b64u(JSON.stringify(tete))}.${b64u(JSON.stringify(corps))}`; return `${t}.${b64u(signer(Buffer.from(t)))}`; };
function chiffrer(texte, p256dh, auth) {
  const client = Buffer.from(p256dh, 'base64url'); const secret = Buffer.from(auth, 'base64url');
  const e = crypto.createECDH('prime256v1'); const pub = e.generateKeys(); const sel = crypto.randomBytes(16);
  const h = (ikm, s, info, n) => Buffer.from(crypto.hkdfSync('sha256', ikm, s, info, n));
  const ikm = h(e.computeSecret(client), secret, Buffer.concat([Buffer.from('WebPush: info\0'), client, pub]), 32);
  const c = crypto.createCipheriv('aes-128-gcm', h(ikm, sel, 'Content-Encoding: aes128gcm\0', 16), h(ikm, sel, 'Content-Encoding: nonce\0', 12));
  const corps = Buffer.concat([c.update(Buffer.concat([Buffer.from(texte), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const taille = Buffer.alloc(4); taille.writeUInt32BE(4096);
  return Buffer.concat([sel, taille, Buffer.from([pub.length]), pub, corps]);
}
// Seuls les vrais services de notification sont acceptés
const HOTES = /^(fcm\.googleapis\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com|([\w-]+\.)*push\.apple\.com)$/;
async function pousser(v, a, message) {
  let u; try { u = new URL(a.endpoint); } catch { return 'mort'; }
  if (u.protocol !== 'https:' || !HOTES.test(u.hostname)) return 'mort';
  const j = jwt({ typ: 'JWT', alg: 'ES256' }, { aud: u.origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: SITE }, (t) => crypto.sign('sha256', t, { key: v.cle, dsaEncoding: 'ieee-p1363' }));
  const r = await fetch(u, { method: 'POST', redirect: 'error', body: chiffrer(JSON.stringify(message), a.p256dh, a.auth), headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '43200', Urgency: 'normal', Authorization: `vapid t=${j}, k=${b64u(v.pub)}` }, ...delai(8000) });
  if (r.status === 404 || r.status === 410) return 'mort';
  if (!r.ok) throw new Error(`push ${r.status}`);
  return 'ok';
}
/* ---------- Firestore avec la clé de service ---------- */
async function jeton(c) {
  const t = Math.floor(Date.now() / 1000);
  const a = jwt({ alg: 'RS256', typ: 'JWT' }, { iss: c.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3600 }, (x) => crypto.sign('RSA-SHA256', x, c.private_key));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: a }), ...delai(8000) });
  if (!r.ok) throw new Error(`Clé de service refusée (${r.status})`);
  return (await r.json()).access_token;
}
const val = (v) => ('stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue : 'mapValue' in v ? objet(v.mapValue.fields) : 'arrayValue' in v ? (v.arrayValue.values || []).map(val) : null);
const objet = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, val(v)]));
function base(tk) {
  const h = { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' };
  return {
    async lire(p) { const r = await fetch(`${FS}/${p}`, { headers: h, ...delai(8000) }); if (r.status === 404) return null; if (!r.ok) throw new Error(`Firestore ${r.status}`); return objet((await r.json()).fields); },
    // filtres : [champ, opérateur, valeur texte]
    async liste(parent, col, filtres = [], partout = false) {
      const w = filtres.map(([c, op, v]) => ({ fieldFilter: { field: { fieldPath: c }, op, value: { stringValue: v } } }));
      const q = { structuredQuery: { from: [{ collectionId: col, allDescendants: partout }], ...(w.length ? { where: w.length > 1 ? { compositeFilter: { op: 'AND', filters: w } } : w[0] } : {}) } };
      const r = await fetch(`${FS}${parent ? `/${parent}` : ''}:runQuery`, { method: 'POST', headers: h, body: JSON.stringify(q), ...delai(15000) });
      if (!r.ok) throw new Error(`Firestore ${r.status}`);
      return (await r.json()).filter((x) => x.document).map((x) => ({ ...objet(x.document.fields), _p: x.document.name.split('/documents/')[1] }));
    },
    effacer: (p) => fetch(`${FS}/${p}`, { method: 'DELETE', headers: h, ...delai(8000) }),
    // vrai si ce jour n'a pas encore été traité (création refusée si le document existe déjà)
    async premiereFois(jour) { const r = await fetch(`${FS}/rappels?documentId=${jour}`, { method: 'POST', headers: h, body: JSON.stringify({ fields: { fait: { stringValue: new Date().toISOString() } } }), ...delai(8000) }); if (r.status === 409) return false; if (!r.ok) throw new Error(`Firestore ${r.status}`); return true; }
  };
}
/* ---------- Ce qu'il faut rappeler ---------- */
const T = {
  fr: { dem: '{n} nouvelle(s) demande(s)', fac: '{n} facture(s) en retard de paiement', rdv: 'Aujourd’hui : {x}', bientot: '{x} : {j} jour(s)', jour: '{x} : aujourd’hui', passe: '{x} : dépassé', itv: 'ITV', assurance: 'Assurance', tachygraphe: 'Tachygraphe', entretien: 'Entretien', licence: 'Carte de transport', essai: 'Essai réussi. Vous serez prévenu chaque matin.' },
  es: { dem: '{n} solicitud(es) nueva(s)', fac: '{n} factura(s) con pago atrasado', rdv: 'Hoy: {x}', bientot: '{x}: {j} día(s)', jour: '{x}: hoy', passe: '{x}: vencido', itv: 'ITV', assurance: 'Seguro', tachygraphe: 'Tacógrafo', entretien: 'Mantenimiento', licence: 'Tarjeta de transporte', essai: 'Prueba correcta. Recibirá un aviso cada mañana.' },
  en: { dem: '{n} new request(s)', fac: '{n} overdue invoice(s)', rdv: 'Today: {x}', bientot: '{x}: {j} day(s) left', jour: '{x}: today', passe: '{x}: overdue', itv: 'Inspection (ITV)', assurance: 'Insurance', tachygraphe: 'Tachograph', entretien: 'Maintenance', licence: 'Transport licence', essai: 'Test successful. You will be notified every morning.' },
  ar: { dem: '{n} طلب(ات) جديدة', fac: '{n} فاتورة(فواتير) متأخرة الدفع', rdv: 'اليوم: {x}', bientot: '{x}: باقي {j} يوم(أيام)', jour: '{x}: اليوم', passe: '{x}: منتهٍ', itv: 'الفحص التقني', assurance: 'التأمين', tachygraphe: 'التاكوغراف', entretien: 'الصيانة', licence: 'بطاقة النقل', essai: 'نجح الاختبار. ستصلك التنبيهات كل صباح.' }
};
const jours = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
// 30, 15, 7, 3, 2, 1 jour(s) avant, le jour même, puis une fois par semaine : utile sans fatiguer
const aDire = (j) => [30, 15, 7, 3, 2, 1, 0].includes(j) || (j < 0 && j % 7 === -1);
async function situation(db, owner, jour) {
  const u = `users/${owner}`; const dans30 = new Date(Date.parse(jour) + 30 * 86400000).toISOString().slice(0, 10);
  const [veh, docs, fac, rdv, page] = await Promise.all([db.liste(u, 'vehicules'), db.liste(u, 'documents', [['expire', 'GREATER_THAN', '2000'], ['expire', 'LESS_THAN_OR_EQUAL', dans30]]), db.liste(u, 'factures', [['statut', 'EQUAL', 'envoyee']]), db.liste(u, 'agenda', [['date', 'EQUAL', jour]]), db.lire(`${u}/meta/page`)]);
  const dem = page?.slug ? await db.liste(`pages/${page.slug}`, 'demandes', [['statut', 'EQUAL', 'nouvelle']]) : [];
  const a = [];
  if (dem.length) a.push({ m: 'demandes', k: 'dem', n: dem.length });
  const dates = [...veh.filter((v) => v.statut !== 'vendu').flatMap((v) => ['itv', 'assurance', 'tachygraphe', 'entretien', 'licence'].filter((k) => v[k]).map((k) => ({ m: 'vehicules', nom: v.plaque || v.nom, quoi: k, date: v[k] }))), ...docs.map((d) => ({ m: 'documents', nom: d.titre, date: d.expire }))];
  for (const d of dates) { const j = jours(jour, d.date); if (aDire(j)) a.push({ m: d.m, k: j < 0 ? 'passe' : j ? 'bientot' : 'jour', j, nom: d.nom, quoi: d.quoi }); }
  const retard = fac.filter((f) => f.type === 'facture' && f.echeance && f.echeance < jour);
  if (retard.some((f) => aDire(jours(jour, f.echeance)))) a.push({ m: 'factures', k: 'fac', n: retard.length });
  rdv.sort((x, y) => String(x.heure || '').localeCompare(String(y.heure || ''))).forEach((r) => a.push({ m: 'agenda', k: 'rdv', nom: [r.heure, r.titre].filter(Boolean).join(' ') }));
  return a;
}
const texte = (l, x) => { const t = T[l] || T.fr; return t[x.k].replace('{n}', x.n).replace('{j}', x.j).replace('{x}', [x.quoi && t[x.quoi], x.nom].filter(Boolean).join(' ')); };
async function envoyerJour(db, v, jour) {
  const parOwner = {};
  for (const a of await db.liste('', 'appareils', [], true)) (parOwner[a._p.split('/')[1]] ||= []).push(a);
  let envoyes = 0;
  for (const [owner, app] of Object.entries(parOwner)) {
    try {
      const tout = await situation(db, owner, jour); if (!tout.length) continue;
      for (const a of app) {
        // un employé reçoit seulement ce qu'il a le droit de voir ; un ancien employé ne reçoit rien
        const m = a.uid === owner ? null : await db.lire(`users/${owner}/membres/${a.uid}`);
        if (a.uid !== owner && !m?.actif) { await db.effacer(a._p); continue; }
        const l = tout.filter((x) => !m || ['l', 'm'].includes(m.droits?.[x.m])); if (!l.length) continue;
        try { const r = await pousser(v, a, { titre: 'BOUA Admin', texte: l.slice(0, 6).map((x) => `• ${texte(a.langue, x)}`).join('\n'), url: `/#/${l[0].m}`, tag: 'boua-jour' }); if (r === 'mort') await db.effacer(a._p); else envoyes++; }
        catch (e) { console.error('[rappel]', e.message); }
      }
    } catch (e) { console.error('[rappels]', e.message); }
  }
  return envoyes;
}
module.exports = async (req, res) => {
  const fin = (code, o) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); };
  const c = compte();
  if (!c) return fin(503, { erreur: 'FIREBASE_SERVICE_ACCOUNT absent ou invalide dans Vercel' });
  try {
    const v = vapid(c); const autorisation = String(req.headers.authorization || '');
    if (req.method === 'POST') {
      const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: autorisation.replace(/^Bearer /, '') }), ...delai(8000) });
      const uid = r.ok && (await r.json()).users?.[0]?.localId;
      if (!uid) return fin(401, { erreur: 'Non connecté' });
      const db = base(await jeton(c)); const owner = (await db.lire(`users/${uid}/meta/espace`))?.owner || uid;
      let n = 0;
      for (const a of (await db.liste(`users/${owner}`, 'appareils', [['uid', 'EQUAL', uid]])).slice(0, 10)) { const x = await pousser(v, a, { titre: 'BOUA Admin', texte: (T[a.langue] || T.fr).essai, url: '/#/dashboard', tag: 'boua-essai' }); if (x === 'mort') await db.effacer(a._p); else n++; }
      return n ? fin(200, { envoyes: n }) : fin(404, { erreur: 'Aucun appareil abonné' });
    }
    if (req.method !== 'GET') return fin(405, { erreur: 'Méthode non permise' });
    const cron = req.headers['x-vercel-cron-schedule'] || /^vercel-cron/.test(req.headers['user-agent'] || '');
    if (!cron) return fin(200, { cle: b64u(v.pub) });
    if (process.env.CRON_SECRET && autorisation !== `Bearer ${process.env.CRON_SECRET}`) return fin(401, { erreur: 'Non autorisé' });
    const jour = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
    const db = base(await jeton(c));
    if (!(await db.premiereFois(jour))) return fin(200, { deja: jour });
    return fin(200, { envoyes: await envoyerJour(db, v, jour) });
  } catch (e) { console.error(e); return fin(502, { erreur: 'Service momentanément indisponible' }); }
};
Object.assign(module.exports, { chiffrer, vapid, situation, texte });

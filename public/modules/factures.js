/* BOUA Admin — Devis et factures
   Un brouillon n'a pas de numéro. Le numéro est donné à l'émission, sans trou,
   puis la facture ne change plus : pour l'annuler, on crée une facture rectificative. */
import { tr, langue } from './langue.js';
import { $, $$, esc, ico, fmtTaille, lignesHtml, fmtDate, fmtMoney, today, plusJours, nombre, arrondi, badge, bouton, openModal, closeModal, toast, apercu } from './outils.js';
import { donnees, enregistrer, peutModifier, peutVoir, demanderSignature, retirerSignature, lienSignature, envoyerFichier, supprimerFichier } from '../cloud.js';
import { partagerLien } from './liens.js';
import { creerModule, champHtml, lireFormulaire, ouvrirFichier, ouvrirAvec } from './crud.js';
import { scanner } from './scanner.js';
import { documents } from './medias.js';
import { totaux, documentHtml } from './document.js';
export { totaux };

export const factureEnRetard = (f) => f.type === 'facture' && f.statut === 'envoyee' && f.echeance && f.echeance < today();

const STATUTS = {
  brouillon: ['Brouillon', 'warn'], envoyee: ['Envoyée', 'info'], payee: ['Payée', 'success'],
  acceptee: ['Accepté', 'success'], refusee: ['Refusé', 'danger'], rectifiee: ['Annulée', 'danger'], rectificative: ['Rectificative', 'warn']
};
const statut = (f) => factureEnRetard(f) ? ['En retard', 'danger'] : f.type === 'devis' && f.statut === 'envoyee' ? ['Envoyé', 'info'] : STATUTS[f.statut] || [f.statut, 'info'];

const identite = ({ signature, logo, ...e }) => e; // signature et logo ne sont pas recopiés dans chaque facture
function prochainNumero(prefixe, date) {
  const base = `${prefixe}-${date.slice(0, 4)}-`;
  const max = donnees.factures.filter((f) => (f.numero || '').startsWith(base))
    .reduce((m, f) => Math.max(m, parseInt(f.numero.slice(base.length), 10) || 0), 0);
  return base + String(max + 1).padStart(4, '0');
}

/* ---------- Formulaire ---------- */
const champsFacture = [
  { n: 'date', l: 'Date', t: 'date', req: true },
  { n: 'echeance', l: 'Échéance / validité', t: 'date' },
  { n: 'regime', l: 'Régime de TVA', t: 'select', options: [['normal', 'TVA normale'], ['auto', 'Autoliquidation (client professionnel UE)'], ['exo', 'Exonéré (ex. exportation)']] },
  { n: 'tva', l: 'TVA / IVA (%)', t: 'number', min: 0, maxi: 100 },
  { n: 'retenue', l: 'Retenue IRPF (%)', t: 'number', min: 0, maxi: 100 },
  { n: 'langue', l: 'Langue du document', t: 'select', options: [['fr', 'Français'], ['es', 'Español'], ['ar', 'العربية'], ['en', 'English']] }
];
// Le client s'écrit à la main ; les clients des anciennes factures sont proposés
const CLIENT = [
  { n: 'clientNom', l: 'Client', req: true, large: true, max: 200 },
  { n: 'clientNif', l: 'NIF / N° TVA', max: 40 },
  { n: 'clientEmail', l: 'Email', t: 'email', max: 120 },
  { n: 'clientAdresse', l: 'Adresse complète', t: 'textarea', large: true, rows: 2, max: 500 }
];
const connus = () => { const m = new Map(); [...donnees.factures].sort((a, b) => (a.date || '').localeCompare(b.date || '')).forEach((f) => f.client?.nom && m.set(f.client.nom.toLowerCase(), f.client)); return [...m.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr')); };
const ligneHtml = (l = {}) => `<div class="ligne-fac">
  <input class="input" data-c="des" placeholder="${tr('Désignation')}" aria-label="${tr('Désignation')}" maxlength="500" value="${esc(l.des)}">
  <input class="input" data-c="qte" type="number" step="any" inputmode="decimal" aria-label="${tr('Quantité')}" value="${esc(l.qte ?? 1)}">
  <input class="input" data-c="pu" type="number" step="0.01" inputmode="decimal" placeholder="${tr('Prix HT')}" aria-label="${tr('Prix unitaire HT')}" value="${esc(l.pu ?? '')}">
  <button type="button" class="btn-secondary btn-sm" data-l="retirer" aria-label="${tr('Retirer la ligne')}">✕</button></div>`;

function editer(f) {
  const e = donnees.entreprise;
  const c0 = f.client || {};
  const v = { clientNom: c0.nom || '', clientNif: c0.nif || '', clientEmail: c0.email || '', clientAdresse: c0.adresse || '', ...(f.id ? f : { date: today(), echeance: plusJours(today(), 30), regime: 'normal', tva: e.tva, retenue: f.type === 'facture' ? e.retenue : 0, langue, lignes: [{}], ...f }) };
  const carte = openModal(`
    <h2 class="modal-titre">${tr(f.id ? 'Modifier le brouillon' : f.type === 'devis' ? 'Nouveau devis' : 'Nouvelle facture')}</h2>
    <form id="form-facture">
      <div class="form-grid">${CLIENT.map((c) => champHtml(c, v[c.n])).join('')}</div>
      <datalist id="clients-connus">${connus().map((c) => `<option value="${esc(c.nom)}"></option>`).join('')}</datalist>
      <div class="form-grid espace">${champsFacture.map((c) => champHtml(c, v[c.n])).join('')}</div>
      <h3 class="sous-titre">${tr('Lignes (prix hors taxe)')}</h3>
      <div id="lignes">${v.lignes.map(ligneHtml).join('')}</div>
      <div class="btn-row"><button type="button" class="btn-secondary btn-sm" data-l="ajouter">${tr('➕ Ajouter une ligne')}</button>
      <div class="form-field espace"><label for="f-notes">${tr('Notes (affichées sur le document)')}</label><textarea class="input" id="f-notes" name="notes" maxlength="2000">${esc(v.notes)}</textarea></div>
      <p class="resume" id="total-fac"></p>
      <p class="form-erreur hidden" role="alert"></p>
      <div class="form-actions"><button type="button" class="btn-secondary" data-action="close-modal">${tr('Annuler')}</button><button type="submit" class="btn-primary">${tr('Enregistrer le brouillon')}</button></div>
    </form>`, { large: true });
  const form = $('#form-facture', carte);
  const lire = () => {
    const o = { ...lireFormulaire(form, CLIENT), ...lireFormulaire(form, champsFacture) };
    if (o.regime !== 'normal') o.tva = 0;
    o.lignes = $$('.ligne-fac', form).map((d) => ({ des: $('[data-c=des]', d).value.trim(), qte: nombre($('[data-c=qte]', d).value), pu: nombre($('[data-c=pu]', d).value) })).filter((l) => l.des || l.pu);
    o.notes = form.elements.notes.value.trim();
    return o;
  };
  const maj = () => {
    form.elements.tva.disabled = form.elements.regime.value !== 'normal';
    const t = totaux(lire());
    $('#total-fac', form).innerHTML = `${tr('HT')} ${fmtMoney(t.ht)} · ${tr('TVA')} ${fmtMoney(t.tva)}${t.retenue ? ` · ${tr('Retenue')} ${fmtMoney(-t.retenue)}` : ''} · <strong>${tr('À payer')} ${fmtMoney(t.net)}</strong>`;
  };
  form.oninput = maj;
  const nomC = form.elements.clientNom; nomC.setAttribute('list', 'clients-connus'); nomC.autocomplete = 'off';
  nomC.onchange = () => { const c = connus().find((x) => x.nom.toLowerCase() === nomC.value.trim().toLowerCase()); if (c) [['clientNif', 'nif'], ['clientEmail', 'email'], ['clientAdresse', 'adresse']].forEach(([a, b]) => { if (!form.elements[a].value) form.elements[a].value = c[b] || ''; }); };
  form.onclick = (ev) => {
    const b = ev.target.closest('[data-l]');
    if (!b) return;
    if (b.dataset.l === 'ajouter') { $('#lignes', form).insertAdjacentHTML('beforeend', ligneHtml()); $('#lignes', form).lastElementChild.querySelector('input').focus(); }
    else b.parentElement.remove();
    maj();
  };
  form.onsubmit = (ev) => {
    ev.preventDefault();
    const { clientNom, clientNif, clientEmail, clientAdresse, ...o } = lire();
    const pb = !clientNom ? 'Écrivez le nom du client.' : !o.lignes.length ? 'Ajoutez au moins une ligne.'
      : o.lignes.some((l) => !l.des) ? 'Chaque ligne doit avoir une désignation.'
        : o.echeance && o.echeance < o.date ? 'L’échéance doit être après la date.' : '';
    if (pb) { const p = $('.form-erreur', form); p.textContent = tr(pb); p.classList.remove('hidden'); return; }
    const base = f.id ? f : { type: f.type, statut: 'brouillon', creeLe: new Date().toISOString(), ...(f.devis ? { devis: f.devis } : {}) };
    enregistrer('factures', { ...base, ...o, client: { id: f.client?.id || '', nom: clientNom, nif: clientNif, adresse: clientAdresse, email: clientEmail } });
    closeModal();
    toast('Brouillon enregistré', 'success');
  };
  maj();
}

/* ---------- Actions ---------- */
function emettre(f) {
  const e = donnees.entreprise;
  if (f.type === 'facture' && (!e.nif || !e.adresse)) {
    toast('Complétez d’abord le NIF et l’adresse de votre entreprise dans Paramètres.', 'error', 7000); return;
  }
  const prefixe = f.type === 'devis' ? 'DEV' : 'FAC';
  if (f.type === 'facture') {
    const derniere = donnees.factures.filter((x) => (x.numero || '').startsWith(`FAC-${f.date.slice(0, 4)}-`)).reduce((m, x) => (x.date > m ? x.date : m), '');
    if (f.date < derniere) { toast(tr('La date doit être au moins le {date} (dernière facture émise).', { date: fmtDate(derniere) }), 'error', 7000); return; }
  }
  const numero = prochainNumero(prefixe, f.date);
  if (!confirm(tr('Émettre sous le numéro {n} ? Le document ne pourra plus être modifié.', { n: numero }))) return;
  enregistrer('factures', { ...f, numero, statut: 'envoyee', emetteur: identite(e) });
  toast(`✔ ${numero}`, 'success');
}
function rectifier(f) {
  const numero = prochainNumero('REC', today());
  if (!confirm(tr('Annuler la facture {a} en créant la facture rectificative {b} ?', { a: f.numero, b: numero }))) return;
  const { id, datePaiement, signature, pieces, ...copie } = f; // les pièces restent sur l'original
  enregistrer('factures', {
    ...copie, numero, date: today(), echeance: '', statut: 'rectificative', rectifie: f.numero, creeLe: new Date().toISOString(),
    emetteur: identite(donnees.entreprise), lignes: f.lignes.map((l) => ({ ...l, qte: -nombre(l.qte) }))
  });
  enregistrer('factures', { ...f, statut: 'rectifiee' });
  toast(`✔ ${f.numero} → ${numero}`, 'success');
}
export const signatureDe = (f) => donnees.signatures.find((s) => s.id === f.signature);
async function faireSigner(f) {
  try {
    let code = f.signature;
    if (!code || !signatureDe(f)) {
      const { id, signature, pieces, ...document } = f; // le client ne reçoit jamais les pièces jointes
      code = await demanderSignature({ type: 'devis', titre: f.numero, client: f.client.nom, langue: f.langue, document });
      enregistrer('factures', { ...f, signature: code });
    }
    partagerLien(lienSignature(code), `${f.numero} — ${f.client.nom}`, 'Envoyez ce lien à votre client. Il pourra lire le devis et le signer avec le doigt.');
  } catch (e) { console.error(e); toast(e.code ? 'Firebase refuse : publiez les nouvelles règles (firestore.rules).' : e.message, 'error', 8000); }
}

/* ---------- Pièces jointes d'une facture ou d'un devis (scan, photo, fichier) ---------- */
function joindre(id) {
  const actuelle = () => donnees.factures.find((x) => x.id === id);
  const droit = peutModifier('factures'); const f0 = actuelle();
  let pieces = [...(f0.pieces || [])]; // liste tenue ici : deux ajouts rapprochés ne s'écrasent pas
  const garder = (l) => { const a = actuelle(); if (!a) return false; pieces = l; enregistrer('factures', { ...a, pieces }); return true; };
  const carte = openModal(`<h2 class="modal-titre">${tr('Pièces jointes')} — ${esc(f0.numero || tr('Brouillon'))}</h2>
    <p class="aide sans">${tr('Bon de livraison signé, CMR, preuve de paiement… Ces fichiers restent privés : votre client ne les voit pas.')}</p>
    <ul class="pieces"></ul>
    ${droit ? `<div class="fichier-boutons"><button type="button" data-p="scan">${ico('scan-line')}<span>${tr('Scanner')}</span></button><button type="button" data-p="photo">${ico('camera')}<span>${tr('Photo')}</span></button><button type="button" data-p="choisir">${ico('folder')}<span>${tr('Choisir des fichiers')}</span></button></div>
    <input type="file" id="p-fichiers" class="visuel-cache" accept="application/pdf,image/*,.doc,.docx,.xlsx" multiple tabindex="-1" aria-hidden="true">` : ''}
    <p class="aide" id="p-etat" role="status"></p><div class="form-actions"><button type="button" class="btn-secondary" data-action="close-modal">${tr('Fermer')}</button></div>`);
  const dessiner = () => { const l = pieces; const z = $('.pieces', carte); if (z) z.innerHTML = l.length ? l.map((f, i) => `<li><button type="button" class="piece" data-p="ouvrir" data-i="${i}">${ico('paperclip')}<span>${esc(f.nom)}<small>${fmtTaille(f.taille)}</small></span></button>${droit ? `<button type="button" class="btn-secondary btn-sm" data-p="retirer" data-i="${i}" aria-label="${tr('Retirer')} ${esc(f.nom)}">🗑️</button>` : ''}</li>`).join('') : `<li class="aide sans">${tr('Aucune pièce jointe.')}</li>`; };
  const etat = (t) => { const e = $('#p-etat', carte); if (e) e.textContent = t; };
  const ajouter = async (liste) => {
    for (const f of liste) {
      try {
        const neuf = await envoyerFichier(f, 'factures', (p) => etat(`${tr('Envoi…')} ${p} %`));
        if (!garder([...pieces, neuf])) { supprimerFichier(neuf); break; }
        toast('Pièce ajoutée', 'success');
      } catch (e) { console.error(e); toast(e.message, 'error', 8000); }
    }
    etat(''); dessiner();
  };
  carte.onclick = async (e) => {
    const b = e.target.closest('[data-p]'); if (!b) return; const { p, i } = b.dataset;
    if (p === 'ouvrir') return ouvrirFichier(pieces[i]);
    if (p === 'choisir') return $('#p-fichiers', carte).click();
    if (p === 'retirer') { const f = pieces[i]; if (!f || !confirm(tr('Supprimer « {nom} » ?', { nom: f.nom }))) return; if (garder(pieces.filter((x) => x !== f))) supprimerFichier(f); return dessiner(); }
    ajouter(await scanner({ titre: p === 'photo' ? 'Prendre une photo' : 'Scanner un document', nom: 'scan-facture', photo: p === 'photo' }));
  };
  const i = $('#p-fichiers', carte); if (i) i.onchange = () => { const l = [...i.files]; i.value = ''; ajouter(l); };
  dessiner();
}
// Facture reçue sur papier : elle est rangée dans Documents, catégorie « Facture »
function papier(photo) {
  if (!peutModifier('documents')) return toast('Il faut l’accès aux Documents pour ranger une facture scannée.', 'error', 6000);
  ouvrirAvec(documents, 'fichier', photo, { categorie: 'Facture', titre: `${tr('Facture')} ${fmtDate(today())}` });
}
const nbPapier = () => donnees.documents.filter((d) => d.categorie === 'Facture').length;

export const factures = creerModule({
  col: 'factures', titre: 'Devis & factures', singulier: 'document', icone: '🧾', vide: 'Aucun devis ni facture.',
  nom: (r) => r.numero || tr('Brouillon'),
  tri: (a, b) => (b.date || '').localeCompare(a.date || '') || (b.creeLe || '').localeCompare(a.creeLe || ''),
  texte: (r) => [r.numero, r.client?.nom, ...(r.lignes || []).map((l) => l.des)].join(' '),
  filtre: { tous: 'Tout afficher', test: (r, v) => v === 'retard' ? factureEnRetard(r) : v === 'brouillon' ? r.statut === 'brouillon' : r.type === v && r.statut !== 'brouillon', options: [['facture', 'Factures émises'], ['devis', 'Devis émis'], ['brouillon', 'Brouillons'], ['retard', 'En retard']] },
  plus: `<button type="button" class="btn-secondary btn-sm" data-do="scanFacture">📄 ${tr('Scanner une facture')}</button><button type="button" class="btn-secondary btn-sm" data-do="photoFacture">📷 ${tr('Photo')}</button>`,
  haut: () => (peutVoir('documents') && nbPapier() ? `<p class="aide sans">${tr('Factures scannées ou photographiées : {n}, rangées dans Documents.', { n: nbPapier() })} <button type="button" class="btn-lien" data-do="dossier">${tr('Voir')}</button></p>` : ''),
  boutons: `<button type="button" class="btn-secondary btn-sm" data-do="devis">${tr('➕ Devis')}</button><button type="button" class="btn-primary btn-sm" data-do="facture">${tr('➕ Facture')}</button>`,
  colonnes: [
    { label: 'Numéro', render: (r) => `<strong class="insecable">${esc(r.numero || '—')}</strong><br><small>${tr(r.rectifie ? 'Rectificative' : r.type === 'devis' ? 'Devis' : 'Facture')}</small>` },
    { label: 'Client', render: (r) => esc(r.client?.nom || '—') },
    { label: 'Date', render: (r) => fmtDate(r.date) },
    { label: 'Échéance', render: (r) => fmtDate(r.echeance) },
    { label: 'À payer', render: (r) => `<strong>${fmtMoney(totaux(r).net)}</strong>` },
    { label: 'Statut', render: (r) => badge(...statut(r)) + (signatureDe(r)?.statut === 'signe' ? `<br><small>✍️ ${esc(signatureDe(r).signataire)}</small>` : '') }
  ],
  standard: (r) => r.statut === 'brouillon', // modifier / supprimer : brouillons seulement
  actions(r) {
    const b = [bouton('voir', r.id, '🖨️', 'Voir, imprimer ou PDF'), bouton('pieces', r.id, `📎${r.pieces?.length ? ` ${r.pieces.length}` : ''}`, 'Pièces jointes : scanner, photo, fichier')];
    if (r.statut === 'brouillon') b.push(bouton('emettre', r.id, '📤', 'Émettre avec un numéro'));
    if (r.type === 'facture' && r.statut === 'envoyee') b.push(bouton('payer', r.id, '💶', 'Marquer comme payée'));
    if (r.type === 'facture' && r.statut === 'payee') b.push(bouton('impayer', r.id, '↩️', 'Annuler le paiement'));
    if (r.type === 'facture' && ['envoyee', 'payee'].includes(r.statut)) b.push(bouton('rectifier', r.id, '🚫', 'Annuler par une rectificative', 'danger'));
    if (r.type === 'devis' && (r.statut === 'envoyee' || r.signature)) b.push(bouton('signer', r.id, '✍️', signatureDe(r)?.statut === 'signe' ? 'Voir la signature' : 'Faire signer par le client'));
    if (r.type === 'devis' && r.statut === 'envoyee') b.push(bouton('accepter', r.id, '✔️', 'Devis accepté'), bouton('refuser', r.id, '✖️', 'Devis refusé', 'danger'));
    if (r.type === 'devis' && ['envoyee', 'acceptee'].includes(r.statut)) b.push(bouton('convertir', r.id, '➡️', 'Transformer en facture'));
    return b.join('');
  },
  faire(a, r) {
    const statutVers = (s, plus = {}) => enregistrer('factures', { ...r, statut: s, ...plus });
    const actions = {
      pieces: () => joindre(r.id),
      scanFacture: () => papier(false), photoFacture: () => papier(true),
      dossier: () => { location.hash = '#/documents'; setTimeout(() => { const s = $('#filtre'); if (s) { s.value = 'Facture'; s.dispatchEvent(new Event('change')); } }, 150); },
      devis: () => editer({ type: 'devis' }),
      facture: () => editer({ type: 'facture' }),
      modifier: () => editer(r),
      voir: () => apercu(documentHtml(r, donnees.entreprise), `${r.numero || 'Brouillon'} ${r.client?.nom || ''}`.trim()),
      emettre: () => emettre(r),
      signer: () => faireSigner(r),
      payer: () => statutVers('payee', { datePaiement: today() }),
      impayer: () => statutVers('envoyee', { datePaiement: '' }),
      accepter: () => { if (r.signature && signatureDe(r)?.statut === 'attente') retirerSignature(r.signature); statutVers('acceptee'); },
      refuser: () => { if (r.signature && signatureDe(r)?.statut === 'attente') retirerSignature(r.signature); statutVers('refusee'); },
      rectifier: () => rectifier(r),
      convertir: () => {
        if (r.statut === 'envoyee') statutVers('acceptee');
        editer({ type: 'facture', devis: r.numero, client: r.client, lignes: r.lignes, regime: r.regime, tva: r.tva, langue: r.langue, notes: r.notes });
      }
    };
    if (!actions[a]) return false;
    actions[a]();
    return true;
  },
  csv: [['Type', (r) => r.rectifie ? 'Rectificative' : r.type], ['Numéro', (r) => r.numero], ['Date', (r) => r.date], ['Échéance', (r) => r.echeance],
    ['Client', (r) => r.client?.nom], ['NIF', (r) => r.client?.nif], ['HT', (r) => totaux(r).ht], ['TVA', (r) => totaux(r).tva],
    ['Retenue', (r) => totaux(r).retenue], ['Net à payer', (r) => totaux(r).net], ['Statut', (r) => tr(statut(r)[0])], ['Payée le', (r) => r.datePaiement]]
});

/* BOUA Admin — Équipe (comptes employés), corbeille et historique : réservés au propriétaire */
import { tr, locale } from './langue.js';
import { $, $$, esc, fmtDate, badge, bouton, table, toast, openModal, closeModal } from './outils.js';
import { donnees, inviter, annulerInvitation, modifierMembre, retirerMembre, restaurer, viderCorbeille, lireJournal } from '../cloud.js';
import { partagerLien } from './liens.js';
import { suiteInfinie, PAQUET } from './crud.js';

export const MODULES_DROITS = [['demandes', 'Demandes'], ['factures', 'Devis & factures'], ['depenses', 'Dépenses'], ['voyages', 'Voyages'], ['couts', 'Prix et gain des voyages'], ['carburant', 'Carburant'], ['deca', 'DeCA'], ['vehicules', 'Véhicules'], ['agenda', 'Agenda'], ['pointages', 'Pointage'], ['documents', 'Documents'], ['medias', 'Médias']];
const PROFILS = {
  chauffeur: { l: 'Chauffeur', d: { voyages: 'm', carburant: 'm', deca: 'l', agenda: 'l', pointages: 'm', depenses: 'm', medias: 'm', vehicules: 'l' } },
  bureau: { l: 'Bureau', d: { voyages: 'm', couts: 'm', carburant: 'm', deca: 'm', demandes: 'm', factures: 'm', depenses: 'm', agenda: 'm', documents: 'm', medias: 'm', vehicules: 'l' } },
  comptable: { l: 'Comptable (lecture)', d: { factures: 'l', depenses: 'l', documents: 'l' } }
};
const droitsHtml = (d = {}) => `<div class="droits large">${MODULES_DROITS.map(([k, l]) => `<label><span>${esc(tr(l))}</span><select class="input" data-droit="${k}">${[['', 'Aucun accès'], ['l', 'Voir'], ['m', 'Voir et modifier']].map(([v, t]) => `<option value="${v}" ${(d[k] || '') === v ? 'selected' : ''}>${tr(t)}</option>`).join('')}</select></label>`).join('')}</div>`;
const lireDroits = (z) => Object.fromEntries($$('[data-droit]', z).filter((s) => s.value).map((s) => [s.dataset.droit, s.value]));

function fiche(m) {
  const carte = openModal(`<h2 class="modal-titre">${m ? esc(m.nom) : tr('Inviter un employé')}</h2>
    <form id="form-membre" class="form-grid">
      ${m ? `<p class="large">${esc(m.email)}</p>` : `<div class="form-field large"><label for="m-nom">${tr('Nom de l’employé')} *</label><input class="input" id="m-nom" maxlength="100" required></div>`}
      <div class="large btn-row"><span>${tr('Profil rapide :')}</span>${Object.entries(PROFILS).map(([k, p]) => `<button type="button" class="puce" data-profil="${k}">${esc(tr(p.l))}</button>`).join('')}</div>
      ${droitsHtml(m?.droits)}
      <p class="form-erreur large hidden" role="alert"></p>
      <div class="form-actions large"><button type="button" class="btn-secondary" data-action="close-modal">${tr('Annuler')}</button><button type="submit" class="btn-primary">${tr(m ? 'Enregistrer' : 'Créer l’invitation')}</button></div></form>`, { large: true });
  const f = $('#form-membre', carte);
  $$('[data-profil]', f).forEach((b) => { b.onclick = () => $$('[data-droit]', f).forEach((s) => { s.value = PROFILS[b.dataset.profil].d[s.dataset.droit] || ''; }); });
  f.onsubmit = async (e) => {
    e.preventDefault();
    const droits = lireDroits(f);
    const err = (x) => { const p = $('.form-erreur', f); p.textContent = tr(x); p.classList.remove('hidden'); };
    if (!Object.keys(droits).length) return err('Donnez accès à au moins un module.');
    if (m) { modifierMembre(m.id, { droits }); closeModal(); toast('Enregistré', 'success'); return; }
    const nom = $('#m-nom', f).value.trim();
    if (!nom) return err('Le nom est obligatoire.');
    try { const url = await inviter(nom, droits); partagerLien(url, `BOUA Admin — ${nom}`, 'Envoyez ce lien à votre employé. Il crée son compte et entre dans votre espace. Le lien marche une seule fois, pendant 7 jours.'); }
    catch (x) { console.error(x); err('Firebase refuse : publiez les nouvelles règles (firestore.rules).'); }
  };
}
let zoneE = null;
export const equipe = {
  titre: 'Équipe et accès',
  rafraichir() {
    if (!zoneE?.isConnected) return;
    $('#equipe-liste', zoneE).innerHTML = table(donnees.membres, [
      { label: 'Nom', render: (r) => `<strong>${esc(r.nom)}</strong><br><small>${esc(r.email)}</small>` },
      { label: 'Accès', render: (r) => MODULES_DROITS.filter(([k]) => r.droits?.[k]).map(([k, l]) => `${r.droits[k] === 'm' ? '✏️' : '👁️'} ${esc(tr(l))}`).join(', ') },
      { label: 'Statut', render: (r) => badge(r.actif ? 'Actif' : 'Accès fermé', r.actif ? 'success' : 'danger') },
      { label: 'Actions', render: (r) => `<div class="actions">${bouton('modifier', r.id, '✏️', 'Modifier les accès')}${bouton('basculer', r.id, r.actif ? '🔒' : '🔓', r.actif ? 'Fermer l’accès' : 'Rouvrir l’accès')}${bouton('retirer', r.id, '🗑️', 'Retirer de l’équipe', 'danger')}</div>` }
    ], 'Aucun employé connecté. Envoyez une invitation.')
      + (donnees.invitations.length ? `<h3 class="sous-titre">${tr('Invitations en attente')}</h3>${table(donnees.invitations, [
        { label: 'Nom', render: (r) => esc(r.nom) }, { label: 'Expire', render: (r) => fmtDate((r.expire || '').slice(0, 10)) },
        { label: 'Actions', render: (r) => `<div class="actions">${bouton('annuler', r.id, '🗑️', 'Annuler l’invitation', 'danger')}</div>` }])}` : '');
  },
  rendre(el) {
    zoneE = el;
    el.innerHTML = `<div class="section-head"><h2>👥 ${tr('Équipe et accès')}</h2><button type="button" class="btn-primary btn-sm" data-do="inviter">➕ ${tr('Inviter un employé')}</button></div>
      <p class="aide sans">${tr('Chaque employé a son propre compte et voit seulement ce que vous autorisez. Vous pouvez fermer son accès à tout moment.')}</p><div id="equipe-liste"></div>
      <p class="aide">${tr('Vos employés déjà inscrits se connectent avec ce lien :')} <button type="button" class="btn-lien" data-do="lienEquipe"><bdi>${esc(location.origin)}/?equipe=1</bdi></button></p>`;
    el.onclick = (e) => {
      const b = e.target.closest('[data-do]'); if (!b) return;
      if (b.dataset.do === 'lienEquipe') return partagerLien(`${location.origin}/?equipe=1`, 'BOUA Admin', 'Envoyez ce lien à votre employé : il se connecte avec son email et son mot de passe.');
      const m = donnees.membres.find((x) => x.id === b.dataset.id);
      const a = b.dataset.do;
      if (a === 'inviter') fiche();
      if (a === 'annuler') annulerInvitation(b.dataset.id);
      if (!m) return;
      if (a === 'modifier') fiche(m);
      if (a === 'basculer') modifierMembre(m.id, { actif: !m.actif });
      if (a === 'retirer' && confirm(tr('Retirer {nom} de l’équipe ?', { nom: m.nom }))) retirerMembre(m.id);
    };
    equipe.rafraichir();
  }
};

// Les anciens modules gardent leur nom dans l'historique et la corbeille, mais ne se restaurent plus
const ANCIENS = [['clients', 'Clients'], ['catalogue', 'Catalogue et stock'], ['contrats', 'Contrats'], ['courriers', 'Courriers'], ['projets', 'Projets'], ['taches', 'Tâches'], ['conges', 'Congés'], ['employes', 'Employés'], ['notes', 'Notes']];
const LIB = Object.fromEntries([...MODULES_DROITS, ...ANCIENS, ['entreprise', 'Mon entreprise']]);
let zoneC = null;
export const corbeille = {
  titre: 'Corbeille',
  rafraichir() {
    if (!zoneC?.isConnected) return;
    const l = [...donnees.corbeille].sort((a, b) => b.date.localeCompare(a.date));
    $('#corb-vider', zoneC).disabled = !l.length;
    $('#corb-liste', zoneC).innerHTML = table(l, [
      { label: 'Élément', render: (r) => `<strong>${esc(r.titre || '—')}</strong>` }, { label: 'Module', render: (r) => esc(tr(LIB[r.col] || r.col)) },
      { label: 'Supprimé le', render: (r) => fmtDate(r.date.slice(0, 10)) }, { label: 'Par', render: (r) => esc(r.par) },
      { label: 'Actions', render: (r) => `<div class="actions">${ANCIENS.some((x) => x[0] === r.col) ? '' : bouton('restaurer', r.id, '♻️', 'Restaurer')}${bouton('detruire', r.id, '🗑️', 'Supprimer définitivement', 'danger')}</div>` }
    ], 'La corbeille est vide.');
  },
  rendre(el) {
    zoneC = el;
    el.innerHTML = `<div class="section-head"><h2>🗑️ ${tr('Corbeille')}</h2><button type="button" class="btn-danger btn-sm" id="corb-vider" data-do="vider">${tr('Vider la corbeille')}</button></div>
      <p class="aide sans">${tr('Les éléments supprimés restent ici 30 jours, puis disparaissent.')}</p><div id="corb-liste"></div>`;
    el.onclick = (e) => {
      const b = e.target.closest('[data-do]'); if (!b) return;
      const c = donnees.corbeille.find((x) => x.id === b.dataset.id);
      if (b.dataset.do === 'restaurer' && c) { restaurer(c); toast('Élément restauré', 'success'); }
      if (b.dataset.do === 'detruire' && c && confirm(tr('Supprimer définitivement « {nom} » ?', { nom: c.titre }))) viderCorbeille([c]);
      if (b.dataset.do === 'vider' && confirm(tr('Vider la corbeille ? Cette action est définitive.'))) viderCorbeille(donnees.corbeille);
    };
    corbeille.rafraichir();
  }
};

const ACTIONS = { creation: ['Création', 'success'], modification: ['Modification', 'info'], suppression: ['Suppression', 'danger'], restauration: ['Restauration', 'warn'] };
export const historique = {
  titre: 'Historique', rafraichir() {},
  async rendre(el) {
    el.innerHTML = `<div class="section-head"><h2>🕘 ${tr('Historique')}</h2></div><div class="filtres"><input type="search" class="input" id="h-q" placeholder="${tr('Rechercher…')}" aria-label="${tr('Rechercher')}"></div><div id="h-liste"><p>${tr('Chargement…')}</p></div>`;
    el.onclick = null;
    let l;
    try { l = await lireJournal(); } catch (e) { console.error(e); if ($('#h-liste', el)) $('#h-liste', el).innerHTML = `<p class="form-erreur">${tr('Historique indisponible. Vérifiez internet et les règles Firebase.')}</p>`; return; }
    const z = $('#h-liste', el); if (!z) return;
    let n = PAQUET;
    const montrer = (q = '') => {
      const tous = l.filter((r) => [r.nom, r.titre, tr(LIB[r.col] || r.col), tr(ACTIONS[r.action]?.[0])].join(' ').toLowerCase().includes(q.toLowerCase()));
      z.innerHTML = table(tous.slice(0, n), [
        { label: 'Date', render: (r) => esc(r.date ? new Date(r.date).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) : '') }, { label: 'Personne', render: (r) => `<strong>${esc(r.nom)}</strong>` },
        { label: 'Action', render: (r) => badge(...(ACTIONS[r.action] || [r.action, 'info'])) }, { label: 'Module', render: (r) => esc(tr(LIB[r.col] || r.col)) }, { label: 'Élément', render: (r) => esc(r.titre || '—') }], 'Aucune action enregistrée.')
        + (l.length >= 300 && n >= tous.length ? `<p class="aide">${tr('Les 300 dernières actions sont affichées.')}</p>` : '');
      suiteInfinie(z, tous.length - Math.min(n, tous.length), () => { n += PAQUET; montrer(q); });
    };
    $('#h-q', el).oninput = (e) => { n = PAQUET; montrer(e.target.value.trim()); };
    montrer();
  }
};

/* BOUA Admin — Formulaires et listes réutilisés par tous les modules */
import { tr } from './langue.js';
import { $, esc, ico, fmtTaille, openModal, closeModal, toast, table, bouton, exportCSV, nombre } from './outils.js';
import { scannerVersChamp } from './scanner.js';
import { donnees, enregistrer, mettreCorbeille, peutModifier, envoyerFichier, supprimerFichier, urlFichier } from '../cloud.js';

// Le bouton « Scanner » d'un champ fichier remplit ce champ avec le document scanné
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-scan], [data-photo], [data-choisir]'); if (!b) return;
  const { scan, photo, choisir } = b.dataset; const n = scan || photo || choisir;
  const i = b.closest('form')?.elements[n]; if (!i) return;
  if (choisir) i.click(); else scannerVersChamp(i, `scan-${n}`, !!photo);
});
// Le nom (et l'image) du fichier choisi s'affiche sous les boutons
const montrerChoix = (i) => {
  const z = i.closest('.fichier-champ')?.querySelector('.fichier-nom'); if (!z) return; const f = i.files[0];
  z.classList.toggle('scan-pret', !!f); z.textContent = f ? `✅ ${f.name} (${fmtTaille(f.size)})` : '';
  if (f && f.type.startsWith('image/')) { const im = new Image(); im.alt = ''; im.onload = im.onerror = () => URL.revokeObjectURL(im.src); im.src = URL.createObjectURL(f); z.prepend(im); }
};
document.addEventListener('change', (e) => { if (e.target.matches?.('.fichier-champ input[type=file]')) montrerChoix(e.target); });
// Sur ordinateur : on peut glisser un fichier sur le champ
document.addEventListener('dragover', (e) => { if (e.target.closest?.('.fichier-champ')) e.preventDefault(); });
document.addEventListener('drop', (e) => { const z = e.target.closest?.('.fichier-champ'); const f = e.dataTransfer?.files[0]; if (!z) return; e.preventDefault(); if (!f) return; const dt = new DataTransfer(); dt.items.add(f); const i = z.querySelector('input'); i.files = dt.files; montrerChoix(i); });
// Ouvre le formulaire d'ajout avec le scanner ou l'appareil photo déjà prêt
export function ouvrirAvec(api, champ, photo = false, valeur) { api.ouvrir(valeur); document.querySelector(`#modal [data-${photo ? 'photo' : 'scan'}=${champ}]`)?.click(); }

// Actions permises à un employé qui peut seulement consulter
const LECTURE = ['csv', 'voir', 'fichier', 'lire', 'vue', 'mois', 'album', 'partager', 'dossier', 'carte', 'carteUn', 'pieces'];

const options = (c, v) => (typeof c.options === 'function' ? c.options() : c.options)
  .map(([val, lab]) => `<option value="${esc(val)}" ${String(val) === String(v ?? '') ? 'selected' : ''}>${esc(c.brut ? lab : tr(lab))}</option>`).join('');

export function champHtml(c, v) {
  const attrs = `name="${c.n}" id="f-${c.n}" class="input" ${c.req ? 'required' : ''}`;
  let html;
  if (c.t === 'select') html = `<select ${attrs}>${options(c, v)}</select>`;
  else if (c.t === 'textarea') html = `<textarea ${attrs} maxlength="${c.max || 5000}" rows="${c.rows || 3}">${esc(v)}</textarea>`;
  else if (c.t === 'file') html = `<div class="fichier-champ"><input type="file" ${attrs.replace('class="input"', 'class="visuel-cache" tabindex="-1"')} accept="${c.accept || ''}"><div class="fichier-boutons"><button type="button" data-scan="${c.n}">${ico('scan-line')}<span>${tr('Scanner')}</span></button><button type="button" data-photo="${c.n}">${ico('camera')}<span>${tr('Photo')}</span></button><button type="button" data-choisir="${c.n}">${ico('folder')}<span>${tr('Choisir un fichier')}</span></button></div><p class="fichier-nom" role="status"></p></div>${v ? `<small>${tr('Actuel :')} ${esc(v.nom)}</small>` : ''}`;
  else if (c.t === 'number') html = `<input type="number" ${attrs} step="${c.step || '0.01'}" ${c.min != null ? `min="${c.min}"` : ''} ${c.maxi != null ? `max="${c.maxi}"` : ''} inputmode="decimal" value="${esc(v)}">`;
  else html = `<input type="${c.t || 'text'}" ${attrs} maxlength="${c.max || 200}" value="${esc(v)}">`;
  return `<div class="form-field ${c.large ? 'large' : ''}"><label for="f-${c.n}">${esc(tr(c.l))}${c.req ? ' *' : ''}</label>${html}</div>`;
}

export function lireFormulaire(form, champs) {
  const out = {};
  for (const c of champs) {
    if (c.t === 'file') continue;
    const v = form.elements[c.n].value.trim();
    out[c.n] = c.t === 'number' ? nombre(v) : v;
  }
  return out;
}

/* Ouvre un formulaire. valider(valeurs) renvoie un message d'erreur ou rien. */
export function formulaire({ titre, champs, valeur = {}, dossier = 'documents', valider, surEnvoi }) {
  const carte = openModal(`
    <h2 class="modal-titre">${esc(titre)}</h2>
    <form id="form-item" class="form-grid">
      ${champs.map((c) => champHtml(c, valeur[c.n] ?? (typeof c.def === 'function' ? c.def() : c.def))).join('')}
      <p class="form-erreur large hidden" role="alert"></p>
      <div class="form-actions large">
        <button type="button" class="btn-secondary" data-action="close-modal">${tr('Annuler')}</button>
        <button type="submit" class="btn-primary">${tr('Enregistrer')}</button>
      </div>
    </form>`);
  const form = $('#form-item', carte);
  const erreur = (m) => { const p = $('.form-erreur', form); p.textContent = tr(m || ''); p.classList.toggle('hidden', !m); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    erreur('');
    const v = { ...valeur, ...lireFormulaire(form, champs) };
    const vide = champs.find((c) => c.req && c.t !== 'file' && v[c.n] === '');
    if (vide) return erreur(tr('Le champ « {champ} » est obligatoire.', { champ: tr(vide.l) }));
    const pb = valider && valider(v);
    if (pb) return erreur(pb);
    const btn = $('[type=submit]', form);
    btn.disabled = true;
    try {
      for (const c of champs.filter((x) => x.t === 'file')) {
        const f = form.elements[c.n].files[0];
        if (!f) continue;
        btn.textContent = tr('Envoi…');
        const neuf = await envoyerFichier(f, dossier, (p) => { btn.textContent = `${tr('Envoi…')} ${p} %`; });
        if (valeur[c.n]) supprimerFichier(valeur[c.n]);
        v[c.n] = neuf;
      }
      if (!form.isConnected) { champs.filter((c) => c.t === 'file' && v[c.n] !== valeur[c.n]).forEach((c) => supprimerFichier(v[c.n])); return; }
      closeModal();
      surEnvoi(v);
    } catch (err) {
      erreur(err.message || 'Enregistrement impossible.');
      btn.disabled = false; btn.textContent = tr('Enregistrer');
    }
  };
}

export async function ouvrirFichier(f) {
  const onglet = window.open('', '_blank'); // ouvert tout de suite, sinon le navigateur le bloque
  try {
    const url = await urlFichier(f);
    if (!url) throw new Error('absent');
    if (onglet) { onglet.opener = null; onglet.location.href = url; } else location.href = url;
  } catch {
    if (onglet) onglet.close();
    toast('Fichier indisponible. Vérifiez votre connexion.', 'error');
  }
}

/* Crée un module complet : liste, recherche, filtre, ajout, modification, suppression, CSV */
// Défilement infini : on affiche les lignes par paquets, le paquet suivant arrive en approchant du bas
export const PAQUET = 30;
export function suiteInfinie(zone, reste, plus) {
  if (!reste) return;
  const s = document.createElement('div'); s.className = 'infini';
  s.innerHTML = `<button type="button" class="btn-secondary btn-sm">${tr('Afficher plus ({n} restants)', { n: reste })}</button>`;
  zone.append(s);
  const obs = 'IntersectionObserver' in window && new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { obs.disconnect(); plus(); } }, { rootMargin: '400px' });
  if (obs) obs.observe(s);
  s.firstChild.onclick = () => { if (obs) obs.disconnect(); plus(); };
}
export function creerModule(def) {
  let montres = PAQUET;
  let recherche = '';
  let filtre = '';
  let zone = null;
  const { col } = def;

  const lignes = () => {
    const q = recherche.toLowerCase();
    const source = def.source && def.source(filtre);
    return [...(source || donnees[col])]
      .filter((r) => source || !filtre || (def.filtre.test ? def.filtre.test(r, filtre) : def.filtre.valeur(r) === filtre))
      .filter((r) => !def.garder || def.garder(r))
      .filter((r) => !q || def.texte(r).toLowerCase().includes(q))
      .sort(def.tri);
  };
  const api = {
    titre: def.titre,
    element: (id) => donnees[col].find((x) => x.id === id),
    ouvrir(valeur) {
      formulaire({
        titre: `${tr(valeur?.id ? 'Modifier' : 'Ajouter')} : ${tr(def.singulier)}`,
        champs: def.champs, valeur: valeur || {}, dossier: col, valider: def.valider,
        surEnvoi(v) {
          if (!v.id) v.creeLe = new Date().toISOString();
          enregistrer(col, def.avantEnvoi ? def.avantEnvoi(v) : v);
          toast('Enregistré', 'success');
        }
      });
    },
    effacer(r) {
      if (!confirm(tr('Mettre « {nom} » à la corbeille ?', { nom: def.nom(r) }))) return false;
      mettreCorbeille(col, r);
      toast('Déplacé dans la corbeille', 'success');
      return true;
    },
    rafraichir() {
      if (!zone || !zone.isConnected) return;
      const rs = lignes();
      const vide = recherche || filtre ? 'Aucun résultat pour cette recherche.' : def.vide;
      $('#compte', zone).textContent = donnees[col].length;
      const vus = rs.slice(0, montres);
      $('#liste', zone).innerHTML = (def.haut ? def.haut() : '') + ((def.liste && def.liste(vus, vide, rs)) ?? table(vus, [
        ...def.colonnes,
        { label: 'Actions', render: (r) => `<div class="actions">${def.actions ? def.actions(r) : ''}${def.standard && !def.standard(r) ? '' : bouton('modifier', r.id, '✏️', 'Modifier') + bouton('supprimer', r.id, '🗑️', 'Supprimer', 'danger')}</div>` }
      ], vide));
      suiteInfinie($('#liste', zone), rs.length - vus.length, () => { montres += PAQUET; api.rafraichir(); });
      if (def.apres) def.apres($('#liste', zone));
    },
    rendre(el) {
      zone = el; recherche = ''; filtre = ''; montres = PAQUET;
      const lecture = !peutModifier(col);
      el.classList.toggle('lecture', lecture);
      el.innerHTML = `
        <div class="section-head">
          <h2>${def.icone} ${esc(tr(def.titre))} <span class="compteur" id="compte"></span></h2>
          <div class="btn-row">
            ${def.csv ? `<button type="button" class="btn-secondary btn-sm" data-do="csv">${tr('⬇️ CSV')}</button>` : ''}
            ${def.plus || ''}
            ${def.boutons || `<button type="button" class="btn-primary btn-sm" data-do="ajouter">${tr('➕ Ajouter')}</button>`}
          </div>
        </div>
        <div class="filtres">
          <input type="search" id="recherche" class="input" placeholder="${tr('Rechercher…')}" aria-label="${tr('Rechercher')}">
          ${def.filtre ? `<select id="filtre" class="input" aria-label="${tr('Filtrer')}"><option value="">${esc(tr(def.filtre.tous))}</option>${def.filtre.options.map(([v, l, brut]) => `<option value="${esc(v)}">${esc((brut ? l : tr(l)))}</option>`).join('')}</select>` : ''}
        </div>
        <div id="liste"></div>`;
      $('#recherche', el).oninput = (e) => { recherche = e.target.value.trim(); montres = PAQUET; api.rafraichir(); };
      if (def.filtre) $('#filtre', el).onchange = (e) => { filtre = e.target.value; montres = PAQUET; api.rafraichir(); };
      el.onclick = (e) => {
        const b = e.target.closest('[data-do]');
        if (!b) return;
        const r = donnees[col].find((x) => x.id === b.dataset.id) || (def.source && def.source(filtre)?.find((x) => x.id === b.dataset.id));
        const a = b.dataset.do;
        if (lecture && !LECTURE.includes(a)) return;
        if (def.faire && def.faire(a, r, api, b)) return;
        if (a === 'ajouter') return api.ouvrir();
        if (a === 'csv' && def.csv) return exportCSV(col, def.csv.map((c) => c[0]), lignes().map((x) => def.csv.map((c) => c[1](x))));
        if (!r) return;
        if (a === 'modifier') api.ouvrir(r);
        if (a === 'supprimer') api.effacer(r);
      };
      api.rafraichir();
    }
  };
  return api;
}

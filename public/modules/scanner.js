/* BOUA Admin — Scanner de documents (ticket, feuille de route, DeCA, facture…)
   Caméra ou photo existante → recadrage par les 4 coins → redressement → effet « document »
   → une ou plusieurs pages → PDF (ou JPEG pour les médias). Tout se fait sur l'appareil. */
import { tr } from './langue.js';
import { $, $$, esc, ico, toast } from './outils.js';
import { Pdf } from './pdf.js';

const MAX = 2000; // grand côté d'une page scannée, en pixels
const charger = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
const toile = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const versBlob = (c, q = 0.82) => new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
const octets = async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return s; };

// Matrice qui envoie le rectangle de sortie (0,0)-(w,h) sur le quadrilatère choisi
function homographie(q, w, h) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q; // haut-gauche, haut-droite, bas-droite, bas-gauche
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const d = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / d, k = (dx1 * dy3 - dx3 * dy1) / d;
  const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, c = x0, e = y1 - y0 + g * y1, f = y3 - y0 + k * y3, i = y0;
  return (u, v) => { u /= w; v /= h; const z = g * u + k * v + 1; return [(a * u + b * v + c) / z, (e * u + f * v + i) / z]; };
}
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
function redresser(img, q) {
  let w = Math.max(dist(q[0], q[1]), dist(q[3], q[2])); let h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  const k = Math.min(1, MAX / Math.max(w, h)); w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
  const src = toile(img.width, img.height); const gs = src.getContext('2d'); gs.drawImage(img, 0, 0);
  const S = gs.getImageData(0, 0, img.width, img.height).data; const W = img.width; const H = img.height;
  const out = toile(w, h); const go = out.getContext('2d'); const O = go.createImageData(w, h); const D = O.data;
  const m = homographie(q, w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let [sx, sy] = m(x + 0.5, y + 0.5); sx = Math.min(W - 1.001, Math.max(0, sx - 0.5)); sy = Math.min(H - 1.001, Math.max(0, sy - 0.5));
    const xi = sx | 0, yi = sy | 0, fx = sx - xi, fy = sy - yi; const p = (yi * W + xi) * 4; const o = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) D[o + c] = (S[p + c] * (1 - fx) + S[p + 4 + c] * fx) * (1 - fy) + (S[p + W * 4 + c] * (1 - fx) + S[p + W * 4 + 4 + c] * fx) * fy;
    D[o + 3] = 255;
  }
  go.putImageData(O, 0, 0); return out;
}
/* ---------- Détection automatique du document ----------
   Image réduite → gris → seuil d'Otsu → plus grande zone claire → ses 4 coins.
   Renvoie les coins (dans l'image d'origine) ou null si rien de net. */
const PETIT = 160;
function gris(source, w, h) {
  const c = toile(w, h); const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(source, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data; const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
  return out;
}
function otsu(v) {
  const h = new Array(256).fill(0); v.forEach((x) => h[x]++);
  let tot = 0; h.forEach((n, i) => { tot += n * i; });
  let sB = 0, wB = 0, best = 0, seuil = 128, m0 = 0, m1 = 0;
  for (let t = 0; t < 256; t++) {
    wB += h[t]; if (!wB) continue; const wF = v.length - wB; if (!wF) break;
    sB += t * h[t]; const mB = sB / wB, mF = (tot - sB) / wF; const e = wB * wF * (mB - mF) ** 2;
    if (e > best) { best = e; seuil = t; m0 = mB; m1 = mF; }
  }
  return { seuil, ecart: m1 - m0 };
}
export function detecter(source, W, H) {
  const k = PETIT / Math.max(W, H); const w = Math.max(8, Math.round(W * k)); const h = Math.max(8, Math.round(H * k));
  const v = gris(source, w, h); const { seuil, ecart } = otsu(v);
  if (ecart < 45) return null; // pas assez de différence entre la feuille et le fond
  const vu = new Uint8Array(w * h); let meilleure = null;
  for (let i0 = 0; i0 < v.length; i0++) {
    if (vu[i0] || v[i0] <= seuil) continue;
    const pile = [i0]; vu[i0] = 1; const z = []; let bord = false;
    while (pile.length) {
      const i = pile.pop(); z.push(i); const x = i % w, y = (i / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) bord = true;
      for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < v.length && !vu[j] && v[j] > seuil && Math.abs((j % w) - x) <= 1) { vu[j] = 1; pile.push(j); }
    }
    if (!meilleure || z.length > meilleure.z.length) meilleure = { z, bord };
  }
  if (!meilleure) return null;
  const n = meilleure.z.length; const part = n / v.length;
  if (part < 0.12 || part > 0.93) return null;
  let tl, tr, br, bl; let a = Infinity, b = -Infinity, c = -Infinity, d = Infinity;
  for (const i of meilleure.z) { const x = i % w, y = (i / w) | 0; if (x + y < a) { a = x + y; tl = [x, y]; } if (x + y > c) { c = x + y; br = [x, y]; } if (x - y > b) { b = x - y; tr = [x, y]; } if (x - y < d) { d = x - y; bl = [x, y]; } }
  const q = [tl, tr, br, bl];
  const aire = Math.abs(q.reduce((s, p, i) => { const r = q[(i + 1) % 4]; return s + p[0] * r[1] - r[0] * p[1]; }, 0)) / 2;
  if (aire < n * 0.8 || aire > n * 1.25) return null; // la zone n'a pas une forme de feuille
  return q.map(([x, y]) => [Math.min(W, Math.max(0, (x + 0.5) / k)), Math.min(H, Math.max(0, (y + 0.5) / k))]);
}
const lireAuto = () => { try { return localStorage.getItem('boua_scan_auto') !== 'non'; } catch { return true; } };
const noterAuto = (v) => { try { localStorage.setItem('boua_scan_auto', v ? 'oui' : 'non'); } catch { /* mode privé */ } };

// Couleur du papier autour de chaque point (image très floue)
function papier(c) {
  const { width: w, height: h } = c;
  const p = toile(Math.max(1, w >> 4), Math.max(1, h >> 4)); p.getContext('2d').drawImage(c, 0, 0, p.width, p.height);
  const f = toile(w, h); const gf = f.getContext('2d'); gf.filter = 'blur(6px)'; gf.drawImage(p, 0, 0, w, h); return gf.getImageData(0, 0, w, h).data;
}
// « Document » : on retire les ombres (fond estimé flou) puis on renforce le contraste
function effet(c, mode) {
  if (mode === 'couleur') return c;
  if (mode === 'net') return couleurNette(c);
  const { width: w, height: h } = c; const g = c.getContext('2d'); const I = g.getImageData(0, 0, w, h); const D = I.data;
  if (mode === 'gris') { for (let i = 0; i < D.length; i += 4) { const v = D[i] * 0.3 + D[i + 1] * 0.59 + D[i + 2] * 0.11; D[i] = D[i + 1] = D[i + 2] = v; } g.putImageData(I, 0, 0); return c; }
  const B = papier(c);
  for (let i = 0; i < D.length; i += 4) {
    const v = D[i] * 0.3 + D[i + 1] * 0.59 + D[i + 2] * 0.11; const fond = Math.max(40, B[i] * 0.3 + B[i + 1] * 0.59 + B[i + 2] * 0.11);
    let n = (v / fond) * 255; n = (n - 150) * 255 / 95; n = n < 0 ? 0 : n > 255 ? 255 : n;
    D[i] = D[i + 1] = D[i + 2] = n;
  }
  g.putImageData(I, 0, 0); return c;
}
// « Couleur nette » : on garde les couleurs (tampons, logos) mais le papier redevient blanc
function couleurNette(c) {
  const { width: w, height: h } = c; const g = c.getContext('2d'); const I = g.getImageData(0, 0, w, h); const D = I.data; const B = papier(c);
  for (let i = 0; i < D.length; i += 4) for (let k = 0; k < 3; k++) { const n = (D[i + k] / Math.max(60, B[i + k]) * 255 - 60) * 1.38; D[i + k] = n < 0 ? 0 : n > 255 ? 255 : n; }
  g.putImageData(I, 0, 0); return c;
}
const tourner = (c) => { const o = toile(c.height, c.width); const g = o.getContext('2d'); g.translate(o.width, 0); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0); return o; };

const reduire = (c, k) => { const o = toile(Math.round(c.width * k), Math.round(c.height * k)); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o; };
// Un PDF léger (moins de 650 Ko si possible) passe partout, même sans Firebase Storage
async function enPdf(pages) {
  let jpeg = await Promise.all(pages.map(async (c) => [c, await octets(await versBlob(c))]));
  if (jpeg.reduce((s, [, j]) => s + j.length, 0) > 650000) jpeg = await Promise.all(pages.map(async (c) => { const r = reduire(c, 0.75); return [r, await octets(await versBlob(r, 0.6))]; }));
  const p = new Pdf();
  jpeg.forEach(([c, j], i) => {
    const H = Math.round(595 * c.height / c.width);
    if (i) p.nouvelle(595, H); else Object.assign(p.p, { w: 595, h: H });
    p.image(j, c.width, c.height, 0, 0, 595, H);
  });
  const t = p.octets({ titre: 'Scan', auteur: 'BOUA Admin' }); const u = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
  return new Blob([u], { type: 'application/pdf' });
}

const copier = (c, max = 1e5) => { const k = Math.min(1, max / Math.max(c.width, c.height)); const o = toile(Math.max(1, Math.round(c.width * k)), Math.max(1, Math.round(c.height * k))); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o; };
const RENDUS = [['document', 'Document'], ['net', 'Couleur nette'], ['gris', 'Gris'], ['couleur', 'Couleur']];

/* Ouvre le scanner. sortie : 'pdf' (un fichier, plusieurs pages) ou 'jpg' (un fichier par page).
   photo : ouvre directement l'onglet « Photo » (image entière, sans recadrage).
   Renvoie une liste de fichiers, vide si la personne annule. */
export function scanner({ titre = 'Scanner un document', sortie = 'pdf', nom = 'scan', photo = false } = {}) {
  return new Promise((fini) => {
    const fond = document.createElement('div'); fond.className = 'scanner'; fond.setAttribute('role', 'dialog'); fond.setAttribute('aria-modal', 'true'); fond.setAttribute('aria-label', tr(titre));
    document.body.append(fond);
    const avant = document.activeElement;
    // Une page : { c: image finie, v: vignette, src: photo d'origine, coins, mode, photo }
    let flux = null; let pages = []; let image = null; let coins = null; let mode = 'document'; let reprise = -1;
    let auto = lireAuto(); let minuteur = null; let ferme = false; let lampe = false; let zoom = 1;
    const arreterAuto = () => { clearInterval(minuteur); minuteur = null; };
    // Prise automatique : quand une feuille est trouvée et que l'image ne bouge plus pendant ~1 seconde
    function demarrerAuto(v) {
      arreterAuto(); let ancien = null; let stable = 0;
      minuteur = setInterval(() => {
        if (!v.isConnected) return arreterAuto();
        if (!v.videoWidth || v.readyState < 2) return;
        const W = v.videoWidth, H = v.videoHeight; const q = detecter(v, W, H);
        const k = 48 / Math.max(W, H); const g = gris(v, Math.round(W * k), Math.round(H * k));
        let diff = 255; if (ancien && ancien.length === g.length) { diff = 0; for (let i = 0; i < g.length; i++) diff += Math.abs(g[i] - ancien[i]); diff /= g.length; }
        ancien = g;
        if (q && diff < 7) stable++; else stable = 0;
        const r = v.getBoundingClientRect(); const z = v.parentElement.getBoundingClientRect(); const sv = $('#scan-vise', fond); const aide = $('.scan-aide', fond);
        if (sv) sv.innerHTML = q ? `<polygon class="${stable >= 2 ? 'pret' : ''}" points="${q.map(([x, y]) => `${r.left - z.left + x * r.width / W},${r.top - z.top + y * r.height / H}`).join(' ')}"/>` : '';
        $('.scan-zone', fond)?.classList.toggle('trouve', !!q);
        const d = $('.scan-declic', fond); if (d) d.style.setProperty('--avance', `${Math.min(4, stable) * 25}%`);
        if (aide) aide.textContent = tr(q ? (stable ? 'Document trouvé. Ne bougez plus…' : 'Document trouvé. Tenez le téléphone immobile.') : 'Cherche le document… Posez-le sur un fond plus sombre.');
        if (stable >= 4) { arreterAuto(); prendre(v, q); }
      }, 250);
    }
    const eclair = () => { const e = document.createElement('i'); e.className = 'scan-eclair'; fond.append(e); setTimeout(() => e.remove(), 260); if (navigator.vibrate) try { navigator.vibrate(60); } catch { /* sans vibreur */ } };
    function prendre(v, q) {
      const c = toile(v.videoWidth, v.videoHeight); c.getContext('2d').drawImage(v, 0, 0); eclair();
      if (photo) { ajouter({ c: copier(c, MAX), photo: true }); return viseur(); }
      recadrer(c, q || detecter(c, c.width, c.height));
    }
    function ajouter(p) { p.v = copier(p.c, 160).toDataURL('image/jpeg', 0.7); if (reprise >= 0 && pages[reprise]) pages[reprise] = p; else pages.push(p); reprise = -1; }
    const couper = () => { if (flux) flux.getTracks().forEach((t) => t.stop()); flux = null; };
    const fermer = (res) => { ferme = true; arreterAuto(); couper(); fond.remove(); document.removeEventListener('keydown', touche, true); avant?.focus?.(); fini(res); };
    const abandonner = () => { if (!pages.length || confirm(tr('Fermer sans garder les {n} page(s) ?', { n: pages.length }))) fermer([]); };
    const touche = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); abandonner(); } };
    document.addEventListener('keydown', touche, true);
    const vignettes = () => pages.length ? `<div class="scan-pages">${pages.map((p, i) => `<span><button type="button" class="scan-vig" data-s="${p.photo ? 'voir' : 'corriger'}" data-i="${i}" aria-label="${tr(p.photo ? 'Page' : 'Corriger la page')} ${i + 1}"><img src="${p.v}" alt=""><b>${i + 1}</b></button>${i ? `<button type="button" class="scan-avant" data-s="avancer" data-i="${i}" aria-label="${tr('Avancer la page')} ${i + 1}">${ico('chevron-left')}</button>` : ''}<button type="button" class="scan-sup" data-s="sup" data-i="${i}" aria-label="${tr('Retirer la page')} ${i + 1}">${ico('x')}</button></span>`).join('')}</div>` : '';
    const barre = (milieu, fin = true) => `<div class="scan-tete"><button type="button" class="scan-rond" data-s="annuler" aria-label="${tr('Annuler')}">${ico('x')}</button><strong>${esc(tr(titre))}</strong>${pages.length && fin ? `<button type="button" class="scan-fin" data-s="fin">${ico('check')} ${tr('Terminer')} (${pages.length})</button>` : '<span class="scan-vide"></span>'}</div>${milieu}`;
    const piste = () => flux?.getVideoTracks?.()[0];
    const possible = () => { try { return piste()?.getCapabilities?.() || {}; } catch { return {}; } };

    async function viseur() {
      arreterAuto(); reprise = -1;
      fond.innerHTML = barre(`<div class="scan-zone ${photo ? 'mode-photo' : ''}"><video id="scan-video" autoplay playsinline muted></video>${photo ? '' : '<div class="scan-cadre"><i></i><i></i><i></i><i></i><b></b></div>'}<svg id="scan-vise" aria-hidden="true"></svg>
          <div class="scan-outils"><button type="button" class="scan-rond hidden" data-s="lampe" aria-pressed="${lampe}" aria-label="${tr('Lampe')}">${ico('zap')}</button><button type="button" class="scan-rond hidden" data-s="zoom" aria-label="${tr('Zoom')}">${zoom}×</button></div></div>
        <p class="scan-aide" role="status">${tr(photo ? 'Prenez une ou plusieurs photos, puis touchez « Terminer ».' : 'Posez le document à plat, bien éclairé, et visez-le en entier.')}</p>${vignettes()}
        <div class="scan-onglets" role="group" aria-label="${tr('Type de prise')}"><button type="button" data-s="type" data-t="document" aria-pressed="${!photo}">${tr('Document')}</button><button type="button" data-s="type" data-t="photo" aria-pressed="${photo}">${tr('Photo')}</button></div>
        <div class="scan-actions"><button type="button" class="scan-cote" data-s="galerie">${ico('image')}<span>${tr('Galerie')}</span></button><button type="button" class="scan-declic" data-s="declic" aria-label="${tr('Prendre la page')}"></button>${photo ? '<span class="scan-cote"></span>' : `<button type="button" class="scan-cote scan-auto" data-s="auto" aria-pressed="${auto}">${ico('scan-line')}<span>${tr(auto ? 'Auto : oui' : 'Auto : non')}</span></button>`}</div><input type="file" accept="image/*" multiple class="visuel-cache" id="scan-photo" tabindex="-1" aria-hidden="true">`);
      $('#scan-photo', fond).onchange = (e) => { const l = [...e.target.files]; if (l.length) ouvrirPhotos(l); };
      $('[data-s=declic]', fond).focus();
      const rien = (m) => { const a = $('.scan-aide', fond); if (a) a.textContent = tr(m); };
      if (!navigator.mediaDevices?.getUserMedia) return rien('Caméra indisponible : choisissez une photo.');
      try {
        if (!flux) {
          const f = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 2560 }, height: { ideal: 1920 } } });
          if (ferme) { f.getTracks().forEach((t) => t.stop()); return; }
          if (flux) f.getTracks().forEach((t) => t.stop()); else flux = f;
        }
        const v = $('#scan-video', fond); if (!v) return;
        v.srcObject = flux; const c = possible();
        $('[data-s=lampe]', fond).classList.toggle('hidden', !c.torch); $('[data-s=zoom]', fond).classList.toggle('hidden', !(c.zoom?.max >= 2));
        if (auto && !photo) demarrerAuto(v);
      } catch (e) { console.warn(e); rien(e.name === 'NotAllowedError' ? 'Accès à la caméra refusé. Autorisez-la dans les réglages du navigateur, ou choisissez une photo.' : 'Caméra indisponible : choisissez une photo.'); }
    }
    async function lirePhoto(f) {
      const u = URL.createObjectURL(f);
      try { const i = await charger(u); const k = Math.min(1, 3200 / Math.max(i.naturalWidth, i.naturalHeight)); const c = toile(Math.round(i.naturalWidth * k), Math.round(i.naturalHeight * k)); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c; }
      finally { URL.revokeObjectURL(u); }
    }
    // Une photo : on montre les coins. Plusieurs : chaque page est redressée toute seule, on corrige ensuite si besoin
    async function ouvrirPhotos(l) {
      arreterAuto(); let n = 0;
      for (const f of l) {
        try {
          const c = await lirePhoto(f); if (ferme) return;
          if (photo) ajouter({ c: copier(c, MAX), photo: true });
          else {
            const q = detecter(c, c.width, c.height); if (l.length === 1) return recadrer(c, q);
            const k = q || [[0, 0], [c.width, 0], [c.width, c.height], [0, c.height]];
            ajouter({ c: effet(redresser(c, k), mode), src: await versBlob(c, 0.9), coins: k, mode });
          }
          n++;
        } catch (e) { console.warn(e); toast('Image illisible', 'error'); }
      }
      if (ferme) return;
      if (n) toast(tr('{n} page(s) ajoutée(s). Touchez une page pour la corriger.', { n }), 'success', 4000);
      viseur();
    }
    function recadrer(c, trouve, garde = false) {
      arreterAuto();
      image = c; const m = 0.04; const W0 = c.width; const H0 = c.height;
      coins = trouve || [[W0 * m, H0 * m], [W0 * (1 - m), H0 * m], [W0 * (1 - m), H0 * (1 - m)], [W0 * m, H0 * (1 - m)]];
      fond.innerHTML = barre(`<div class="scan-zone recadrage"><div class="scan-image"><canvas id="scan-vue"></canvas><svg id="scan-traits" aria-hidden="true"></svg>${coins.map((_, i) => `<button type="button" class="scan-coin" data-c="${i}" aria-label="${tr('Coin')} ${i + 1}"></button>`).join('')}</div><canvas class="scan-loupe" width="120" height="120" aria-hidden="true" hidden></canvas></div>
        <p class="scan-aide">${tr(garde ? 'Corrigez les coins ou le rendu, puis gardez la page.' : trouve ? 'Bords trouvés automatiquement. Corrigez les coins si besoin.' : 'Glissez les 4 coins sur les bords du document.')}</p>
        <div class="scan-outils-bas"><button type="button" data-s="auto-coins">${ico('crop')}<span>${tr('Bords auto')}</span></button><button type="button" data-s="tout">${ico('maximize')}<span>${tr('Page entière')}</span></button><button type="button" data-s="tourner">${ico('rotate-cw')}<span>${tr('Tourner')}</span></button></div>
        <div class="scan-modes" role="group" aria-label="${tr('Rendu')}">${RENDUS.map(([k, l]) => `<button type="button" class="puce ${k === mode ? 'active' : ''}" aria-pressed="${k === mode}" data-s="mode" data-m="${k}">${tr(l)}</button>`).join('')}</div>
        <div class="scan-actions"><button type="button" class="btn-secondary" data-s="refaire">${ico('rotate-ccw')} ${tr(garde ? 'Retour' : 'Reprendre')}</button><button type="button" class="btn-orange" data-s="garder">${ico('check')} ${tr('Garder cette page')}</button></div>`, false);
      const vue = $('#scan-vue', fond); const zone = $('.scan-image', fond); const loupe = $('.scan-loupe', fond);
      let brut = null; let net = null; // photo réduite, et la même avec le rendu choisi
      const peindre = () => { brut = copier(image, 1100); net = effet(copier(brut), mode); vue.width = brut.width; vue.height = brut.height; };
      // Le rendu se voit seulement dans la feuille ; autour, la vraie photo aide à placer les coins
      const composer = () => {
        const g = vue.getContext('2d'); const k = brut.width / image.width; g.drawImage(brut, 0, 0); g.save(); g.beginPath();
        coins.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * k, y * k)); g.closePath(); g.clip(); g.drawImage(net, 0, 0); g.restore();
      };
      const placer = () => {
        if (!vue.isConnected) { obs.disconnect(); return; }
        composer(); const r = vue.getBoundingClientRect(); const z = zone.getBoundingClientRect(); const sx = r.width / image.width; const sy = r.height / image.height;
        $$('.scan-coin', fond).forEach((b, i) => { b.style.left = `${r.left - z.left + coins[i][0] * sx}px`; b.style.top = `${r.top - z.top + coins[i][1] * sy}px`; });
        $('#scan-traits', fond).innerHTML = `<polygon points="${coins.map(([x, y]) => `${r.left - z.left + x * sx},${r.top - z.top + y * sy}`).join(' ')}"/>`;
      };
      const grossir = (i) => {
        const [x, y] = coins[i]; const t = Math.max(image.width, image.height) / 9; const g = loupe.getContext('2d');
        g.fillStyle = '#000'; g.fillRect(0, 0, 120, 120); g.drawImage(image, x - t / 2, y - t / 2, t, t, 0, 0, 120, 120);
        g.strokeStyle = '#f28a1c'; g.lineWidth = 2; g.beginPath(); g.moveTo(60, 42); g.lineTo(60, 78); g.moveTo(42, 60); g.lineTo(78, 60); g.stroke();
        loupe.hidden = false; loupe.classList.toggle('droite', x < image.width / 2);
      };
      const obs = new ResizeObserver(() => requestAnimationFrame(placer)); peindre(); requestAnimationFrame(placer); obs.observe(vue);
      const borner = (x, y) => [Math.min(image.width, Math.max(0, x)), Math.min(image.height, Math.max(0, y))];
      $$('.scan-coin', fond).forEach((b) => {
        const i = +b.dataset.c;
        b.onpointerdown = (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('tenu'); grossir(i); };
        b.onpointermove = (e) => { if (!b.hasPointerCapture(e.pointerId)) return; const r = vue.getBoundingClientRect(); coins[i] = borner((e.clientX - r.left) * image.width / r.width, (e.clientY - r.top) * image.height / r.height); placer(); grossir(i); };
        b.onpointerup = b.onpointercancel = () => { b.classList.remove('tenu'); loupe.hidden = true; };
        b.onkeydown = (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); const pas = Math.max(image.width, image.height) / 100; coins[i] = borner(coins[i][0] + d[0] * pas, coins[i][1] + d[1] * pas); placer(); };
      });
      fond._placer = placer; fond._peindre = peindre;
    }
    fond.onclick = async (e) => {
      const b = e.target.closest('[data-s]'); if (!b) return;
      const s = b.dataset.s; const i = +b.dataset.i;
      if (s === 'annuler') return abandonner();
      if (s === 'galerie') return $('#scan-photo', fond).click();
      if (s === 'declic') { const v = $('#scan-video', fond); if (!v?.videoWidth) return toast('La caméra n’est pas prête.', 'error'); return prendre(v); }
      if (s === 'type') { photo = b.dataset.t === 'photo'; return viseur(); }
      if (s === 'lampe') { try { await piste().applyConstraints({ advanced: [{ torch: !lampe }] }); lampe = !lampe; b.setAttribute('aria-pressed', lampe); } catch (x) { console.warn(x); toast('Lampe indisponible sur cet appareil.'); } return; }
      if (s === 'zoom') { const z = zoom === 1 ? 2 : 1; try { await piste().applyConstraints({ advanced: [{ zoom: Math.max(possible().zoom.min || 1, z) }] }); zoom = z; b.textContent = `${zoom}×`; } catch (x) { console.warn(x); } return; }
      if (s === 'auto') { auto = !auto; noterAuto(auto); b.setAttribute('aria-pressed', auto); $('span', b).textContent = tr(auto ? 'Auto : oui' : 'Auto : non'); const v = $('#scan-video', fond); if (auto && v) demarrerAuto(v); else { arreterAuto(); const sv = $('#scan-vise', fond); if (sv) sv.innerHTML = ''; $('.scan-declic', fond).style.removeProperty('--avance'); } return; }
      if (s === 'mode') { mode = b.dataset.m; $$('[data-s=mode]', fond).forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', x === b); }); fond._peindre(); return fond._placer(); }
      if (s === 'tourner') { const H = image.height; const r_ = ([x, y]) => [H - y, x]; coins = [r_(coins[3]), r_(coins[0]), r_(coins[1]), r_(coins[2])]; image = tourner(image); fond._peindre(); return fond._placer(); }
      if (s === 'auto-coins') { const q = detecter(image, image.width, image.height); if (q) { coins = q; fond._placer(); } else toast('Bords du document introuvables. Placez les coins à la main.'); return; }
      if (s === 'tout') { coins = [[0, 0], [image.width, 0], [image.width, image.height], [0, image.height]]; return fond._placer(); }
      if (s === 'refaire') return viseur();
      if (s === 'sup') { pages.splice(i, 1); return viseur(); }
      if (s === 'avancer') { pages.splice(i - 1, 0, pages.splice(i, 1)[0]); return viseur(); }
      if (s === 'voir') { arreterAuto(); const d = Object.assign(document.createElement('button'), { type: 'button', className: 'scan-plein' }); d.setAttribute('aria-label', tr('Fermer')); d.append(Object.assign(new Image(), { src: pages[i].c.toDataURL('image/jpeg', 0.8), alt: '' })); d.onclick = () => d.remove(); fond.append(d); d.focus(); return; }
      if (s === 'corriger') { const p = pages[i]; arreterAuto(); try { const c = await lirePhoto(p.src); if (ferme) return; reprise = i; mode = p.mode; recadrer(c, p.coins.map((x) => [...x]), true); } catch (x) { console.warn(x); viseur(); } return; }
      if (s === 'garder') {
        b.disabled = true; b.textContent = tr('Traitement…');
        await new Promise((r) => { setTimeout(r, 30); });
        const neuve = reprise < 0;
        ajouter({ c: effet(redresser(image, coins), mode), src: await versBlob(image, 0.9), coins, mode });
        if (ferme) return;
        toast(neuve ? 'Page ajoutée. Scannez la suivante ou touchez « Terminer ».' : 'Page corrigée', 'success', 4000);
        return viseur();
      }
      if (s === 'fin') { b.disabled = true; b.textContent = tr('Traitement…'); arreterAuto(); return terminer(); }
    };
    async function terminer() {
      const date = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-'); const l = pages.map((p) => p.c);
      const base = pages.every((p) => p.photo) ? nom.replace(/^scan/, 'photo') : nom;
      if (sortie === 'jpg' || (l.length === 1 && pages[0].photo)) return fermer(await Promise.all(l.map(async (c, i) => new File([await versBlob(c, 0.85)], `${base}-${date}${l.length > 1 ? `-${i + 1}` : ''}.jpg`, { type: 'image/jpeg' }))));
      fermer([new File([await enPdf(l)], `${base}-${date}.pdf`, { type: 'application/pdf' })]);
    }
    viseur();
  });
}

/* Boutons « Scanner » et « Photo » d'un champ fichier : le résultat remplace le fichier choisi */
export async function scannerVersChamp(input, nom, photo = false) {
  const pdf = !input.accept || /pdf/.test(input.accept);
  const [f] = await scanner({ titre: photo ? 'Prendre une photo' : 'Scanner un document', sortie: pdf ? 'pdf' : 'jpg', nom, photo });
  if (!f || !input.isConnected) return;
  const dt = new DataTransfer(); dt.items.add(f); input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

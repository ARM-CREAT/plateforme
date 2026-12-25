/* BOUA Admin — Liens YouTube, Facebook et TikTok (partagé avec la page publique)
   Seules ces adresses sont acceptées ; le lecteur est toujours recalculé à partir de l'adresse. */
import { tr } from './langue.js';
import { esc } from './outils.js';

export const RESEAUX = { youtube: ['YouTube', '▶️'], facebook: ['Facebook', '📘'], tiktok: ['TikTok', '🎵'] };
export function analyser(texte) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(texte.trim()) ? texte.trim() : `https://${texte.trim()}`); } catch { return null; }
  u.protocol = 'https:';
  const h = u.hostname.toLowerCase().replace(/^(www|m|web)\./, ''); const p = u.pathname.split('/').filter(Boolean);
  if (u.username || u.port) return null;
  if (['youtube.com', 'youtu.be', 'music.youtube.com', 'youtube-nocookie.com'].includes(h)) {
    const id = h === 'youtu.be' ? p[0] : p[0] === 'watch' ? u.searchParams.get('v') : ['shorts', 'live', 'embed'].includes(p[0]) ? p[1] : '';
    if (/^[\w-]{11}$/.test(id || '')) return { reseau: 'youtube', url: `https://www.youtube.com/watch?v=${id}`, lecteur: `https://www.youtube-nocookie.com/embed/${id}`, image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, vertical: p[0] === 'shorts' };
    return p.length ? { reseau: 'youtube', url: u.href } : null; // chaîne ou liste : simple lien
  }
  if (h === 'tiktok.com' || h === 'vm.tiktok.com' || h === 'vt.tiktok.com') {
    const id = u.pathname.match(/\/(?:video|photo)\/(\d{8,25})/)?.[1];
    if (!p.length) return null;
    return id ? { reseau: 'tiktok', url: `https://www.tiktok.com${u.pathname}`, lecteur: `https://www.tiktok.com/player/v1/${id}`, vertical: true } : { reseau: 'tiktok', url: u.href };
  }
  if (h === 'facebook.com' || h === 'fb.watch' || h === 'fb.com') {
    if (!p.length && !u.search) return null;
    const video = h === 'fb.watch' || /\/(videos|reel|watch)\b/.test(u.pathname);
    const post = /\/(posts|photos|photo|permalink\.php|photo\.php)\b/.test(u.pathname);
    return { reseau: 'facebook', url: u.href, ...(video || post ? { lecteur: `https://www.facebook.com/plugins/${video ? 'video' : 'post'}.php?href=${encodeURIComponent(u.href)}&show_text=${video ? 'false' : 'true'}&width=500` } : {}), vertical: /\/reel\b/.test(u.pathname) };
  }
  return null;
}
export const vignette = (a) => `${a.image ? `<img src="${esc(a.image)}" alt="" loading="lazy">` : `<span class="reseau ${a.reseau}">${RESEAUX[a.reseau][1]}<b>${RESEAUX[a.reseau][0]}</b></span>`}${a.lecteur ? '<span class="lecture">▶</span>' : ''}`;
export const lecteurHtml = (a, nom) => `<h2 class="modal-titre">${esc(nom || RESEAUX[a.reseau][0])}</h2>
  ${a.lecteur ? `<div class="lecteur ${a.vertical ? 'vertical' : ''}"><iframe src="${esc(a.lecteur)}" title="${esc(nom || RESEAUX[a.reseau][0])}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>` : ''}
  <p class="centre-texte"><a class="btn-primary" href="${esc(a.url)}" target="_blank" rel="noopener">${tr('Ouvrir sur')} ${RESEAUX[a.reseau][0]} ↗</a></p>`;

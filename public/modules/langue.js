/* BOUA Admin — Langues : français (texte d'origine), espagnol, arabe, anglais.
   tr('Texte français') renvoie la traduction ; s'il en manque une, le français s'affiche. */
export const LANGUES = [['fr', 'Français'], ['es', 'Español'], ['ar', 'العربية'], ['en', 'English']];
const codes = LANGUES.map((l) => l[0]);
const lire = () => { try { return localStorage.getItem('boua_langue'); } catch { return null; } };
const noter = (l) => { try { localStorage.setItem('boua_langue', l); } catch { /* mode privé */ } };

function choisir() {
  const url = new URLSearchParams(location.search).get('lang');
  if (codes.includes(url)) return url;
  if (codes.includes(lire())) return lire();
  if (/bot|crawl|spider/i.test(navigator.userAgent)) return 'fr';
  return (navigator.languages || [navigator.language]).map((l) => String(l).slice(0, 2)).find((l) => codes.includes(l)) || 'fr';
}
export const langue = choisir();
export const locale = { fr: 'fr-FR', es: 'es-ES', ar: 'ar-u-nu-latn', en: 'en-GB' }[langue];
export const rtl = langue === 'ar';
document.documentElement.lang = langue;
document.documentElement.dir = rtl ? 'rtl' : 'ltr';

let dico = {};
if (langue !== 'fr') {
  try { dico = (await import(`../langues/${langue}.js`)).default; } catch (e) { console.warn('[Langue]', e); }
}

export const manquants = new Set(); // utile pour vérifier les traductions
export function tr(texte, valeurs) {
  const s = String(texte ?? '');
  let r = s;
  if (langue !== 'fr' && /\p{L}{2}/u.test(s)) {
    const [, avant, coeur, apres] = s.match(/^([^\p{L}«{]*)([\s\S]*?)(\s*)$/u);
    if (Object.hasOwn(dico, coeur)) r = avant + dico[coeur] + apres; else manquants.add(coeur);
  }
  return valeurs ? r.replace(/\{(\w+)\}/g, (m, k) => (k in valeurs ? valeurs[k] : m)) : r;
}

export function changerLangue(l) {
  if (!codes.includes(l)) return;
  noter(l);
  const u = new URL(location.href);
  u.searchParams.delete('lang');
  history.replaceState(null, '', u);
  location.reload();
}
// Traduit la structure fixe d'une page (jamais les données saisies par les utilisateurs)
export function traduirePage(racine = document.body) {
  if (langue !== 'fr') {
    const w = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (/^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentElement.tagName) || n.parentElement.closest('[translate=no]')) continue;
      const m = n.data.match(/^(\s*)([\s\S]*?)(\s*)$/);
      if (m[2]) n.data = m[1] + tr(m[2].replace(/\s+/g, ' ')) + m[3];
    }
    racine.querySelectorAll('[aria-label],[placeholder],[title]').forEach((e) => ['aria-label', 'placeholder', 'title']
      .forEach((a) => e.hasAttribute(a) && e.setAttribute(a, tr(e.getAttribute(a)))));
  }
  racine.querySelectorAll('select.choix-langue').forEach((s) => {
    s.innerHTML = LANGUES.map(([c, l]) => `<option value="${c}" ${c === langue ? 'selected' : ''}>${l}</option>`).join('');
    s.onchange = () => changerLangue(s.value);
  });
}

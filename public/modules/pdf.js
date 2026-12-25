/* BOUA Admin — Petit générateur de PDF « natif » (texte réel, pas une image).
   Unités : points (A4 = 595 × 842), origine en haut à gauche. */
const L = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const SPECIAUX = { '€': 128, '‚': 130, '„': 132, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, 'Š': 138, 'š': 154, 'Ž': 142, 'ž': 158, 'Œ': 140, 'œ': 156 };
const code = (c) => { const n = c.codePointAt(0); return (n >= 32 && n < 127) || (n >= 160 && n < 256) ? n : SPECIAUX[c] || 0; };
export const imprimable = (s) => [...String(s)].every((c) => c === '\n' || code(c)); // lettres latines seulement
const base = (c) => c.normalize('NFD')[0];
const largeur = (s, taille, gras) => [...s].reduce((t, c) => t + (L[base(c).charCodeAt(0) - 32] || 556), 0) / 1000 * taille * (gras ? 1.07 : 1);
const texteP = (s) => [...s].map((c) => { const n = code(c) || 63; return n === 40 || n === 41 || n === 92 ? '\\' + String.fromCharCode(n) : n < 127 ? String.fromCharCode(n) : '\\' + n.toString(8).padStart(3, '0'); }).join('');
const dateP = (d) => { const p = (n) => String(n).padStart(2, '0'); const z = -d.getTimezoneOffset(); return `D:${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${z < 0 ? '-' : '+'}${p(Math.floor(Math.abs(z) / 60))}'${p(Math.abs(z) % 60)}'`; };

export class Pdf {
  constructor() { this.pages = []; this.images = []; this.nouvelle(); }
  nouvelle(w = 595, h = 842) { this.p = { c: [], w, h, im: [] }; this.c = this.p.c; this.pages.push(this.p); }
  // Image JPEG (octets en texte « binaire ») posée sur la page en cours
  image(jpeg, largeurPx, hauteurPx, x, y, w, h) {
    const n = this.images.push({ jpeg, largeurPx, hauteurPx }); this.p.im.push(n);
    this.c.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${(this.p.h - y - h).toFixed(2)} cm /Im${n} Do Q`);
  }
  texte(x, y, s, { taille = 10, gras = false, gris = 0 } = {}) {
    this.c.push(`BT ${gris} g /F${gras ? 2 : 1} ${taille} Tf ${x.toFixed(2)} ${(this.p.h - y).toFixed(2)} Td (${texteP(String(s))}) Tj ET`);
  }
  large(s, taille = 10, gras = false) { return largeur(String(s), taille, gras); }
  // Écrit un texte sur plusieurs lignes et renvoie la position verticale suivante
  bloc(x, y, s, large, o = {}) {
    const t = o.taille || 10;
    for (const l of this.lignes(s, large, t, o.gras)) { this.texte(x, y, l, o); y += t * 1.35; }
    return y;
  }
  lignes(s, large, taille = 10, gras = false) {
    const out = [];
    for (const par of String(s ?? '').split('\n')) {
      let l = '';
      for (let mot of par.split(/\s+/)) {
        while (largeur(mot, taille, gras) > large) { // mot trop long (une adresse web)
          let n = mot.length; while (n > 1 && largeur(mot.slice(0, n), taille, gras) > large) n--;
          if (l) { out.push(l); l = ''; }
          out.push(mot.slice(0, n)); mot = mot.slice(n);
        }
        if (l && largeur(`${l} ${mot}`, taille, gras) > large) { out.push(l); l = mot; } else l = l ? `${l} ${mot}` : mot;
      }
      out.push(l);
    }
    return out;
  }
  cadre(x, y, w, h, gris = 0.6) { this.c.push(`${gris} G 0.8 w ${x} ${(this.p.h - y - h).toFixed(2)} ${w} ${h.toFixed(2)} re S`); }
  fond(x, y, w, h, gris = 0) { this.c.push(`${gris} g ${x.toFixed(3)} ${(this.p.h - y - h).toFixed(3)} ${w.toFixed(3)} ${h.toFixed(3)} re f`); }
  octets({ titre = '', auteur = '', cree = new Date(), modifie = cree } = {}) {
    const o = []; const n = this.pages.length;
    o[1] = '<< /Type /Catalog /Pages 2 0 R /Lang (es-ES) >>';
    o[2] = `<< /Type /Pages /Count ${n} /Kids [${this.pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`;
    const im0 = 6 + n * 2; // les images viennent après les pages
    this.images.forEach((m, i) => { o[im0 + i] = `<< /Type /XObject /Subtype /Image /Width ${m.largeurPx} /Height ${m.hauteurPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${m.jpeg.length} >>\nstream\n${m.jpeg}\nendstream`; });
    o[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    o[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    o[5] = `<< /Title (${texteP(titre)}) /Author (${texteP(auteur)}) /Creator (BOUA Admin) /Producer (BOUA Admin) /CreationDate (${dateP(cree)}) /ModDate (${dateP(modifie)}) >>`;
    this.pages.forEach((p, i) => {
      const s = p.c.join('\n');
      const xo = p.im.length ? ` /XObject << ${p.im.map((k) => `/Im${k} ${im0 + k - 1} 0 R`).join(' ')} >>` : '';
      o[6 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.w} ${p.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xo} >> /Contents ${7 + i * 2} 0 R >>`;
      o[7 + i * 2] = `<< /Length ${s.length} >>\nstream\n${s}\nendstream`;
    });
    let t = '%PDF-1.4\n'; const pos = [];
    for (let i = 1; i < o.length; i++) { pos[i] = t.length; t += `${i} 0 obj\n${o[i]}\nendobj\n`; }
    const x = t.length;
    t += `xref\n0 ${o.length}\n0000000000 65535 f \n${pos.slice(1).map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${o.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${x}\n%%EOF\n`;
    return t; // un caractère = un octet (ASCII, sauf les images JPEG)
  }
}

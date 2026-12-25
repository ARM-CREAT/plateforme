/* BOUA Admin — Calcul et mise en page des devis et factures.
   Utilisé dans l'espace privé, l'espace client et la page de signature. */
import { esc, lignesHtml, fmtDate, fmtMoney, nombre, arrondi } from './outils.js';

export const imageSure = (u) => (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(u || '') ? u : '');
export const logoHtml = (u) => (imageSure(u) ? `<img class="fac-logo" src="${imageSure(u)}" alt="">` : '');
export function totaux(f) {
  const ht = arrondi((f.lignes || []).reduce((s, l) => s + arrondi(nombre(l.qte) * nombre(l.pu)), 0));
  const tva = arrondi(ht * nombre(f.tva) / 100);
  const retenue = arrondi(ht * nombre(f.retenue) / 100);
  return { ht, tva, retenue, ttc: arrondi(ht + tva), net: arrondi(ht + tva - retenue) };
}

/* ---------- Texte imprimé : français, espagnol, arabe ou anglais ---------- */
const T = {
  fr: { loc: 'fr-FR', facture: 'Facture', devis: 'Devis', rect: 'Facture rectificative', n: 'N°', date: 'Date', ech: 'Échéance', val: 'Valable jusqu’au', client: 'Client', des: 'Désignation', qte: 'Qté', pu: 'Prix unitaire', tot: 'Total', ht: 'Total HT', tva: 'TVA', ret: 'Retenue IRPF', ttc: 'Total TTC', net: 'Net à payer', iban: 'Paiement par virement', annule: 'Rectifie et annule la facture', brouillon: 'BROUILLON', auto: 'Autoliquidation : TVA due par le preneur.', exo: 'Opération exonérée de TVA.' },
  es: { loc: 'es-ES', facture: 'Factura', devis: 'Presupuesto', rect: 'Factura rectificativa', n: 'N.º', date: 'Fecha', ech: 'Vencimiento', val: 'Válido hasta', client: 'Cliente', des: 'Descripción', qte: 'Cant.', pu: 'Precio unitario', tot: 'Importe', ht: 'Base imponible', tva: 'IVA', ret: 'Retención IRPF', ttc: 'Total con IVA', net: 'Total a pagar', iban: 'Pago por transferencia', annule: 'Rectifica y anula la factura', brouillon: 'BORRADOR', auto: 'Inversión del sujeto pasivo.', exo: 'Operación exenta de IVA.' },
  ar: { loc: 'ar-u-nu-latn', facture: 'فاتورة', devis: 'عرض سعر', rect: 'فاتورة تصحيحية', n: 'رقم', date: 'التاريخ', ech: 'تاريخ الاستحقاق', val: 'صالح حتى', client: 'العميل', des: 'البيان', qte: 'الكمية', pu: 'سعر الوحدة', tot: 'المبلغ', ht: 'المجموع دون الضريبة', tva: 'ضريبة القيمة المضافة', ret: 'اقتطاع IRPF', ttc: 'المجموع مع الضريبة', net: 'المبلغ المستحق', iban: 'الدفع بتحويل بنكي', annule: 'تصحح وتلغي الفاتورة', brouillon: 'مسودة', auto: 'احتساب عكسي: الضريبة مستحقة على العميل.', exo: 'عملية معفاة من ضريبة القيمة المضافة.' },
  en: { loc: 'en-GB', facture: 'Invoice', devis: 'Quote', rect: 'Corrective invoice', n: 'No.', date: 'Date', ech: 'Due date', val: 'Valid until', client: 'Customer', des: 'Description', qte: 'Qty', pu: 'Unit price', tot: 'Amount', ht: 'Net total', tva: 'VAT', ret: 'Withholding tax (IRPF)', ttc: 'Total incl. VAT', net: 'Amount due', iban: 'Payment by bank transfer', annule: 'Corrects and cancels invoice', brouillon: 'DRAFT', auto: 'Reverse charge: VAT payable by the customer.', exo: 'VAT-exempt transaction.' }
};
// f : facture ou devis ; entreprise : utilisée pour un brouillon et pour le logo
export function documentHtml(f, entreprise = {}) {
  const t = T[f.langue] || T.fr;
  const e = f.emetteur || entreprise;
  const c = f.client || {};
  const x = totaux(f);
  const m = (n) => `<bdi>${esc(fmtMoney(n, t.loc))}</bdi>`;
  const bloc = (p) => [p.nif && `NIF : ${p.nif}`, p.adresse, p.email, p.telephone].filter(Boolean).flatMap((x) => String(x).split('\n')).map((x) => `<bdi>${esc(x)}</bdi>`).join('<br>');
  return `<div class="fac" dir="${f.langue === 'ar' ? 'rtl' : 'ltr'}" lang="${esc(f.langue || 'fr')}">
    <div class="fac-tete">
      <div>${logoHtml(entreprise.logo)}<strong class="fac-nom">${esc(e.nom)}</strong><br>${bloc(e)}</div>
      <div class="droite"><h1>${f.rectifie ? t.rect : t[f.type]}</h1>
        ${f.numero ? `${t.n} <strong>${esc(f.numero)}</strong>` : `<strong>${t.brouillon}</strong>`}<br>
        ${t.date} : ${fmtDate(f.date, t.loc)}<br>${f.echeance ? `${f.type === 'devis' ? t.val : t.ech} : ${fmtDate(f.echeance, t.loc)}` : ''}</div>
    </div>
    <div class="fac-client"><small>${t.client}</small><br><strong><bdi>${esc(c.nom)}</bdi></strong><br>${bloc({ nif: c.nif, adresse: c.adresse })}</div>
    ${f.rectifie ? `<p>${t.annule} ${esc(f.rectifie)}.</p>` : ''}
    <table><thead><tr><th>${t.des}</th><th class="droite">${t.qte}</th><th class="droite">${t.pu}</th><th class="droite">${t.tot}</th></tr></thead>
      <tbody>${f.lignes.map((l) => `<tr><td>${lignesHtml(l.des)}</td><td class="droite">${esc(nombre(l.qte).toLocaleString(t.loc))}</td><td class="droite">${m(l.pu)}</td><td class="droite">${m(arrondi(nombre(l.qte) * nombre(l.pu)))}</td></tr>`).join('')}</tbody></table>
    <table class="fac-totaux"><tbody>
      <tr><td>${t.ht}</td><td class="droite">${m(x.ht)}</td></tr>
      <tr><td>${t.tva} ${esc(nombre(f.tva).toLocaleString(t.loc))} %</td><td class="droite">${m(x.tva)}</td></tr>
      ${f.retenue ? `<tr><td>${t.ttc}</td><td class="droite">${m(x.ttc)}</td></tr><tr><td>${t.ret} ${esc(nombre(f.retenue).toLocaleString(t.loc))} %</td><td class="droite">${m(-x.retenue)}</td></tr>` : ''}
      <tr class="net"><td>${f.retenue ? t.net : t.ttc}</td><td class="droite">${m(x.net)}</td></tr>
    </tbody></table>
    ${f.regime === 'auto' ? `<p>${t.auto}</p>` : f.regime === 'exo' ? `<p>${t.exo}</p>` : ''}
    ${f.notes ? `<p>${lignesHtml(f.notes)}</p>` : ''}
    ${f.type === 'facture' && !f.rectifie && e.iban ? `<p>${t.iban} — IBAN : <strong>${esc(e.iban)}</strong></p>` : ''}
    ${e.mentions ? `<p class="petit">${lignesHtml(e.mentions)}</p>` : ''}
  </div>`;
}


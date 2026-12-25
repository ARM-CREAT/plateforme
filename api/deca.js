/* BOUA Admin — Téléchargement direct d'un DeCA : /d/{entreprise}.{code}.pdf
   Un agent scanne le QR et reçoit le PDF, sans page intermédiaire ni mot de passe.
   Le code secret (32 caractères) est vérifié par les règles Firestore. */
const BASE = 'https://firestore.googleapis.com/v1/projects/plateforme-ee894/databases/(default)/documents';

module.exports = async (req, res) => {
  const fin = (code, texte) => { res.statusCode = code; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end(texte); };
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (req.method !== 'GET' && req.method !== 'HEAD') return fin(405, 'Método no permitido');
  const u = new URL(req.url, 'https://x');
  const cle = String((req.query && req.query.cle) || u.searchParams.get('cle') || u.pathname.split('/').pop() || '');
  const m = cle.match(/^([A-Za-z0-9]{10,60})\.([a-z2-7]{32})(?:\.pdf)?$/);
  if (!m) return fin(404, 'Documento no encontrado');
  for (let essai = 0; essai < 2; essai++) {
    try {
      const r = await fetch(`${BASE}/users/${m[1]}/decapub/${m[2]}`, { signal: AbortSignal.timeout(4000) });
      if (r.status === 404 || r.status === 403) return fin(404, 'Documento no encontrado');
      if (!r.ok) throw new Error('Firestore ' + r.status);
      const { fields } = await r.json();
      const pdf = Buffer.from(fields.pdf.stringValue, 'base64');
      const nom = String(fields.numero && fields.numero.stringValue || 'DeCA').replace(/[^A-Za-z0-9-]/g, '');
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Length', pdf.length);
      res.setHeader('Content-Disposition', `attachment; filename="${nom}.pdf"`);
      return res.end(req.method === 'HEAD' ? undefined : pdf);
    } catch (e) { console.error(e); }
  }
  return fin(503, 'Servicio no disponible. Inténtelo de nuevo en unos segundos.');
};

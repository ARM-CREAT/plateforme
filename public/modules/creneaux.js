/* BOUA Admin — Calcul des créneaux de réservation (partagé avec la page publique) */
import { versDate, isoDate } from './outils.js';

const min = (h) => { const [a, b] = String(h || '').split(':').map(Number); return (a || 0) * 60 + (b || 0); };
const heure = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const idCreneau = (date, h) => `${date}_${h.replace(':', '')}`;

// Heures possibles un jour donné, selon les réglages de la page publique
export function heuresDuJour(p, date) {
  const jour = versDate(date).getDay() || 7; // 1 = lundi … 7 = dimanche
  const duree = Math.max(10, Number(p.resaDuree) || 60);
  if (!p.resaActif || !String(p.resaJours || '12345').includes(jour)) return [];
  const l = [];
  for (let m = min(p.resaDebut || '09:00'); m + duree <= min(p.resaFin || '17:00'); m += duree) l.push(heure(m));
  return l;
}
export function joursOuverts(p, nb = 60) {
  const l = []; const d = new Date();
  for (let i = 0; i < nb; i++) { const iso = isoDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i)); if (heuresDuJour(p, iso).length) l.push(iso); }
  return l;
}
// Créneaux occupés par un rendez-vous de l'agenda
export function creneauxOccupes(p, rdv) {
  const duree = Math.max(10, Number(p.resaDuree) || 60);
  const jourEntier = rdv.journee === 'oui';
  if (!rdv.heure && !jourEntier) return [];
  const a = min(rdv.heure); const b = rdv.fin && min(rdv.fin) > a ? min(rdv.fin) : a + duree;
  return heuresDuJour(p, rdv.date).filter((h) => jourEntier || (min(h) < b && min(h) + duree > a)).map((h) => idCreneau(rdv.date, h));
}

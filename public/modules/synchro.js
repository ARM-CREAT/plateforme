/* BOUA Admin — Liaisons automatiques entre modules */
import { donnees, estCharge, peutModifier, estProprietaire, enregistrer, bloquerCreneau, libererCreneau, purgerCorbeille } from '../cloud.js';
import { today } from './outils.js';
import { creneauxOccupes } from './creneaux.js';

// Un devis signé ou refusé en ligne change de statut
function devisSignes() {
  if (!peutModifier('factures') || !estCharge('factures', 'signatures')) return;
  for (const s of donnees.signatures.filter((x) => x.type === 'devis' && x.statut !== 'attente')) {
    const f = donnees.factures.find((x) => x.signature === s.id && x.statut === 'envoyee');
    if (f) enregistrer('factures', { ...f, statut: s.statut === 'signe' ? 'acceptee' : 'refusee' });
  }
}
// L'agenda bloque les créneaux de réservation correspondants
function creneaux() {
  const p = donnees.page;
  if (!p || !peutModifier('agenda') || !estCharge('agenda', 'creneaux')) return;
  const j = today();
  const voulus = new Set(p.resaActif ? donnees.agenda.filter((r) => r.date >= j).flatMap((r) => creneauxOccupes(p, r)) : []);
  const existants = new Map(donnees.creneaux.map((c) => [c.id, c]));
  for (const c of donnees.creneaux) {
    if (c.id.slice(0, 10) < j || (c.origine === 'agenda' && !voulus.has(c.id))) { libererCreneau(c.id); continue; }
    // réservation confirmée dont le rendez-vous a ensuite été supprimé ou déplacé : le créneau redevient libre
    if (c.origine === 'visiteur' && estCharge('demandes')) {
      const d = donnees.demandes.find((x) => x.id === c.demande);
      if (d && d.rdv && !donnees.agenda.some((r) => r.id === d.rdv) && !voulus.has(c.id)) libererCreneau(c.id);
    }
  }
  for (const id of voulus) if (!existants.has(id)) bloquerCreneau(id);
}
let purge = false;
let attente = 0;
export function synchroniser() {
  clearTimeout(attente);
  attente = setTimeout(() => {
    devisSignes(); creneaux();
    if (!purge && estProprietaire() && estCharge('corbeille')) { purge = true; purgerCorbeille(); }
  }, 600);
}

// Événements (src/_data/evenements.json) : occurrences d'un rythme, masquage par les fermetures, validation.
// Partagé par le build, le calendrier du site, l'espace équipe et les tests.
//
// Format d'un événement :
//   { id, kind: "evenement", name, name_en, short, short_en, description, description_en, time, time_en,
//     start: "HH:MM" | null, icon, avis?, image: string | null, etablissements, rythme,
//     from: "YYYY-MM-DD" | null, until: "YYYY-MM-DD" | null, skip: ["YYYY-MM-DD", …] }
//   rythme : { type: "date", date } | { type: "dates", dates: [...] } | { type: "hebdo", day }
//          | { type: "bihebdo", day, anchor }   (anchor = date de départ, première occurrence = premier `day` >= anchor)
//          | { type: "mensuel", day, nth: 1|2|3|4|-1 }   (-1 = dernier `day` du mois)
//          | { type: "texte", recurring, recurring_en }   (événement sans date, affiché seulement dans la liste)
//   day : "mon" … "sun" (comme weekdayKey de lib/dates.js).
//   kind : seul "evenement" existe ; un type "menu-special" pourra s'ajouter (même rythme, même masquage).
// Toute l'arithmétique passe par lib/dates.js (UTC pur) : pas de piège au changement d'heure.

import { addDays, weekdayKey, daysBetween, inWindow, isValidDay } from "./dates.js";
import { dayInfo } from "./ouvertures.js";

export const KINDS = ["evenement"];
export const RYTHMES = ["date", "dates", "hebdo", "bihebdo", "mensuel", "texte"];
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const NTHS = [1, 2, 3, 4, -1];
const LUNCH_END = "16:00";
const SEARCH_DAYS = 400;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

// Nombre de jours du mois : écart entre le 1er de ce mois et le 1er du suivant
const daysInMonth = (iso) => {
  const first = iso.slice(0, 8) + "01";
  return daysBetween(first, addDays(first, 32).slice(0, 8) + "01");
};

// Le rythme seul, sans from/until/skip
function matchesRythme(r, iso) {
  switch (r?.type) {
    case "date":
      return r.date === iso;
    case "dates":
      return Array.isArray(r.dates) && r.dates.includes(iso);
    case "hebdo":
      return weekdayKey(iso) === r.day;
    case "bihebdo": {
      if (weekdayKey(iso) !== r.day || !r.anchor || iso < r.anchor) return false;
      let first = r.anchor;
      while (weekdayKey(first) !== r.day) first = addDays(first, 1);
      return daysBetween(first, iso) % 14 === 0;
    }
    case "mensuel": {
      if (weekdayKey(iso) !== r.day) return false;
      const d = Number(iso.slice(8, 10));
      if (r.nth === -1) return d + 7 > daysInMonth(iso);
      return Math.ceil(d / 7) === r.nth;
    }
    default:
      return false;
  }
}

export function occursOn(ev, iso) {
  if (!inWindow(iso, ev.from || null, ev.until || null)) return false;
  if ((ev.skip || []).includes(iso)) return false;
  return matchesRythme(ev.rythme, iso);
}

export function occurrences(ev, fromIso, toIso) {
  const out = [];
  if (ev.rythme?.type === "texte") return out;
  for (let d = fromIso; d <= toIso; d = addDays(d, 1)) if (occursOn(ev, d)) out.push(d);
  return out;
}

export const serviceOf = (ev) => (ev.start && ev.start < LUNCH_END ? "midi" : "soir");

export const restaurantsOf = (ev, allSlugs) =>
  (ev.etablissements || []).includes("tous") ? [...allSlugs] : (ev.etablissements || []).filter((s) => allSlugs.includes(s));

// Restaurants où l'occurrence a vraiment lieu : un service fermé ou privatisé l'emporte toujours sur l'événement
export function restaurantsOn(ev, iso, ouvertures, allSlugs) {
  if (!occursOn(ev, iso)) return [];
  const service = serviceOf(ev);
  return restaurantsOf(ev, allSlugs).filter((slug) => dayInfo(ouvertures, slug, iso)[service] === "ouvert");
}

export function nextOccurrence(ev, iso) {
  if (ev.rythme?.type === "texte") return null;
  for (let i = 0; i <= SEARCH_DAYS; i++) {
    const d = addDays(iso, i);
    if (ev.until && d > ev.until) return null;
    if (occursOn(ev, d)) return d;
  }
  return null;
}

// Archivé = plus aucune occurrence à venir ; un événement « texte » (sans date) ne l'est que par sa date de fin
export const isArchived = (ev, iso) =>
  ev.rythme?.type === "texte" ? Boolean(ev.until && ev.until < iso) : nextOccurrence(ev, iso) === null;

const filled = (v) => String(v ?? "").trim() !== "";

export function validateEvent(ev, allowedSlugs, { requireImage = false } = {}) {
  if (!ev || typeof ev !== "object") return ["Entrée invalide."];
  const errors = [];
  if (!filled(ev.id)) errors.push("Identifiant manquant.");
  if (!KINDS.includes(ev.kind)) errors.push("Type d'événement inconnu.");
  if (!filled(ev.name)) errors.push("Le nom est obligatoire.");
  if (!filled(ev.short)) errors.push("Le texte court (case du calendrier) est obligatoire.");
  const etabs = Array.isArray(ev.etablissements) ? ev.etablissements : [];
  if (ev.etablissements != null && !Array.isArray(ev.etablissements)) errors.push("La liste des restaurants est invalide.");
  else if (!etabs.length) errors.push("Choisis au moins un restaurant.");
  else if (etabs.some((e) => e !== "tous" && !allowedSlugs.includes(e))) errors.push("Restaurant inconnu.");
  if (ev.start !== null && ev.start !== undefined && !HHMM.test(ev.start)) errors.push("L'heure de début est invalide (HH:MM).");
  if (requireImage && !filled(ev.image)) errors.push("Ajoute une affiche ou une photo : elle est obligatoire pour publier.");
  const r = ev.rythme || {};
  const needDay = () => { if (!DAYS.includes(r.day)) errors.push("Choisis le jour de la semaine."); };
  switch (r.type) {
    case "date":
      if (!r.date) errors.push("Choisis la date de l'événement.");
      else if (!isValidDay(r.date)) errors.push(`La date ${r.date} n'existe pas.`);
      break;
    case "dates":
      if (!Array.isArray(r.dates) || !r.dates.length) errors.push("Ajoute au moins une date.");
      else if (r.dates.some((d) => !isValidDay(String(d)))) errors.push("Une des dates n'existe pas.");
      break;
    case "hebdo":
      needDay();
      break;
    case "bihebdo":
      needDay();
      if (!r.anchor) errors.push("Choisis la date de départ (toutes les 2 semaines).");
      else if (!isValidDay(r.anchor)) errors.push(`La date de départ ${r.anchor} n'existe pas.`);
      break;
    case "mensuel":
      needDay();
      if (!NTHS.includes(r.nth)) errors.push("Choisis 1er, 2e, 3e, 4e ou dernier.");
      break;
    case "texte":
      if (!filled(r.recurring)) errors.push("Le texte de récurrence est obligatoire.");
      break;
    default:
      errors.push("Choisis le rythme de l'événement.");
  }
  if (ev.from && !isValidDay(ev.from)) errors.push("La date de début n'existe pas.");
  if (ev.until && !isValidDay(ev.until)) errors.push("La date de fin n'existe pas.");
  else if (ev.from && ev.until && ev.until < ev.from) errors.push("La date de fin doit être après la date de début.");
  const skip = ev.skip ?? [];
  if (!Array.isArray(skip) || skip.some((d) => !isValidDay(d))) errors.push("Une date sautée n'existe pas.");
  return errors;
}

// Événements valides seulement (le build ne doit jamais échouer) : les autres sont ignorés avec un avertissement
export function sanitizeEvenements(data, allowedSlugs, warn = console.warn) {
  const list = Array.isArray(data?.evenements) ? data.evenements : [];
  return list.filter((ev) => {
    const errors = validateEvent(ev, allowedSlugs);
    if (errors.length) warn(`[evenements.json] « ${ev?.id || ev?.name || "?"} » ignoré : ${errors.join(" ")}`);
    return !errors.length;
  });
}

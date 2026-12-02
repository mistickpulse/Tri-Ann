// Horaires d'ouverture (src/_data/ouvertures.json) : horaires habituels datés et exceptions
// (fermé, horaires modifiés, privatisé). Partagé par le build, le site, l'espace équipe et les tests.
//
// Format :
//   habituels : [{ id, etablissements, from: null | "YYYY-MM-DD", hours: { mon: [["12:00","14:00"], …], … } }]
//     Pour un jour donné, on prend l'entrée du restaurant au plus grand `from` <= jour (null = la plus ancienne).
//   exceptions : [{ id, etablissements, from, until, type: "ferme"|"horaires"|"privatise",
//                   service: "journee"|"midi"|"soir" (ferme, privatise),
//                   hours: { midi?: [début, fin] | null, soir?: [début, fin] | null } (horaires),
//                   message, message_en }]
//     Pour `horaires` : clé absente = service habituel du jour, null = service fermé, créneau = horaires du jour
//     (y compris ouverture exceptionnelle un jour habituellement fermé, mais seulement pour une exception d'un seul jour :
//     sur une période, les services habituellement fermés le restent).
//     Les exceptions s'appliquent dans l'ordre du tableau : la dernière l'emporte.
// Service du midi = créneau qui commence avant 16:00, soir = à partir de 16:00.
// Fin de créneau "00:00" = minuit (fermeture à minuit) ; un créneau ne déborde jamais sur le lendemain.

import { addDays, weekdayKey, inWindow } from "./dates.js";

export const DAY_ORDER = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const BANNER_DAYS_BEFORE = 15;
// Restaurants connus (slugs de src/_data/restaurants.json, vérifié par tests/data-ouvertures.test.js) ; « tous » = les 3
export const RESTAURANTS = ["moussy-le-neuf", "lagny-le-sec", "saint-maximin"];
const TYPES = ["ferme", "horaires", "privatise"];
const SERVICES = ["journee", "midi", "soir"];
const LUNCH_END = "16:00";

const concerns = (entry, slug) => {
  const r = entry.etablissements;
  return Array.isArray(r) && (r.includes(slug) || r.includes("tous"));
};
const isLunch = (slot) => slot[0] < LUNCH_END;
const byStart = (a, b) => a[0].localeCompare(b[0]);

// Entrée d'horaires habituels en vigueur ce jour-là pour ce restaurant
function habituelAt(data, slug, iso) {
  let best = null;
  for (const h of data?.habituels || []) {
    if (!concerns(h, slug) || (h.from && h.from > iso)) continue;
    if (!best || (h.from || "") >= (best.from || "")) best = h;
  }
  return best;
}

export function baseHours(data, slug, iso) {
  return habituelAt(data, slug, iso)?.hours?.[weekdayKey(iso)] || [];
}

// Les 7 jours d'horaires habituels en vigueur à cette date (tableau des horaires, schema.org, résumé)
export function weekHours(data, slug, iso) {
  const hours = habituelAt(data, slug, iso)?.hours || {};
  return Object.fromEntries(DAY_ORDER.map((d) => [d, hours[d] || []]));
}

const exceptionsOn = (data, slug, iso) =>
  (data?.exceptions || []).filter((e) => concerns(e, slug) && inWindow(iso, e.from, e.until));

export function dayInfo(data, slug, iso) {
  const base = baseHours(data, slug, iso);
  const s = {
    midi: { slots: base.filter(isLunch), state: null },
    soir: { slots: base.filter((x) => !isLunch(x)), state: null },
  };
  for (const k of ["midi", "soir"]) s[k].state = s[k].slots.length ? "ouvert" : "ferme";
  const usual = { midi: s.midi.slots.length > 0, soir: s.soir.slots.length > 0 };
  const exceptions = exceptionsOn(data, slug, iso);
  for (const e of exceptions) {
    if (e.type === "horaires") {
      for (const k of ["midi", "soir"]) {
        const v = e.hours?.[k];
        if (v === undefined) continue;
        // Ouverture exceptionnelle d'un service habituellement fermé : seulement sur une exception d'un jour
        // (« 18h–21h du 21 au 27 » ne doit pas ouvrir les dimanches et lundis de la période)
        if (v && !usual[k] && e.from !== e.until) continue;
        s[k].slots = v ? [v] : [];
        s[k].state = v ? "ouvert" : "ferme";
      }
    } else {
      const state = e.type === "privatise" ? "privatise" : "ferme";
      const keys = e.service === "midi" ? ["midi"] : e.service === "soir" ? ["soir"] : ["midi", "soir"];
      for (const k of keys) s[k] = { slots: [], state };
    }
  }
  return {
    slots: [...s.midi.slots, ...s.soir.slots].sort(byStart),
    midi: s.midi.state,
    soir: s.soir.state,
    exceptions,
  };
}

const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
// Fin de créneau en minutes : "00:00" = minuit (1440)
const endMin = (t) => (t === "00:00" ? 1440 : toMin(t));

// « Ouvert maintenant » : now = parisNow() de lib/dates.js
export function openingStatus(data, slug, now) {
  const today = dayInfo(data, slug, now.day).slots;
  const current = today.find(([a, b]) => now.minutes >= toMin(a) && now.minutes < endMin(b));
  if (current) return { open: true, closesAt: current[1] };
  const later = today.find(([a]) => toMin(a) > now.minutes);
  if (later) return { open: false, opensAt: { day: now.day, time: later[0] } };
  for (let i = 1; i <= 14; i++) {
    const day = addDays(now.day, i);
    const slots = dayInfo(data, slug, day).slots;
    if (slots.length) return { open: false, opensAt: { day, time: slots[0][0] } };
  }
  return { open: false };
}

// --- Textes ---------------------------------------------------------------------------------------

const fmtPart = (iso, lang, opt) =>
  new Date(iso + "T00:00:00Z").toLocaleDateString(lang === "en" ? "en-GB" : "fr-FR", { timeZone: "UTC", ...opt });
const dayNum = (iso, lang) => {
  const n = Number(iso.slice(8, 10));
  return lang === "fr" && n === 1 ? "1er" : String(n);
};
const monthName = (iso, lang) => fmtPart(iso, lang, { month: "long" });
const weekdayAndDay = (iso, lang) => `${fmtPart(iso, lang, { weekday: "long" })} ${dayNum(iso, lang)}`;
// « jeudi 24 décembre » / « Thursday 24 December »
export const dayText = (iso, lang) => `${weekdayAndDay(iso, lang)} ${monthName(iso, lang)}`;

// « le jeudi 24 décembre », « du lundi 21 au dimanche 27 décembre » (FR) ; « on … », « from … to … » (EN)
export function dateRangeText(from, until, lang) {
  const en = lang === "en";
  if (!until || from === until) return `${en ? "on" : "le"} ${dayText(from, lang)}`;
  const sameMonth = from.slice(0, 7) === until.slice(0, 7);
  const start = sameMonth ? weekdayAndDay(from, lang) : dayText(from, lang);
  return en ? `from ${start} to ${dayText(until, lang)}` : `du ${start} au ${dayText(until, lang)}`;
}

const slugsOf = (exc, data) => {
  const r = exc.etablissements || [];
  if (!r.includes("tous")) return r;
  // « tous » : les restaurants connus et ceux des horaires habituels (même si ces horaires sont eux-mêmes « tous »)
  return [...new Set([...RESTAURANTS, ...(data?.habituels || []).flatMap((h) => h.etablissements || [])].filter((s) => s !== "tous"))];
};

// Premier jour après `iso` où l'un des restaurants de l'exception a au moins un créneau
function reopening(exc, data, iso) {
  let best = null;
  for (const slug of slugsOf(exc, data)) {
    for (let i = 1; i <= 60; i++) {
      const day = addDays(iso, i);
      if (best && day >= best) break;
      if (dayInfo(data, slug, day).slots.length) { best = day; break; }
    }
  }
  return best;
}

// Texte généré d'une fermeture : « Fermé du … au …, réouverture le … »
export function closureText(exc, data, lang) {
  const en = lang === "en";
  const head = en
    ? { journee: "Closed", midi: "Closed at lunchtime", soir: "Closed in the evening" }
    : { journee: "Fermé", midi: "Fermé le midi", soir: "Fermé le soir" };
  const service = SERVICES.includes(exc.service) ? exc.service : "journee";
  let text = `${head[service]} ${dateRangeText(exc.from, exc.until, lang)}`;
  if (service === "journee" && exc.until && exc.until !== exc.from) {
    const back = reopening(exc, data, exc.until);
    if (back) text += en ? `, reopening on ${dayText(back, lang)}` : `, réouverture le ${dayText(back, lang)}`;
  }
  return text;
}

// --- Bandeaux et listes ---------------------------------------------------------------------------

export function bannerOf(exc, data) {
  return {
    id: exc.id,
    etablissements: exc.etablissements,
    from: exc.from,
    until: exc.until,
    message: String(exc.message || "").trim() || closureText(exc, data, "fr"),
    message_en: String(exc.message_en || "").trim() || closureText(exc, data, "en"),
    showFrom: addDays(exc.from, -BANNER_DAYS_BEFORE),
  };
}

// Bandeaux de fermeture à afficher ce jour-là (15 jours avant le début, jusqu'à la fin incluse)
export function bannersOn(data, iso) {
  return (data?.exceptions || [])
    .filter((e) => e.type === "ferme" && inWindow(iso, addDays(e.from, -BANNER_DAYS_BEFORE), e.until))
    .map((e) => bannerOf(e, data));
}

// Exceptions en cours ou à venir pour ce restaurant, de la plus proche à la plus lointaine
export function upcomingExceptions(data, slug, iso) {
  return (data?.exceptions || [])
    .filter((e) => concerns(e, slug) && e.until >= iso)
    .sort((a, b) => a.from.localeCompare(b.from));
}

// --- Validation -----------------------------------------------------------------------------------

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const isIso = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && addDays(v, 0) === v;

function slotError(slot) {
  if (!Array.isArray(slot) || slot.length !== 2) return "créneau mal formé (début et fin attendus)";
  const bad = slot.find((t) => typeof t !== "string" || !TIME.test(t));
  if (bad !== undefined) return `heure invalide « ${bad} » (format HH:MM attendu)`;
  if ((slot[1] === "00:00" ? "24:00" : slot[1]) <= slot[0]) return `l'heure de fin (${slot[1]}) doit être après le début (${slot[0]})`;
  return null;
}

function restaurantsErrors(entry, known) {
  if (!Array.isArray(entry.etablissements) || !entry.etablissements.length) return ["choisir au moins un restaurant"];
  return entry.etablissements.filter((s) => s !== "tous" && !known.includes(s)).map((s) => `restaurant inconnu « ${s} »`);
}

function habituelErrors(h, known = RESTAURANTS) {
  const label = `Horaires habituels « ${h?.id || "sans nom"} »`;
  if (!h || typeof h !== "object") return [`${label} : entrée illisible`];
  const errs = restaurantsErrors(h, known);
  if (h.from != null && !isIso(h.from)) errs.push(`date de début invalide « ${h.from} »`);
  if (!h.hours || typeof h.hours !== "object") errs.push("horaires manquants");
  else
    for (const [day, slots] of Object.entries(h.hours)) {
      if (!DAY_ORDER.includes(day)) errs.push(`jour inconnu « ${day} »`);
      else if (!Array.isArray(slots)) errs.push(`${day} : liste de créneaux attendue`);
      else for (const s of slots) errs.push(slotError(s) && `${day} : ${slotError(s)}`);
    }
  return errs.filter(Boolean).map((e) => `${label} : ${e}`);
}

// Un créneau du midi commence avant 16:00, un créneau du soir à partir de 16:00
const serviceError = (k, slot) =>
  (k === "midi") === isLunch(slot) ? null
    : k === "midi" ? `le créneau du midi (${slot[0]}–${slot[1]}) doit commencer avant ${LUNCH_END} : le mettre dans le soir`
    : `le créneau du soir (${slot[0]}–${slot[1]}) doit commencer à ${LUNCH_END} ou après : le mettre dans le midi`;

function exceptionErrors(e, known = RESTAURANTS) {
  const label = `Exception « ${e?.id || "sans nom"} »`;
  if (!e || typeof e !== "object") return [`${label} : entrée illisible`];
  const errs = restaurantsErrors(e, known);
  if (!isIso(e.from)) errs.push(`date de début invalide « ${e.from} »`);
  else if (!isIso(e.until)) errs.push(`date de fin invalide « ${e.until} »`);
  else if (e.until < e.from) errs.push(`la date de fin (${e.until}) est avant la date de début (${e.from})`);
  if (!TYPES.includes(e.type)) errs.push(`type inconnu « ${e.type} »`);
  else if (e.type === "horaires") {
    if (!e.hours || typeof e.hours !== "object") errs.push("horaires manquants");
    else
      for (const k of ["midi", "soir"]) {
        if (e.hours[k] == null) continue;
        const err = slotError(e.hours[k]) || serviceError(k, e.hours[k]);
        if (err) errs.push(`${k} : ${err}`);
      }
  } else if (!SERVICES.includes(e.service)) errs.push(`service inconnu « ${e.service} » (journee, midi ou soir)`);
  return errs.filter(Boolean).map((x) => `${label} : ${x}`);
}

// Erreurs lisibles (vide = données correctes). restaurants : slugs connus (par défaut RESTAURANTS).
export function validateOuvertures(data, { restaurants = RESTAURANTS } = {}) {
  if (!data || typeof data !== "object" || !Array.isArray(data.habituels) || !Array.isArray(data.exceptions))
    return ["Fichier des ouvertures illisible : « habituels » et « exceptions » doivent être des listes"];
  return [
    ...data.habituels.flatMap((h) => habituelErrors(h, restaurants)),
    ...data.exceptions.flatMap((e) => exceptionErrors(e, restaurants)),
  ];
}

// Copie sans les entrées invalides (le build ne doit jamais échouer à cause d'une saisie)
export function sanitizeOuvertures(data, warn = console.warn) {
  const keep = (list, check) =>
    (Array.isArray(list) ? list : []).filter((x) => {
      const errs = check(x);
      errs.forEach((m) => warn(`ouvertures.json : ${m} (entrée ignorée)`));
      return !errs.length;
    });
  return { habituels: keep(data?.habituels, (h) => habituelErrors(h)), exceptions: keep(data?.exceptions, (e) => exceptionErrors(e)) };
}

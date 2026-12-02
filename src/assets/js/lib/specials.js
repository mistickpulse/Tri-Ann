// Spéciales du moment : visibilité par dates, remplacement, validation.
// Partagé par le build Eleventy, le site public, l'espace équipe et les tests.
import { addDays, inWindow } from "./dates.js";

export const DEFAULT_PRICES = { salee: 15.9, sucree: 11.9, cocktail: 9.9 };
export const ALL_SLUGS = ["moussy-le-neuf", "lagny-le-sec", "saint-maximin"];

export const priceOf = (s) => (typeof s.price === "number" && s.price > 0 ? s.price : DEFAULT_PRICES[s.type] ?? null);

export const isVisible = (s, iso) => inWindow(iso, s.from || null, s.until || null);

export function status(s, iso) {
  if (s.until && s.until < iso) return "archive";
  if (s.from && s.from > iso) return "a-venir";
  return "en-cours";
}

// « tous » déplié en liste des restaurants
export const restaurantsOf = (s) =>
  (s.etablissements || []).includes("tous") ? [...ALL_SLUGS] : [...(s.etablissements || [])];

const servedAt = (s, slug) => restaurantsOf(s).includes(slug);

export const currentFor = (list, slug, iso) => list.filter((s) => servedAt(s, slug) && status(s, iso) === "en-cours");

export const upcomingFor = (list, slug, iso) => list.filter((s) => servedAt(s, slug) && status(s, iso) === "a-venir");

// Spéciales que le brouillon peut remplacer : même type, un restaurant en commun,
// en cours ou à venir, et qui commencent avant lui.
export function replacementCandidates(list, draft, iso) {
  const mine = restaurantsOf(draft);
  return list.filter(
    (s) =>
      s.id !== draft.id &&
      s.type === draft.type &&
      restaurantsOf(s).some((r) => mine.includes(r)) &&
      status(s, iso) !== "archive" &&
      (s.from || "") < (draft.from || "")
  );
}

const earliest = (a, b) => (a && b ? (a < b ? a : b) : a || b);

// Nouvelle liste après publication du brouillon. Une fiche remplacée dans tous ses restaurants
// s'arrête la veille ; remplacée seulement dans certains, elle est « coupée » : la fiche garde
// les autres restaurants et une copie limitée aux restaurants communs reçoit la date de fin.
export function applyPublish(list, draft, replacedIds = []) {
  const mine = restaurantsOf(draft);
  const end = replacedIds.length && draft.from ? addDays(draft.from, -1) : null;
  const out = [];
  for (const s of list) {
    if (s.id === draft.id) {
      out.push({ ...draft });
      continue;
    }
    if (!end || !replacedIds.includes(s.id)) {
      out.push(s);
      continue;
    }
    const theirs = restaurantsOf(s);
    const common = theirs.filter((r) => mine.includes(r));
    const others = theirs.filter((r) => !mine.includes(r));
    if (!common.length) {
      out.push(s);
    } else if (!others.length) {
      out.push({ ...s, until: earliest(s.until, end) });
    } else {
      out.push({ ...s, etablissements: others });
      out.push({ ...s, id: `${s.id}--${draft.from}`, etablissements: common, until: earliest(s.until, end) });
    }
  }
  if (!list.some((s) => s.id === draft.id)) out.push({ ...draft });
  return out;
}

const TYPES = Object.keys(DEFAULT_PRICES);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function validateSpecial(s, allowedSlugs = ALL_SLUGS) {
  const errors = [];
  if (!String(s.name || "").trim()) errors.push("Le nom est obligatoire.");
  if (!String(s.description || "").trim()) errors.push("La description est obligatoire.");
  if (!TYPES.includes(s.type)) errors.push("Le type doit être salée, sucrée ou cocktail.");
  const etabs = s.etablissements || [];
  if (!etabs.length) errors.push("Choisis au moins un restaurant.");
  else if (etabs.some((e) => e !== "tous" && !allowedSlugs.includes(e))) errors.push("Restaurant inconnu.");
  if (s.price !== null && s.price !== undefined && s.price !== "" && !(typeof s.price === "number" && s.price > 0))
    errors.push("Le prix doit être un nombre positif.");
  if (!s.from || !ISO.test(s.from)) errors.push("La date « à partir du » est obligatoire.");
  if (s.until && !ISO.test(s.until)) errors.push("La date de fin est invalide.");
  else if (s.until && s.from && s.until < s.from) errors.push("La date de fin doit être après la date de début.");
  return errors;
}

export const slugify = (name) =>
  String(name)
    .replace(/œ/gi, "oe")
    .replace(/æ/gi, "ae")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

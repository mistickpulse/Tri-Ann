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

// Id libre : « <id>--<date> », puis « -2 », « -3 »… si la même fiche est coupée deux fois le même jour
function freeId(base, ...lists) {
  const taken = new Set(lists.flat().map((s) => s.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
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
      out.push({ ...s, id: freeId(`${s.id}--${draft.from}`, list, out), etablissements: common, until: earliest(s.until, end) });
    }
  }
  if (!list.some((s) => s.id === draft.id)) out.push({ ...draft });
  return out;
}

// Pour un affichage tous restaurants confondus (carte, catalogue) : les morceaux d'une fiche coupée
// (« <id>--<date> ») redeviennent un seul plat, servi dans les restaurants où un morceau est visible ce jour-là.
const baseId = (id) => String(id).replace(/--\d{4}-\d{2}-\d{2}(-\d+)?$/, "");

export function mergeCuts(list, iso) {
  const groups = new Map();
  for (const s of list) {
    const key = baseId(s.id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  return [...groups.entries()].map(([id, parts]) => {
    if (parts.length === 1) return parts[0];
    const shown = parts.filter((s) => isVisible(s, iso));
    const restos = [...new Set((shown.length ? shown : parts).flatMap(restaurantsOf))];
    const froms = parts.map((s) => s.from || null);
    const untils = parts.map((s) => s.until || null);
    return {
      ...(parts.find((s) => s.id === id) || parts[0]),
      id,
      etablissements: restos,
      from: froms.includes(null) ? null : froms.sort()[0],
      until: untils.includes(null) ? null : untils.sort().at(-1),
    };
  });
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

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

// Id du plat d'origine d'un morceau de fiche coupée (« <id>--<date>[-n] », même coupé plusieurs fois)
export const baseId = (id) => String(id).replace(/(--\d{4}-\d{2}-\d{2}(-\d+)?)+$/, "");

// Id libre : « <id>--<date> », puis « -2 », « -3 »… si la même fiche est coupée deux fois le même jour
function freeId(base, ...lists) {
  const taken = new Set(lists.flat().map((s) => s.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

const earliest = (a, b) => (a && b ? (a < b ? a : b) : a || b);
// Fin d'une fiche remplacée quand sa remplaçante commence le lendemain de « end »
const handover = (s, end) => {
  const to = earliest(s.untilBefore, end);
  return s.from && to < s.from ? s.from : to;
};

// Nouvelle liste après publication du brouillon. Une fiche remplacée dans tous ses restaurants
// s'arrête la veille ; remplacée seulement dans certains, elle est « coupée » : la fiche garde
// les autres restaurants et une copie limitée aux restaurants communs reçoit la date de fin.
// Les fiches arrêtées gardent « replacedBy » (id de la remplaçante) : si l'on décale ensuite le début
// de la remplaçante, leur fin suit (pas de jours sans spéciale, ni de jours avec les deux).
export function applyPublish(list, draft, replacedIds = []) {
  const mine = restaurantsOf(draft);
  const end = replacedIds.length && draft.from ? addDays(draft.from, -1) : null;
  const before = list.find((s) => s.id === draft.id);
  const shift = before?.from && draft.from && before.from !== draft.from
    ? { from: addDays(before.from, -1), to: addDays(draft.from, -1) }
    : null;
  const out = [];
  for (let s of list) {
    if (s.id === draft.id) {
      out.push({ ...draft });
      continue;
    }
    // Fin posée par la remplaçante (et pas retouchée depuis) : elle suit le nouveau début, sans passer avant le sien
    // (sans dépasser la fin qu'elle avait avant d'être remplacée, ni passer avant son début)
    if (shift && s.replacedBy === draft.id && s.until === handover(s, shift.from)) s = { ...s, until: handover(s, shift.to) };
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
      out.push({ ...s, until: earliest(s.until, end), replacedBy: draft.id, untilBefore: s.untilBefore !== undefined && s.replacedBy ? s.untilBefore : s.until ?? null });
    } else {
      out.push({ ...s, etablissements: others });
      out.push({ ...s, id: freeId(`${baseId(s.id)}--${draft.from}`, list, out), etablissements: common, until: earliest(s.until, end), replacedBy: draft.id, untilBefore: s.untilBefore !== undefined && s.replacedBy ? s.untilBefore : s.until ?? null });
    }
  }
  if (!list.some((s) => s.id === draft.id)) out.push({ ...draft });
  return out;
}

// « Retirer de la carte » : fin = hier (une fiche pas encore commencée garde des dates valides : début = fin = hier).
// Les fiches qu'elle remplaçait (fin posée par elle, pas retouchée) retrouvent la fin qu'elles avaient avant.
export function withdraw(list, id, iso) {
  const target = list.find((s) => s.id === id);
  if (!target) return list;
  const yesterday = addDays(iso, -1);
  const handedOver = target.from ? addDays(target.from, -1) : null;
  return list.map((s) => {
    if (s.id === id) return { ...s, until: yesterday, from: s.from && s.from > yesterday ? yesterday : s.from };
    if (s.replacedBy !== id || !handedOver || s.until !== handover(s, handedOver)) return s;
    const { replacedBy, untilBefore, ...rest } = s;
    return { ...rest, until: untilBefore ?? null };
  });
}

// Le contenu d'un plat (nom, texte, prix, photo, allergènes) est le même dans tous les morceaux d'une fiche coupée :
// après modification de l'un d'eux, on le recopie dans les autres (dates et restaurants restent propres à chaque morceau).
const CONTENT = ["type", "name", "description", "description_en", "price", "image", "allergens", "allergensInferred", "tags"];
export function syncPieces(list, id) {
  const src = list.find((s) => s.id === id);
  if (!src) return list;
  const key = baseId(id);
  return list.map((s) => {
    if (s.id === id || baseId(s.id) !== key) return s;
    const out = { ...s };
    for (const k of CONTENT) {
      if (k in src) out[k] = src[k];
      else delete out[k];
    }
    return out;
  });
}

// Pour un affichage tous restaurants confondus (carte, catalogue) : les morceaux d'une fiche coupée
// (« <id>--<date> ») redeviennent un seul plat, servi dans les restaurants où un morceau est visible ce jour-là.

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

// Archives de l'espace équipe : une entrée par plat (les morceaux d'une fiche coupée sont regroupés),
// dès qu'un morceau est terminé ; la plus récemment arrêtée d'abord.
// { id, special (fiche d'origine si elle existe), restaurants (où elle est terminée), stillServed, until }
const inOrder = (slugs) => ALL_SLUGS.filter((r) => slugs.includes(r));

export function archiveGroups(list, iso) {
  const groups = new Map();
  for (const s of list) {
    const key = baseId(s.id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  const out = [];
  for (const [id, parts] of groups) {
    const done = parts.filter((s) => status(s, iso) === "archive");
    if (!done.length) continue;
    const live = parts.filter((s) => status(s, iso) !== "archive");
    out.push({
      id,
      special: parts.find((s) => s.id === id) || done[0],
      restaurants: inOrder(done.flatMap(restaurantsOf)),
      stillServed: inOrder(live.flatMap(restaurantsOf)),
      until: done.map((s) => s.until).sort().at(-1),
    });
  }
  return out.sort((a, b) => b.until.localeCompare(a.until));
}

// Id d'une nouvelle fiche (création, « Remettre à la carte ») : le nom, puis nom-date s'il est pris, puis -2, -3…
export function newSpecialId(list, name, date) {
  const taken = new Set(list.flatMap((s) => [s.id, baseId(s.id)])); // pas de mélange avec les morceaux d'une fiche coupée
  const slug = slugify(name) || "speciale";
  if (!taken.has(slug) && slug !== "speciale") return slug;
  let id = `${slug}-${date}`;
  for (let n = 2; taken.has(id); n++) id = `${slug}-${date}-${n}`;
  return id;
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

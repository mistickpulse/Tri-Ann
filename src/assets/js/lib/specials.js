// Spéciales du moment : visibilité par dates, remplacement, validation.
// Partagé par le build Eleventy, le site public, l'espace équipe et les tests.
import { addDays, inWindow, isValidDay } from "./dates.js";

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

// « Retirer de la carte » :
// - déjà commencée : fin = hier (elle passe dans les archives) ;
// - pas encore parue : elle n'a jamais été sur le site, donc pas d'archive en plus. Une ancienne spéciale remise
//   à la carte (« archived ») retrouve ses dates d'avant ; une fiche toute neuve est supprimée.
// Les fiches qu'elle remplaçait (fin posée par elle, pas retouchée) retrouvent la fin qu'elles avaient avant.
export function withdraw(list, id, iso) {
  const target = list.find((s) => s.id === id);
  if (!target) return list;
  const yesterday = addDays(iso, -1);
  const handedOver = target.from ? addDays(target.from, -1) : null;
  const notYet = status(target, iso) === "a-venir";
  return list.flatMap((s) => {
    if (s.id === id) {
      if (!notYet) {
        const { archived, ...rest } = s;
        return [{ ...rest, until: yesterday }];
      }
      if (!s.archived) return [];
      const { archived, replacedBy, untilBefore, ...rest } = s;
      return [{ ...rest, ...archived }];
    }
    if (s.replacedBy !== id || !handedOver || s.until !== handover(s, handedOver)) return [s];
    const { replacedBy, untilBefore, ...rest } = s;
    return [{ ...rest, until: untilBefore ?? null }];
  });
}

// Une spéciale n'existe qu'une fois (cocktails compris) : un nom déjà pris désigne la même spéciale.
const nameKey = (s) => slugify(s.name || "");
// Fiche « principale » d'un groupe de même nom : la plus ancienne qui n'est pas un morceau de fiche coupée
const mainOf = (parts) =>
  [...parts].sort((a, b) => (a.from || "").localeCompare(b.from || ""))
    .find((s) => s.id === baseId(s.id)) || parts[0];

// Nouvelle fiche dont le nom existe déjà : { groupId, live } (live = encore à la carte ou programmée → refus ;
// sinon on reprend la fiche archivée au lieu d'en créer une deuxième), ou null si le nom est libre.
export function nameConflict(list, draft, iso) {
  const key = nameKey(draft);
  if (!key) return null;
  const parts = list.filter((s) => nameKey(s) === key && (!draft.id || baseId(s.id) !== baseId(draft.id)));
  if (!parts.length) return null;
  return { groupId: baseId(mainOf(parts).id), live: parts.some((s) => status(s, iso) !== "archive") };
}

// « Remettre à la carte » (ou nouvelle fiche au nom d'une archive) : toutes les fiches archivées de ce nom sont
// fondues dans la fiche principale, qui sera republiée avec le même id. « archived » garde ses dates d'avant,
// pour qu'un retrait avant parution la renvoie aux archives telle qu'elle était.
export function reactivate(list, groupId) {
  const main = list.find((s) => s.id === groupId);
  if (!main) return { list, archived: null };
  const key = nameKey(main);
  const parts = list.filter((s) => nameKey(s) === key || baseId(s.id) === groupId);
  const froms = parts.map((s) => s.from || null);
  const untils = parts.map((s) => s.until || null);
  const archived = {
    from: froms.includes(null) ? null : froms.sort()[0],
    until: untils.includes(null) ? null : untils.sort().at(-1),
    etablissements: parts.length === 1 ? main.etablissements : inOrder(parts.flatMap(restaurantsOf)),
  };
  return { list: list.filter((s) => s.id === groupId || !parts.includes(s)), archived };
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
    const key = nameKey(s) || baseId(s.id); // même nom = même spéciale (y compris d'anciens doublons)
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  const out = [];
  for (const parts of groups.values()) {
    const id = baseId(mainOf(parts).id);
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
  if (!s.from || !isValidDay(s.from)) errors.push("La date « à partir du » est obligatoire.");
  if (s.until && !isValidDay(s.until)) errors.push("La date de fin est invalide.");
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

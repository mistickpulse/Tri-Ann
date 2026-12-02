import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PRICES, priceOf, isVisible, status, currentFor, upcomingFor,
  replacementCandidates, applyPublish, validateSpecial, slugify, mergeCuts, archiveGroups, newSpecialId, withdraw, syncPieces, isLibraryOnly, libraryItems, addToLibrary, editContent, scheduleConflicts, schedule, withdrawAt, changeDates,
  nameConflict, reactivate, deleteSpecial, orphanImages,
} from "../src/assets/js/lib/specials.js";

const SLUGS = ["moussy-le-neuf", "lagny-le-sec", "saint-maximin"];
const TODAY = "2026-12-02";

const sp = (over = {}) => ({
  id: "potimarron", type: "salee", name: "La Potimarron", description: "Galette", description_en: "",
  price: null, image: "/assets/img/speciales/test.jpg", allergens: null, etablissements: ["moussy-le-neuf", "lagny-le-sec"],
  from: null, until: null, ...over,
});

test("prix par défaut selon le type, prix propre prioritaire", () => {
  assert.deepEqual(DEFAULT_PRICES, { salee: 15.9, sucree: 11.9, cocktail: 9.9 });
  assert.equal(priceOf(sp()), 15.9);
  assert.equal(priceOf(sp({ type: "cocktail" })), 9.9);
  assert.equal(priceOf(sp({ price: 17.5 })), 17.5);
});

test("isVisible : bornes incluses, null = ouvert", () => {
  assert.equal(isVisible(sp({ from: TODAY, until: TODAY }), TODAY), true);
  assert.equal(isVisible(sp({ from: "2026-12-03" }), TODAY), false);
  assert.equal(isVisible(sp({ until: "2026-12-01" }), TODAY), false);
  assert.equal(isVisible(sp(), TODAY), true);
});

test("status : en cours, à venir, archive", () => {
  assert.equal(status(sp({ from: "2026-11-01" }), TODAY), "en-cours");
  assert.equal(status(sp({ from: "2026-12-03" }), TODAY), "a-venir");
  assert.equal(status(sp({ until: "2026-12-01" }), TODAY), "archive");
});

test("currentFor / upcomingFor filtrent par restaurant, « tous » compris", () => {
  const list = [
    sp({ id: "a" }),
    sp({ id: "b", etablissements: ["tous"] }),
    sp({ id: "c", etablissements: ["saint-maximin"] }),
    sp({ id: "d", from: "2026-12-10", etablissements: ["lagny-le-sec"] }),
  ];
  assert.deepEqual(currentFor(list, "lagny-le-sec", TODAY).map((s) => s.id), ["a", "b"]);
  assert.deepEqual(currentFor(list, "saint-maximin", TODAY).map((s) => s.id), ["b", "c"]);
  assert.deepEqual(upcomingFor(list, "lagny-le-sec", TODAY).map((s) => s.id), ["d"]);
});

test("replacementCandidates : même type, restaurant commun, en cours ou à venir avant le brouillon", () => {
  const draft = sp({ id: "neuve", name: "La Neuve", from: "2026-12-05", etablissements: ["moussy-le-neuf"] });
  const list = [
    sp({ id: "meme" }),
    sp({ id: "tous", etablissements: ["tous"] }),
    sp({ id: "autre-type", type: "sucree" }),
    sp({ id: "autre-resto", etablissements: ["saint-maximin"] }),
    sp({ id: "archivee", until: "2026-11-30" }),
    sp({ id: "plus-tard", from: "2026-12-20" }),
    sp({ id: "programmee", from: "2026-12-04" }),
    draft,
  ];
  assert.deepEqual(replacementCandidates(list, draft, TODAY).map((s) => s.id), ["meme", "tous", "programmee"]);
});

test("applyPublish : ajoute le brouillon, remplace par id s'il existe", () => {
  const list = [sp({ id: "a" })];
  const added = applyPublish(list, sp({ id: "b", from: "2026-12-05" }), []);
  assert.deepEqual(added.map((s) => s.id), ["a", "b"]);
  const edited = applyPublish(added, sp({ id: "a", name: "Renommée" }), []);
  assert.deepEqual(edited.map((s) => s.id), ["a", "b"]);
  assert.equal(edited[0].name, "Renommée");
  assert.equal(list.length, 1, "la liste d'origine n'est pas modifiée");
});

test("applyPublish : remplacement total, fin = veille du début", () => {
  const list = [sp({ id: "potimarron", etablissements: ["moussy-le-neuf"] })];
  const draft = sp({ id: "neuve", from: "2026-12-03", etablissements: ["moussy-le-neuf", "lagny-le-sec"] });
  const out = applyPublish(list, draft, ["potimarron"]);
  assert.equal(out.length, 2);
  assert.equal(out.find((s) => s.id === "potimarron").until, "2026-12-02");
  assert.equal(list[0].until, null, "la liste d'origine n'est pas modifiée");
});

test("remplacement partiel coupe la fiche", () => {
  const list = [sp({ id: "potimarron", etablissements: ["moussy-le-neuf", "lagny-le-sec"] })];
  const draft = sp({ id: "neuve", name: "La Neuve", from: "2026-12-03", etablissements: ["moussy-le-neuf"] });
  const out = applyPublish(list, draft, ["potimarron"]);
  const orig = out.find((s) => s.id === "potimarron");
  const copy = out.find((s) => s.id === "potimarron--2026-12-03");
  assert.deepEqual(orig.etablissements, ["lagny-le-sec"]);
  assert.equal(orig.until, null);
  assert.deepEqual(copy.etablissements, ["moussy-le-neuf"]);
  assert.equal(copy.until, "2026-12-02");
  assert.equal(copy.name, "La Potimarron");
  // Lagny la garde aujourd'hui et demain ; Moussy l'a aujourd'hui, puis la neuve demain
  assert.deepEqual(currentFor(out, "lagny-le-sec", TODAY).map((s) => s.id), ["potimarron"]);
  assert.deepEqual(currentFor(out, "lagny-le-sec", "2026-12-03").map((s) => s.id), ["potimarron"]);
  assert.deepEqual(currentFor(out, "moussy-le-neuf", TODAY).map((s) => s.id), ["potimarron--2026-12-03"]);
  assert.deepEqual(currentFor(out, "moussy-le-neuf", "2026-12-03").map((s) => s.id), ["neuve"]);
  // Pas de double affichage : un seul exemplaire par restaurant et par jour
  for (const day of [TODAY, "2026-12-03"]) {
    for (const slug of SLUGS) {
      const ids = currentFor(out, slug, day).filter((s) => s.name === "La Potimarron");
      assert.ok(ids.length <= 1, `${slug} ${day}`);
    }
  }
});

test("remplacement partiel d'une fiche « tous » : déplie les 3 restaurants", () => {
  const list = [sp({ id: "potimarron", etablissements: ["tous"] })];
  const draft = sp({ id: "neuve", from: "2026-12-03", etablissements: ["saint-maximin"] });
  const out = applyPublish(list, draft, ["potimarron"]);
  assert.deepEqual(out.find((s) => s.id === "potimarron").etablissements, ["moussy-le-neuf", "lagny-le-sec"]);
  assert.deepEqual(out.find((s) => s.id === "potimarron--2026-12-03").etablissements, ["saint-maximin"]);
});

test("brouillon « tous » remplace entièrement une fiche à 2 restaurants", () => {
  const list = [sp({ id: "potimarron" })];
  const out = applyPublish(list, sp({ id: "neuve", from: "2026-12-03", etablissements: ["tous"] }), ["potimarron"]);
  assert.equal(out.length, 2);
  assert.equal(out.find((s) => s.id === "potimarron").until, "2026-12-02");
});

test("remplacement décoché : les deux restent visibles", () => {
  const list = [sp({ id: "potimarron" })];
  const draft = sp({ id: "neuve", from: "2026-12-03", etablissements: ["moussy-le-neuf"] });
  const out = applyPublish(list, draft, []);
  assert.deepEqual(currentFor(out, "moussy-le-neuf", "2026-12-03").map((s) => s.id), ["potimarron", "neuve"]);
});

test("remplacement d'une fiche à fin déjà plus tôt : fin conservée si antérieure", () => {
  const list = [sp({ id: "potimarron", until: "2026-12-01" , etablissements: ["moussy-le-neuf"] })];
  const out = applyPublish(list, sp({ id: "neuve", from: "2026-12-10", etablissements: ["moussy-le-neuf"] }), ["potimarron"]);
  assert.equal(out.find((s) => s.id === "potimarron").until, "2026-12-01");
});

test("validateSpecial", () => {
  assert.deepEqual(validateSpecial(sp({ from: TODAY }), SLUGS), []);
  assert.deepEqual(validateSpecial(sp({ from: TODAY, etablissements: ["tous"] }), SLUGS), []);
  assert.ok(validateSpecial(sp({ from: TODAY, etablissements: [] }), SLUGS).length > 0);
  assert.ok(validateSpecial(sp({ from: TODAY, etablissements: ["paris"] }), SLUGS).length > 0);
  assert.ok(validateSpecial(sp({ from: TODAY, name: " " }), SLUGS).length > 0);
  assert.ok(validateSpecial(sp({ from: TODAY, description: "" }), SLUGS).length > 0);
  assert.ok(validateSpecial(sp({ from: TODAY, type: "boisson" }), SLUGS).length > 0);
  assert.ok(validateSpecial(sp({ from: TODAY, price: -2 }), SLUGS).length > 0);
  assert.ok(validateSpecial(sp({ from: TODAY, price: "abc" }), SLUGS).length > 0);
  assert.ok(validateSpecial(sp({ from: null }), SLUGS).length > 0);
  assert.ok(validateSpecial(sp({ from: TODAY, until: "2026-12-01" }), SLUGS).length > 0);
  assert.deepEqual(validateSpecial(sp({ from: TODAY, until: TODAY, price: 12 }), SLUGS), []);
});

test("slugify", () => {
  assert.equal(slugify("La Crêpe d'Hélène"), "la-crepe-d-helene");
  assert.equal(slugify("  Œuf & Ça  "), "oeuf-ca");
});

test("deux coupes le même jour dans deux restaurants : ids distincts", () => {
  let list = [sp({ id: "p", etablissements: ["tous"] })];
  list = applyPublish(list, sp({ id: "a", from: "2026-12-10", etablissements: ["moussy-le-neuf"] }), ["p"]);
  list = applyPublish(list, sp({ id: "b", from: "2026-12-10", etablissements: ["lagny-le-sec"] }), ["p"]);
  const ids = list.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, ids.join(","));
  assert.deepEqual(list.find((s) => s.id === "p").etablissements, ["saint-maximin"]);
  for (const slug of SLUGS) assert.equal(currentFor(list, slug, TODAY).filter((s) => s.name === "La Potimarron").length, 1, slug);
});

test("mergeCuts : une fiche coupée reste un seul plat sur la carte, tous ses restaurants du jour", () => {
  const list = applyPublish([sp({ id: "potimarron", etablissements: ["tous"] })],
    sp({ id: "neuve", name: "La Neuve", from: "2026-12-10", etablissements: ["moussy-le-neuf"] }), ["potimarron"]);
  const today = mergeCuts(list, TODAY);
  assert.deepEqual(today.map((s) => s.id), ["potimarron", "neuve"]);
  const p = today[0];
  assert.deepEqual([...p.etablissements].sort(), ["lagny-le-sec", "moussy-le-neuf", "saint-maximin"]);
  assert.equal(p.from, null);
  assert.equal(p.until, null);
  const later = mergeCuts(list, "2026-12-10");
  assert.deepEqual([...later[0].etablissements].sort(), ["lagny-le-sec", "saint-maximin"]);
  // Sans coupe : liste inchangée
  const plain = [sp({ id: "x" }), sp({ id: "y" })];
  assert.deepEqual(mergeCuts(plain, TODAY), plain);
});

// ---------- Décaler le début d'une spéciale qui en a remplacé d'autres : leurs fins suivent ----------

test("applyPublish note la remplaçante sur les fiches remplacées (et sur la copie coupée)", () => {
  const list = [sp({ id: "potimarron", etablissements: ["tous"] }), sp({ id: "seule", etablissements: ["moussy-le-neuf"] })];
  const out = applyPublish(list, sp({ id: "neuve", from: "2026-12-03", etablissements: ["moussy-le-neuf"] }), ["potimarron", "seule"]);
  assert.equal(out.find((s) => s.id === "seule").replacedBy, "neuve");
  assert.equal(out.find((s) => s.id === "potimarron--2026-12-03").replacedBy, "neuve");
  assert.equal(out.find((s) => s.id === "potimarron").replacedBy, undefined, "la partie encore servie n'est pas remplacée");
});

test("début décalé plus tard : la fin de la remplacée suit (pas de jours sans spéciale)", () => {
  let list = [sp({ id: "potimarron", etablissements: ["tous"] })];
  const draft = sp({ id: "neuve", from: "2026-12-03", etablissements: ["moussy-le-neuf"] });
  list = applyPublish(list, draft, ["potimarron"]);
  list = applyPublish(list, { ...draft, from: "2026-12-08" }, []);
  assert.equal(list.find((s) => s.id === "potimarron--2026-12-03").until, "2026-12-07");
  assert.equal(list.find((s) => s.id === "potimarron").until, null);
  for (const day of ["2026-12-03", "2026-12-07"]) assert.deepEqual(currentFor(list, "moussy-le-neuf", day).map((s) => s.name), ["La Potimarron"], day);
  assert.deepEqual(currentFor(list, "moussy-le-neuf", "2026-12-08").map((s) => s.id), ["neuve"]);
});

test("début avancé : la fin de la remplacée recule aussi", () => {
  let list = [sp({ id: "vieille", from: "2026-11-01", etablissements: ["moussy-le-neuf"] })];
  const draft = sp({ id: "neuve", from: "2026-12-10", etablissements: ["moussy-le-neuf"] });
  list = applyPublish(list, draft, ["vieille"]);
  list = applyPublish(list, { ...draft, from: "2026-12-05" }, []);
  assert.equal(list.find((s) => s.id === "vieille").until, "2026-12-04");
});

test("début décalé : une fin modifiée à la main entre-temps n'est pas touchée", () => {
  let list = [sp({ id: "vieille", etablissements: ["moussy-le-neuf"] }), sp({ id: "autre", etablissements: ["moussy-le-neuf"], until: "2026-12-02" })];
  const draft = sp({ id: "neuve", from: "2026-12-03", etablissements: ["moussy-le-neuf"] });
  list = applyPublish(list, draft, ["vieille"]);
  list = list.map((s) => (s.id === "vieille" ? { ...s, until: "2026-11-30" } : s));
  list = applyPublish(list, { ...draft, from: "2026-12-08" }, []);
  assert.equal(list.find((s) => s.id === "vieille").until, "2026-11-30");
  assert.equal(list.find((s) => s.id === "autre").until, "2026-12-02", "pas remplacée par la neuve : pas touchée");
});

test("début avancé avant celui de la remplacée : sa fin ne passe pas avant son début", () => {
  let list = [sp({ id: "vieille", from: "2026-12-04", etablissements: ["moussy-le-neuf"] })];
  const draft = sp({ id: "neuve", from: "2026-12-10", etablissements: ["moussy-le-neuf"] });
  list = applyPublish(list, draft, ["vieille"]);
  list = applyPublish(list, { ...draft, from: "2026-12-02" }, []);
  const v = list.find((s) => s.id === "vieille");
  assert.deepEqual(validateSpecial(v, SLUGS), [], "la fiche reste valide (sinon le build l'ignore avec un avertissement)");
  assert.equal(v.until, v.from);
});

// ---------- Archives de l'espace équipe ----------

test("archiveGroups : les morceaux d'une fiche coupée = une seule archive", () => {
  let list = [sp({ id: "potimarron", from: "2026-10-05", etablissements: ["tous"] }), sp({ id: "vieille", name: "La Vieille", until: "2026-11-01" })];
  list = applyPublish(list, sp({ id: "a", name: "La A", from: "2026-11-10", etablissements: ["moussy-le-neuf"] }), ["potimarron"]);
  list = applyPublish(list, sp({ id: "b", name: "La B", from: "2026-11-20", etablissements: ["lagny-le-sec"] }), ["potimarron"]);
  // Encore servie à Saint-Maximin : archive partielle
  let g = archiveGroups(list, TODAY);
  assert.deepEqual(g.map((x) => x.id), ["potimarron", "vieille"], "une seule entrée pour la Potimarron, la plus récente d'abord");
  assert.deepEqual(g[0].restaurants, ["moussy-le-neuf", "lagny-le-sec"]);
  assert.deepEqual(g[0].stillServed, ["saint-maximin"]);
  assert.equal(g[0].until, "2026-11-19");
  assert.equal(g[0].special.id, "potimarron");
  assert.equal(g[0].special.name, "La Potimarron");
  // Arrêtée partout
  list = list.map((s) => (s.id === "potimarron" ? { ...s, until: "2026-11-30" } : s));
  g = archiveGroups(list, TODAY);
  assert.equal(g.length, 2);
  assert.deepEqual([...g[0].restaurants].sort(), ["lagny-le-sec", "moussy-le-neuf", "saint-maximin"]);
  assert.deepEqual(g[0].stillServed, []);
  assert.equal(g[0].until, "2026-11-30");
  assert.deepEqual(archiveGroups([sp({ id: "x" })], TODAY), [], "rien d'archivé");
});

test("newSpecialId : nom, puis nom-date si pris, puis suffixe", () => {
  const list = [sp({ id: "la-potimarron" }), sp({ id: "la-potimarron-2026-12-03" })];
  assert.equal(newSpecialId([], "La Neuve", "2026-12-03"), "la-neuve");
  assert.equal(newSpecialId(list, "La Potimarron", "2026-12-04"), "la-potimarron-2026-12-04");
  assert.equal(newSpecialId(list, "La Potimarron", "2026-12-03"), "la-potimarron-2026-12-03-2");
  assert.equal(newSpecialId([], "!!!", "2026-12-03"), "speciale-2026-12-03");
});

test("newSpecialId : ne reprend pas le nom d'une fiche coupée dont l'original a disparu", () => {
  assert.equal(newSpecialId([sp({ id: "la-potimarron--2026-11-10" })], "La Potimarron", "2026-12-03"), "la-potimarron-2026-12-03");
});

// ---------- Corrections de la relecture ----------

test("fiche coupée deux fois : un seul plat sur la carte et dans les archives", () => {
  let list = [sp({ id: "poti", etablissements: ["tous"] })];
  list = applyPublish(list, sp({ id: "a", name: "A", from: "2026-12-20", etablissements: ["moussy-le-neuf", "lagny-le-sec"] }), ["poti"]);
  list = applyPublish(list, sp({ id: "b", name: "B", from: "2026-12-10", etablissements: ["lagny-le-sec"] }), ["poti--2026-12-20"]);
  assert.ok(list.every((s) => !/--.*--/.test(s.id)), list.map((s) => s.id).join(","));
  assert.equal(mergeCuts(list, "2026-12-05").filter((s) => s.name === "La Potimarron").length, 1);
  const later = list.map((s) => (s.name === "La Potimarron" ? { ...s, until: s.until || "2026-12-25" } : s));
  assert.equal(archiveGroups(later, "2026-12-30").length, 1);
  // Ancien format déjà enregistré : regroupé aussi
  assert.equal(mergeCuts([sp({ id: "p" }), sp({ id: "p--2026-12-20--2026-12-10", until: "2026-12-09" })], TODAY).length, 1);
});

test("début repoussé : la remplacée ne dépasse pas sa fin d'origine", () => {
  let list = [sp({ id: "v", etablissements: ["moussy-le-neuf"], until: "2026-12-20" })];
  const n = sp({ id: "n", from: "2026-12-10", etablissements: ["moussy-le-neuf"] });
  list = applyPublish(list, n, ["v"]);
  assert.equal(list.find((s) => s.id === "v").until, "2026-12-09");
  list = applyPublish(list, { ...n, from: "2026-12-28" }, []);
  assert.equal(list.find((s) => s.id === "v").until, "2026-12-20");
  list = applyPublish(list, { ...n, from: "2026-12-15" }, []);
  assert.equal(list.find((s) => s.id === "v").until, "2026-12-14", "reste suivie tant que la fin était posée par la remplaçante");
});

test("withdraw : retirer une remplaçante rend leur place aux remplacées", () => {
  let list = [sp({ id: "v", from: "2026-11-01", etablissements: ["tous"] })];
  list = applyPublish(list, sp({ id: "n", name: "La Nouvelle", from: "2026-12-10", etablissements: ["moussy-le-neuf"] }), ["v"]);
  list = withdraw(list, "n", TODAY);
  const n = list.find((s) => s.id === "n");
  assert.ok(isLibraryOnly(n), "jamais parue : revient en bibliothèque, pas archivée");
  const piece = list.find((s) => s.id === "v--2026-12-10");
  assert.equal(piece.until, null);
  assert.equal(piece.replacedBy, undefined);
  assert.deepEqual(currentFor(list, "moussy-le-neuf", "2026-12-15").map((s) => s.name), ["La Potimarron"]);
  assert.equal(mergeCuts(list, "2026-12-15").length, 1, "seulement v (regroupée) : n est en bibliothèque, jamais sur le site");
});

test("syncPieces : modifier un morceau change le plat partout (pas les dates ni les restaurants)", () => {
  let list = [sp({ id: "poti", etablissements: ["tous"] })];
  list = applyPublish(list, sp({ id: "a", from: "2026-12-10", etablissements: ["moussy-le-neuf"] }), ["poti"]);
  list = list.map((s) => (s.id === "poti--2026-12-10" ? { ...s, price: 17, description: "Nouvelle" } : s));
  list = syncPieces(list, "poti--2026-12-10");
  const orig = list.find((s) => s.id === "poti");
  assert.equal(orig.price, 17);
  assert.equal(orig.description, "Nouvelle");
  assert.deepEqual(orig.etablissements, ["lagny-le-sec", "saint-maximin"]);
  assert.equal(orig.until, null);
  assert.equal(list.find((s) => s.id === "a").price, null, "autre plat non touché");
});

test("withdraw : retirer une remplaçante déjà parue ne fait pas revenir la remplacée", () => {
  // Lagny-le-Sec : la Dame Hélène remplace la Michel-Ange le jour même, puis elle est retirée
  let list = [sp({ id: "ma", name: "La Michel-Ange", type: "sucree", from: "2026-10-08", etablissements: ["moussy-le-neuf", "lagny-le-sec"] })];
  list = applyPublish(list, sp({ id: "dh", name: "La Dame Hélène", type: "sucree", from: TODAY, etablissements: ["lagny-le-sec"] }), ["ma"]);
  list = withdraw(list, "dh", TODAY);
  const piece = list.find((s) => s.id === `ma--${TODAY}`);
  assert.equal(piece.until, "2026-12-01", "la Michel-Ange reste arrêtée à Lagny-le-Sec");
  assert.deepEqual(currentFor(list, "lagny-le-sec", TODAY).filter((s) => s.type === "sucree"), [], "plus de sucrée à Lagny-le-Sec");
  assert.deepEqual(currentFor(list, "moussy-le-neuf", TODAY).map((s) => s.name), ["La Michel-Ange"], "Moussy-le-Neuf inchangé");
});

test("withdraw : une spéciale déjà commencée part dans les archives (fin = hier)", () => {
  const list = withdraw([sp({ id: "n", from: "2026-11-20" })], "n", TODAY);
  assert.equal(list.find((s) => s.id === "n").until, "2026-12-01");
});

test("nameConflict : même nom qu'une archive = reprise, qu'une spéciale à la carte = refus", () => {
  const archived = sp({ id: "framboyant", type: "cocktail", name: "Le Framboyant", from: "2026-10-01", until: "2026-11-30" });
  assert.deepEqual(nameConflict([archived], { name: "le framboyant ", type: "cocktail" }, TODAY), { groupId: "framboyant", live: false });
  const live = { ...archived, until: null };
  assert.deepEqual(nameConflict([live], { name: "Le Framboyant" }, TODAY), { groupId: "framboyant", live: true });
  const later = { ...archived, from: "2026-12-20", until: null };
  assert.equal(nameConflict([later], { name: "Le Framboyant" }, TODAY).live, true, "programmée = déjà à la carte");
  assert.equal(nameConflict([archived], { name: "La Raclette" }, TODAY), null);
});

test("reactivate + withdraw avant parution : l'archive revient telle qu'elle était, sans doublon", () => {
  const archived = sp({ id: "framboyant", type: "cocktail", name: "Le Framboyant", from: "2026-10-01", until: "2026-11-30", etablissements: ["tous"] });
  let list = [archived];
  const { list: l2, archived: snap } = reactivate(list, "framboyant");
  const draft = { ...archived, id: "framboyant", from: "2026-12-10", until: null, etablissements: ["moussy-le-neuf"], archived: snap };
  list = applyPublish(l2, draft, []);
  assert.equal(list.filter((s) => s.name === "Le Framboyant").length, 1);
  assert.equal(status(list[0], TODAY), "a-venir");
  assert.equal(archiveGroups(list, TODAY).length, 0, "plus dans les archives une fois remise à la carte");
  list = withdraw(list, "framboyant", TODAY);
  assert.equal(list.length, 1);
  assert.equal(list[0].from, "2026-10-01");
  assert.equal(list[0].until, "2026-11-30");
  assert.deepEqual(list[0].etablissements, ["tous"]);
  assert.equal(list[0].archived, undefined);
  assert.equal(archiveGroups(list, TODAY).length, 1);
});

test("reactivate : les morceaux archivés d'une fiche coupée sont fondus en une seule fiche", () => {
  const list = [
    sp({ id: "poti", from: "2026-10-01", until: "2026-11-20", etablissements: ["lagny-le-sec"] }),
    sp({ id: "poti--2026-11-10", from: "2026-10-01", until: "2026-11-09", etablissements: ["moussy-le-neuf"] }),
  ];
  const { list: out, archived } = reactivate(list, "poti");
  assert.deepEqual(out.map((s) => s.id), ["poti"]);
  assert.deepEqual(archived, { from: "2026-10-01", until: "2026-11-20", etablissements: ["moussy-le-neuf", "lagny-le-sec"] });
});

test("archiveGroups : deux fiches du même nom (doublon ancien) = une seule archive", () => {
  const list = [
    sp({ id: "framboyant", name: "Le Framboyant", from: "2026-10-01", until: "2026-11-30" }),
    sp({ id: "framboyant-2026-12-03", name: "Le Framboyant", from: "2026-12-01", until: "2026-12-01" }),
  ];
  const groups = archiveGroups(list, TODAY);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].id, "framboyant");
});

// ---------- Bibliothèque et programmation ----------

const lib = (over = {}) => sp({ etablissements: [], from: null, until: null, ...over });

test("fiche de bibliothèque : valide, jamais visible, ignorée de la carte", () => {
  const l = lib({ id: "raclette", name: "La Raclette" });
  assert.ok(isLibraryOnly(l));
  assert.equal(isLibraryOnly(sp({ from: TODAY })), false);
  assert.deepEqual(validateSpecial(l, SLUGS), []);
  assert.ok(validateSpecial(lib({ name: "" }), SLUGS).length > 0, "contenu toujours vérifié");
  assert.equal(status(l, TODAY), "bibliotheque");
  assert.equal(isVisible(l, TODAY), false);
  for (const slug of SLUGS) assert.deepEqual(currentFor([l], slug, TODAY), []);
  assert.deepEqual(mergeCuts([l, sp({ id: "x", name: "X" })], TODAY).map((s) => s.id), ["x"]);
  assert.deepEqual(archiveGroups([l], TODAY), []);
  assert.deepEqual(replacementCandidates([l], sp({ id: "d", from: "2026-12-10", etablissements: ["tous"] }), TODAY), []);
});

test("addToLibrary : nouvelle fiche sans date ni restaurant ; même nom = refus", () => {
  const base = [sp({ id: "potimarron", from: "2026-10-05" })];
  const r = addToLibrary(base, { type: "salee", name: "La Raclette", description: "Galette", price: null }, TODAY);
  assert.equal(r.error, undefined);
  assert.equal(r.id, "la-raclette");
  const added = r.list.find((s) => s.id === r.id);
  assert.ok(isLibraryOnly(added));
  assert.deepEqual(validateSpecial(added, SLUGS), []);
  assert.match(addToLibrary(r.list, { type: "salee", name: "la raclette", description: "x" }, TODAY).error, /existe déjà/);
  assert.match(addToLibrary(base, { type: "salee", name: "La Potimarron", description: "x" }, TODAY).error, /existe déjà/);
});

test("libraryItems : chaque spéciale une seule fois, avec son état", () => {
  let list = [
    sp({ id: "potimarron", from: "2026-10-05", etablissements: ["tous"] }),
    lib({ id: "raclette", name: "La Raclette" }),
    sp({ id: "tatin", type: "sucree", name: "La Tatin", until: "2026-12-01" }),
    sp({ id: "neige", type: "sucree", name: "La Neige", from: "2026-12-20", etablissements: ["lagny-le-sec"] }),
  ];
  list = applyPublish(list, sp({ id: "b", name: "B", from: "2026-12-10", etablissements: ["moussy-le-neuf"] }), ["potimarron"]);
  const items = libraryItems(list, TODAY);
  assert.deepEqual(items.map((i) => i.id), ["b", "potimarron", "raclette", "neige", "tatin"], "salées puis sucrées, par nom");
  const p = items.find((i) => i.id === "potimarron");
  assert.equal(p.state, "carte");
  assert.deepEqual(p.now, SLUGS);
  assert.equal(items.find((i) => i.id === "raclette").state, "bibliotheque");
  assert.equal(items.find((i) => i.id === "tatin").state, "archive");
  const n = items.find((i) => i.id === "neige");
  assert.equal(n.state, "programmee");
  assert.deepEqual(n.later, ["lagny-le-sec"]);
});

test("schedule : une fiche de bibliothèque programmée à Moussy remplace la Potimarron seulement à Moussy", () => {
  let list = [sp({ id: "potimarron", from: "2026-10-05", etablissements: ["tous"] }), lib({ id: "raclette", name: "La Raclette" })];
  const r = schedule(list, "raclette", { etablissements: ["moussy-le-neuf"], from: "2026-12-03", until: null }, ["potimarron"], TODAY);
  assert.equal(r.error, undefined);
  assert.equal(r.id, "raclette");
  list = r.list;
  assert.equal(list.filter((s) => s.name === "La Raclette").length, 1, "pas de doublon");
  assert.deepEqual(list.find((s) => s.id === "raclette").etablissements, ["moussy-le-neuf"]);
  assert.deepEqual(list.find((s) => s.id === "potimarron").etablissements, ["lagny-le-sec", "saint-maximin"]);
  assert.equal(list.find((s) => s.id === "potimarron--2026-12-03").until, "2026-12-02");
});

test("schedule : déjà à la carte ou programmée dans un des restaurants choisis = refus", () => {
  const list = [sp({ id: "potimarron", from: "2026-10-05", etablissements: ["moussy-le-neuf"] }), sp({ id: "v", name: "V", from: "2026-12-20", etablissements: ["lagny-le-sec"] })];
  assert.deepEqual(scheduleConflicts(list, "potimarron", ["moussy-le-neuf", "lagny-le-sec"], TODAY), ["moussy-le-neuf"]);
  assert.deepEqual(scheduleConflicts(list, "v", SLUGS, TODAY), ["lagny-le-sec"]);
  assert.match(schedule(list, "potimarron", { etablissements: ["moussy-le-neuf"], from: "2026-12-10" }, [], TODAY).error, /Moussy|déjà/);
  assert.match(schedule(list, "inconnue", { etablissements: ["moussy-le-neuf"], from: "2026-12-10" }, [], TODAY).error, /introuvable/);
});

test("schedule : déjà servie ailleurs → un morceau de la même fiche (un seul plat sur la carte)", () => {
  let list = [sp({ id: "potimarron", from: "2026-10-05", etablissements: ["lagny-le-sec"] })];
  const r = schedule(list, "potimarron", { etablissements: ["moussy-le-neuf", "saint-maximin"], from: "2026-12-10", until: "2026-12-31" }, [], TODAY);
  assert.equal(r.error, undefined);
  list = r.list;
  const piece = list.find((s) => s.id === r.id);
  assert.equal(r.id, "potimarron--2026-12-10");
  assert.deepEqual(piece.etablissements, ["moussy-le-neuf", "saint-maximin"]);
  assert.equal(piece.until, "2026-12-31");
  assert.equal(list.find((s) => s.id === "potimarron").from, "2026-10-05", "la fiche servie à Lagny ne bouge pas");
  assert.equal(mergeCuts(list, "2026-12-15").filter((s) => s.name === "La Potimarron").length, 1);
  assert.equal(libraryItems(list, TODAY).length, 1);
});

test("schedule : une archive est remise à la carte (même fiche, retrait avant parution = retour à l'archive)", () => {
  let list = [sp({ id: "tatin", name: "La Tatin", type: "sucree", from: "2026-10-05", until: "2026-12-01", etablissements: ["moussy-le-neuf"] })];
  const r = schedule(list, "tatin", { etablissements: ["lagny-le-sec"], from: "2026-12-05" }, [], TODAY);
  list = r.list;
  assert.equal(list.length, 1);
  assert.equal(r.id, "tatin");
  assert.deepEqual(list[0].etablissements, ["lagny-le-sec"]);
  assert.equal(list[0].until, null);
  list = withdraw(list, "tatin", TODAY);
  assert.equal(list[0].until, "2026-12-01");
  assert.deepEqual(list[0].etablissements, ["moussy-le-neuf"]);
});

test("editContent : change le contenu de toutes les fiches du plat, jamais les dates ; nom déjà pris = refus", () => {
  let list = [sp({ id: "poti", etablissements: ["tous"], from: "2026-10-05" }), lib({ id: "raclette", name: "La Raclette" })];
  list = applyPublish(list, sp({ id: "a", name: "A", from: "2026-12-10", etablissements: ["moussy-le-neuf"] }), ["poti"]);
  const r = editContent(list, "poti", { name: "La Potimarron", description: "Neuve", price: 17, type: "salee", image: "/x.jpg", allergens: ["lait"] }, TODAY);
  assert.equal(r.error, undefined);
  for (const id of ["poti", "poti--2026-12-10"]) {
    const s = r.list.find((x) => x.id === id);
    assert.equal(s.description, "Neuve");
    assert.equal(s.price, 17);
  }
  assert.equal(r.list.find((x) => x.id === "poti--2026-12-10").until, "2026-12-09");
  assert.match(editContent(list, "poti", { name: "La Raclette", description: "x", type: "salee" }, TODAY).error, /existe déjà/);
});

test("withdrawAt : retirer d'un seul restaurant une fiche à plusieurs restaurants", () => {
  // Pas encore parue : elle perd seulement ce restaurant
  let list = [sp({ id: "n", name: "N", from: "2026-12-10", etablissements: ["tous"] })];
  let out = withdrawAt(list, "n", "lagny-le-sec", TODAY);
  assert.deepEqual(out.filter((s) => s.name === "N").map((s) => s.etablissements), [["moussy-le-neuf", "saint-maximin"]]);
  // Déjà à la carte : le morceau de ce restaurant part dans les archives
  list = [sp({ id: "p", from: "2026-10-05", etablissements: ["moussy-le-neuf", "lagny-le-sec"] })];
  out = withdrawAt(list, "p", "moussy-le-neuf", TODAY);
  assert.deepEqual(currentFor(out, "moussy-le-neuf", TODAY), []);
  assert.deepEqual(currentFor(out, "lagny-le-sec", TODAY).map((s) => s.id), ["p"]);
  assert.equal(archiveGroups(out, TODAY).length, 1);
  // Un seul restaurant : comme withdraw
  const one = withdrawAt([sp({ id: "q", from: "2026-11-01", etablissements: ["moussy-le-neuf"] })], "q", "moussy-le-neuf", TODAY);
  assert.equal(one[0].until, "2026-12-01");
  // Retirée d'un restaurant : les fiches qu'elle y remplaçait reviennent
  list = [sp({ id: "v", name: "V", from: "2026-11-01", etablissements: ["moussy-le-neuf"] })];
  list = applyPublish(list, sp({ id: "n", name: "N", from: "2026-12-10", etablissements: ["moussy-le-neuf", "lagny-le-sec"] }), ["v"]);
  out = withdrawAt(list, "n", "moussy-le-neuf", TODAY);
  assert.equal(out.find((s) => s.id === "v").until, null);
});

test("changeDates : nouvelle date de début, les remplacées suivent", () => {
  let list = [sp({ id: "v", from: "2026-11-01", etablissements: ["moussy-le-neuf"] })];
  list = applyPublish(list, sp({ id: "n", name: "N", from: "2026-12-10", etablissements: ["moussy-le-neuf"] }), ["v"]);
  list = changeDates(list, "n", "2026-12-15", "2026-12-31");
  assert.equal(list.find((s) => s.id === "n").until, "2026-12-31");
  assert.equal(list.find((s) => s.id === "v").until, "2026-12-14");
});

test("withdraw : une spéciale commencée aujourd'hui garde des dates valides", () => {
  const out = withdraw([sp({ id: "n", from: TODAY })], "n", TODAY);
  assert.deepEqual(validateSpecial(out[0], SLUGS), []);
  assert.equal(status(out[0], TODAY), "archive");
});

test("validateSpecial : pas de publication sans photo (la bibliothèque seule l'accepte)", () => {
  const scheduled = sp({ id: "r", name: "La Raclette", image: null, from: "2026-12-10", etablissements: ["moussy-le-neuf"] });
  assert.ok(validateSpecial(scheduled, SLUGS).some((e) => /photo/i.test(e)));
  assert.deepEqual(validateSpecial({ ...scheduled, image: "/assets/img/speciales/r-abc.jpg" }, SLUGS), []);
  const libraryOnly = { ...scheduled, from: null, until: null, etablissements: [] };
  assert.ok(!validateSpecial(libraryOnly, SLUGS).some((e) => /photo/i.test(e)));
});

test("deleteSpecial : supprime toutes les fiches de la spéciale, refusé si elle est à la carte ou programmée", () => {
  const archived = [
    sp({ id: "poti", from: "2026-10-01", until: "2026-11-20", etablissements: ["lagny-le-sec"] }),
    sp({ id: "poti--2026-11-10", from: "2026-10-01", until: "2026-11-09", etablissements: ["moussy-le-neuf"] }),
    sp({ id: "autre", name: "La Autre", from: "2026-10-01" }),
  ];
  const ok = deleteSpecial(archived, "poti", TODAY);
  assert.equal(ok.error, null);
  assert.deepEqual(ok.list.map((s) => s.id), ["autre"]);
  const library = deleteSpecial([sp({ id: "r", name: "La Raclette", from: null, until: null, etablissements: [] })], "r", TODAY);
  assert.deepEqual(library.list, []);
  const live = deleteSpecial(archived, "autre", TODAY);
  assert.match(live.error, /à la carte|programmée/);
  assert.equal(live.list.length, 3);
  const later = deleteSpecial([sp({ id: "x", name: "La X", from: "2026-12-20" })], "x", TODAY);
  assert.ok(later.error);
});

test("orphanImages : photos de spéciales qui ne servent plus (jamais les photos partagées du site)", () => {
  const before = [
    sp({ id: "a", name: "La A", image: "/assets/img/speciales/a-111.jpg" }),
    sp({ id: "a--2026-11-01", name: "La A", image: "/assets/img/speciales/a-111.jpg" }),
    sp({ id: "b", name: "La B", image: "/assets/img/galette-sarasin.jpg" }),
    sp({ id: "c", name: "La C", image: "/assets/img/speciales/c.jpg" }),
  ];
  assert.deepEqual(orphanImages(before, before.filter((s) => s.name !== "La A")), ["src/assets/img/speciales/a-111.jpg"]);
  assert.deepEqual(orphanImages(before, before.filter((s) => s.name !== "La B")), [], "photo hors du dossier des spéciales : gardée");
  const photoChanged = before.map((s) => (s.name === "La C" ? { ...s, image: "/assets/img/speciales/c-222.jpg" } : s));
  assert.deepEqual(orphanImages(before, photoChanged), ["src/assets/img/speciales/c.jpg"]);
  assert.deepEqual(orphanImages(before, before.filter((s) => s.id !== "a--2026-11-01")), [], "encore utilisée par une autre fiche");
});

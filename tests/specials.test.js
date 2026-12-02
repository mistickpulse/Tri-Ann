import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PRICES, priceOf, isVisible, status, currentFor, upcomingFor,
  replacementCandidates, applyPublish, validateSpecial, slugify, mergeCuts,
} from "../src/assets/js/lib/specials.js";

const SLUGS = ["moussy-le-neuf", "lagny-le-sec", "saint-maximin"];
const TODAY = "2026-12-02";

const sp = (over = {}) => ({
  id: "potimarron", type: "salee", name: "La Potimarron", description: "Galette", description_en: "",
  price: null, image: null, allergens: null, etablissements: ["moussy-le-neuf", "lagny-le-sec"],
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

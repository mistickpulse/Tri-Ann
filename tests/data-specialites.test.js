import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateSpecial, isVisible } from "../src/assets/js/lib/specials.js";

const read = (p) => JSON.parse(readFileSync(new URL(`../src/_data/${p}`, import.meta.url), "utf8"));
const { specialites } = read("specialites.json");
const slugs = read("restaurants.json").map((r) => r.slug);

test("specialites.json : chaque fiche est valide et les ids sont uniques", () => {
  assert.ok(specialites.length >= 9);
  for (const s of specialites) assert.deepEqual(validateSpecial(s, slugs), [], s.id);
  assert.equal(new Set(specialites.map((s) => s.id)).size, specialites.length);
});

test("specialites.json : le 2 décembre 2026, le site affiche Kurunen, Michel-Ange et Potimarron", () => {
  const ids = specialites.filter((s) => isVisible(s, "2026-12-02")).map((s) => s.id).sort();
  assert.deepEqual(ids, ["kurunen", "michel-ange", "potimarron"]);
});

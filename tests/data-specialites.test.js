import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateSpecial, isVisible } from "../src/assets/js/lib/specials.js";

const read = (p) => JSON.parse(readFileSync(new URL(`../src/_data/${p}`, import.meta.url), "utf8"));
const { specialites } = read("specialites.json");
const slugs = read("restaurants.json").map((r) => r.slug);

test("specialites.json : chaque fiche est valide et les ids sont uniques", () => {
  assert.ok(specialites.length >= 1);
  for (const s of specialites) assert.deepEqual(validateSpecial(s, slugs), [], s.id);
  assert.equal(new Set(specialites.map((s) => s.id)).size, specialites.length);
});

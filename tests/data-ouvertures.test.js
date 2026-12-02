import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateOuvertures } from "../src/assets/js/lib/ouvertures.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../src/_data/${f}`, import.meta.url), "utf8"));

test("ouvertures.json est valide", () => {
  assert.deepEqual(validateOuvertures(read("ouvertures.json")), []);
});

test("restaurants.json ne contient plus les horaires", () => {
  for (const r of read("restaurants.json")) assert.equal("hours" in r, false, r.slug);
});

test("la liste des restaurants connus de lib/ouvertures.js suit restaurants.json", async () => {
  const { RESTAURANTS } = await import("../src/assets/js/lib/ouvertures.js");
  assert.deepEqual([...RESTAURANTS].sort(), read("restaurants.json").map((r) => r.slug).sort());
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { validateEvent } from "../src/assets/js/lib/recurrence.js";
import readEventWords from "../src/_data/eventWords.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../src/_data/${f}`, import.meta.url), "utf8"));
const slugs = read("restaurants.json").map((r) => r.slug);
const { evenements } = read("evenements.json");

test("chaque événement de evenements.json est valide", () => {
  assert.ok(Array.isArray(evenements));
  for (const ev of evenements) assert.deepEqual(validateEvent(ev, slugs, { requireImage: false }), [], ev.id);
  assert.equal(new Set(evenements.map((e) => e.id)).size, evenements.length, "identifiants uniques");
});

test("les anciens fichiers Markdown d'événements ont disparu", () => {
  assert.equal(existsSync(new URL("../src/content/events", import.meta.url)), false);
});

test("mots d'avis lus depuis evenements.json", () => {
  const words = readEventWords();
  assert.ok(Array.isArray(words));
  for (const w of words) assert.equal(typeof w, "string");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { validateEvent, restaurantsOn, isArchived } from "../src/assets/js/lib/recurrence.js";
import readEventWords from "../src/_data/eventWords.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../src/_data/${f}`, import.meta.url), "utf8"));
const slugs = read("restaurants.json").map((r) => r.slug);
const { evenements } = read("evenements.json");

test("chaque événement de evenements.json est valide", () => {
  assert.ok(evenements.length >= 3);
  for (const ev of evenements) assert.deepEqual(validateEvent(ev, slugs, { requireImage: false }), [], ev.id);
  assert.equal(new Set(evenements.map((e) => e.id)).size, evenements.length, "identifiants uniques");
});

test("le karaoké a lieu le jeudi 2026-12-03 à Lagny-le-Sec et Saint-Maximin", () => {
  const karaoke = evenements.find((e) => e.id === "karaoke");
  assert.deepEqual(restaurantsOn(karaoke, "2026-12-03", read("ouvertures.json"), slugs), ["lagny-le-sec", "saint-maximin"]);
  assert.equal(karaoke.start, "19:45");
});

test("migration : anniversaire passé archivé, concerts désactivés archivés", () => {
  const birthday = evenements.find((e) => e.id === "anniversaire-tri-ann-3");
  assert.deepEqual(birthday.rythme, { type: "date", date: "2026-10-15" });
  assert.equal(isArchived(birthday, "2026-12-02"), true);
  const concerts = evenements.find((e) => e.id === "concerts");
  assert.equal(concerts.rythme.type, "texte");
  assert.equal(concerts.until, "2026-12-01");
});

test("les anciens fichiers Markdown d'événements ont disparu", () => {
  assert.equal(existsSync(new URL("../src/content/events", import.meta.url)), false);
});

test("mots d'avis lus depuis evenements.json", () => {
  assert.deepEqual(readEventWords(), ["karaok"]);
});

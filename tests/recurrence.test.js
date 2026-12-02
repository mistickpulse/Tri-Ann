import { test } from "node:test";
import assert from "node:assert/strict";
import {
  occursOn, occurrences, serviceOf, restaurantsOn, nextOccurrence, isArchived, validateEvent, restaurantsOf, sanitizeEvenements,
} from "../src/assets/js/lib/recurrence.js";

const L = "lagny-le-sec";
const S = "saint-maximin";
const M = "moussy-le-neuf";
const ALL = [M, L, S];

const ev = (o) => ({
  id: "x", kind: "evenement", name: "Soirée", short: "Soirée", description: "Super soirée", time: "Dès 19h45",
  start: "19:45", icon: "mic", image: null, etablissements: [L, S], from: null, until: null, skip: [], ...o,
});
const karaoke = ev({ id: "karaoke", rythme: { type: "hebdo", day: "thu" } });

test("hebdo : tous les jeudis", () => {
  assert.equal(occursOn(karaoke, "2026-12-03"), true);
  assert.equal(occursOn(karaoke, "2026-12-04"), false);
  assert.deepEqual(occurrences(karaoke, "2026-12-01", "2026-12-31"), ["2026-12-03", "2026-12-10", "2026-12-17", "2026-12-24", "2026-12-31"]);
});

test("skip retire une date sans casser la série", () => {
  const e = { ...karaoke, skip: ["2026-12-24"] };
  assert.equal(occursOn(e, "2026-12-24"), false);
  assert.deepEqual(occurrences(e, "2026-12-20", "2026-12-31"), ["2026-12-31"]);
});

test("bihebdo à travers le changement d'heure (fin octobre)", () => {
  const e = ev({ rythme: { type: "bihebdo", day: "thu", anchor: "2026-10-15" } });
  assert.deepEqual(occurrences(e, "2026-10-01", "2026-11-20"), ["2026-10-15", "2026-10-29", "2026-11-12"]);
  assert.equal(occursOn(e, "2026-10-22"), false);
  assert.equal(occursOn(e, "2026-10-01"), false, "l'ancre est la date de départ : rien avant");
});

test("bihebdo : ancre qui n'est pas le bon jour → premier jour voulu à partir de l'ancre", () => {
  const e = ev({ rythme: { type: "bihebdo", day: "fri", anchor: "2026-12-01" } });
  assert.deepEqual(occurrences(e, "2026-12-01", "2026-12-31"), ["2026-12-04", "2026-12-18"]);
});

test("mensuel : dernier vendredi (mois de 5 et de 4 vendredis)", () => {
  const e = ev({ rythme: { type: "mensuel", day: "fri", nth: -1 } });
  assert.equal(occursOn(e, "2027-01-29"), true); // janvier 2027 : 5 vendredis
  assert.equal(occursOn(e, "2027-01-22"), false);
  assert.equal(occursOn(e, "2027-04-30"), true); // avril 2027 : 5 vendredis
  assert.equal(occursOn(e, "2027-02-26"), true); // février 2027 : 4 vendredis
  assert.deepEqual(occurrences(e, "2027-01-01", "2027-04-30"), ["2027-01-29", "2027-02-26", "2027-03-26", "2027-04-30"]);
});

test("mensuel : 1er et 4e vendredi", () => {
  const first = ev({ rythme: { type: "mensuel", day: "fri", nth: 1 } });
  assert.equal(occursOn(first, "2027-01-01"), true);
  assert.equal(occursOn(first, "2027-01-08"), false);
  const fourth = ev({ rythme: { type: "mensuel", day: "fri", nth: 4 } });
  assert.equal(occursOn(fourth, "2027-01-22"), true);
  assert.equal(occursOn(fourth, "2027-01-29"), false);
});

test("date et plusieurs dates", () => {
  const one = ev({ rythme: { type: "date", date: "2026-10-15" } });
  assert.deepEqual(occurrences(one, "2026-01-01", "2026-12-31"), ["2026-10-15"]);
  const many = ev({ rythme: { type: "dates", dates: ["2027-02-05", "2027-01-08"] } });
  assert.deepEqual(occurrences(many, "2027-01-01", "2027-12-31"), ["2027-01-08", "2027-02-05"]);
  assert.equal(occursOn(many, "2027-01-09"), false);
});

test("from / until respectés", () => {
  const e = { ...karaoke, from: "2026-12-10", until: "2026-12-24" };
  assert.deepEqual(occurrences(e, "2026-12-01", "2027-01-31"), ["2026-12-10", "2026-12-17", "2026-12-24"]);
});

test("texte : jamais de date, jamais archivé", () => {
  const e = ev({ rythme: { type: "texte", recurring: "Régulièrement", recurring_en: "Regularly" } });
  assert.equal(occursOn(e, "2026-12-03"), false);
  assert.equal(nextOccurrence(e, "2026-12-03"), null);
  assert.equal(isArchived(e, "2026-12-03"), false);
  assert.equal(isArchived({ ...e, until: "2026-12-01" }, "2026-12-03"), true, "désactivé par sa date de fin");
});

test("serviceOf : midi avant 16:00, soir sinon ; null → soir", () => {
  assert.equal(serviceOf(ev({ start: "12:00" })), "midi");
  assert.equal(serviceOf(ev({ start: "15:59" })), "midi");
  assert.equal(serviceOf(ev({ start: "16:00" })), "soir");
  assert.equal(serviceOf(ev({ start: null })), "soir");
});

const ouvertures = {
  habituels: [
    { id: "base", etablissements: ["tous"], from: null, hours: {
      mon: [], tue: [["12:00", "14:00"], ["19:00", "22:00"]], wed: [["12:00", "14:00"], ["19:00", "22:00"]],
      thu: [["12:00", "14:00"], ["19:00", "22:00"]], fri: [["12:00", "14:00"], ["19:00", "22:00"]],
      sat: [["12:00", "14:00"], ["19:00", "22:00"]], sun: [["12:00", "14:00"]],
    } },
  ],
  exceptions: [
    { id: "f", etablissements: [S], from: "2026-12-10", until: "2026-12-10", type: "ferme", service: "soir", message: "", message_en: "" },
    { id: "p", etablissements: [L], from: "2026-12-17", until: "2026-12-17", type: "privatise", service: "midi", message: "", message_en: "" },
  ],
};

test("restaurantsOn : retire les restaurants fermés ou privatisés sur ce service", () => {
  assert.deepEqual(restaurantsOn(karaoke, "2026-12-03", ouvertures, ALL), [L, S]);
  assert.deepEqual(restaurantsOn(karaoke, "2026-12-10", ouvertures, ALL), [L], "Saint-Maximin fermé le soir");
  assert.deepEqual(restaurantsOn(karaoke, "2026-12-17", ouvertures, ALL), [L, S], "privatisé le midi seulement");
  const lunch = { ...karaoke, start: "12:00" };
  assert.deepEqual(restaurantsOn(lunch, "2026-12-17", ouvertures, ALL), [S]);
  assert.deepEqual(restaurantsOn(karaoke, "2026-12-04", ouvertures, ALL), [], "pas d'occurrence ce jour-là");
});

test("restaurantsOn : fermé habituellement ce jour-là (dimanche soir, lundi)", () => {
  const sunday = ev({ rythme: { type: "hebdo", day: "sun" } });
  assert.deepEqual(restaurantsOn(sunday, "2026-12-06", ouvertures, ALL), []);
  const sundayLunch = { ...sunday, start: "12:30" };
  assert.deepEqual(restaurantsOn(sundayLunch, "2026-12-06", ouvertures, ALL), [L, S]);
});

test("restaurantsOf : « tous » = les 3", () => {
  assert.deepEqual(restaurantsOf(ev({ etablissements: ["tous"] }), ALL), ALL);
  assert.deepEqual(restaurantsOf(ev({ etablissements: [S] }), ALL), [S]);
});

test("nextOccurrence et isArchived", () => {
  const past = ev({ rythme: { type: "date", date: "2026-10-15" } });
  assert.equal(nextOccurrence(past, "2026-12-02"), null);
  assert.equal(isArchived(past, "2026-12-02"), true);
  assert.equal(isArchived(past, "2026-10-15"), false, "le jour même n'est pas archivé");
  assert.equal(nextOccurrence(karaoke, "2026-12-04"), "2026-12-10");
  assert.equal(nextOccurrence(karaoke, "2026-12-03"), "2026-12-03");
  assert.equal(isArchived({ ...karaoke, until: "2026-12-01" }, "2026-12-02"), true);
});

test("validateEvent", () => {
  assert.deepEqual(validateEvent(karaoke, ALL, { requireImage: false }), []);
  const noImg = validateEvent(karaoke, ALL, { requireImage: true });
  assert.equal(noImg.length, 1);
  assert.match(noImg[0], /affiche/i);
  assert.deepEqual(validateEvent({ ...karaoke, image: "/assets/img/evenements/karaoke.jpg" }, ALL, { requireImage: true }), []);
  const errs = (o) => validateEvent(ev(o), ALL, { requireImage: false });
  assert.ok(errs({ name: " ", rythme: { type: "hebdo", day: "thu" } }).some((m) => /nom/i.test(m)));
  assert.ok(errs({ short: "", rythme: { type: "hebdo", day: "thu" } }).some((m) => /court/i.test(m)));
  assert.ok(errs({ etablissements: [], rythme: { type: "hebdo", day: "thu" } }).some((m) => /restaurant/i.test(m)));
  assert.ok(errs({ etablissements: ["paris"], rythme: { type: "hebdo", day: "thu" } }).some((m) => /restaurant/i.test(m)));
  assert.ok(errs({ rythme: { type: "hebdo", day: "xyz" } }).length);
  assert.ok(errs({ rythme: { type: "date", date: "15/10" } }).length);
  assert.ok(errs({ rythme: { type: "dates", dates: [] } }).length);
  assert.ok(errs({ rythme: { type: "mensuel", day: "fri", nth: 5 } }).length);
  assert.ok(errs({ rythme: { type: "bihebdo", day: "fri" } }).length);
  assert.ok(errs({ rythme: { type: "hebdo", day: "thu" }, from: "2027-01-10", until: "2027-01-01" }).some((m) => /fin/i.test(m)));
  assert.ok(errs({ rythme: { type: "hebdo", day: "thu" }, start: "25:00" }).length);
  assert.ok(errs({ rythme: { type: "hebdo", day: "thu" }, kind: "autre" }).length);
  assert.ok(errs({ rythme: { type: "hebdo", day: "thu" }, skip: ["demain"] }).length);
  assert.ok(errs({ rythme: { type: "hebdo", day: "thu" }, id: "" }).length);
  assert.deepEqual(errs({ rythme: { type: "texte", recurring: "Régulièrement" }, start: null }), []);
});

test("entrées mal formées : erreurs, jamais d'exception (le build ne doit pas échouer)", () => {
  const bad = [
    { ...karaoke, etablissements: "tous" },
    { ...karaoke, skip: "2026-12-24" },
    { ...karaoke, rythme: null },
    { ...karaoke, rythme: { type: "dates", dates: "2027-01-01" } },
    null,
    "texte",
  ];
  for (const ev of bad) assert.doesNotThrow(() => validateEvent(ev, ALL, { requireImage: false }), JSON.stringify(ev));
  assert.ok(validateEvent({ ...karaoke, etablissements: "tous" }, ALL).length);
  assert.ok(validateEvent({ ...karaoke, skip: "2026-12-24" }, ALL).length);
  const warns = [];
  const kept = sanitizeEvenements({ evenements: [...bad, karaoke] }, ALL, (m) => warns.push(m));
  assert.deepEqual(kept.map((e) => e.id), ["karaoke"]);
  assert.equal(warns.length, bad.length);
  assert.deepEqual(sanitizeEvenements(null, ALL, () => {}), []);
});

test("validateEvent refuse une date impossible (40/13)", async () => {
  const { validateEvent } = await import("../src/assets/js/lib/recurrence.js");
  const base = { id: "x", kind: "evenement", name: "Concert", short: "Concert", etablissements: ["moussy-le-neuf"], image: null, start: "20:00", skip: [] };
  const slugs = ["moussy-le-neuf", "lagny-le-sec", "saint-maximin"];
  const ok = (ev) => validateEvent(ev, slugs, { requireImage: false });
  assert.deepEqual(ok({ ...base, rythme: { type: "date", date: "2026-12-20" } }), []);
  assert.ok(ok({ ...base, rythme: { type: "date", date: "2026-13-40" } }).length > 0);
  assert.ok(ok({ ...base, rythme: { type: "dates", dates: ["2026-12-20", "2026-02-30"] } }).length > 0);
  assert.ok(ok({ ...base, rythme: { type: "hebdo", day: "thu" }, until: "2026-13-01" }).length > 0);
  assert.ok(ok({ ...base, rythme: { type: "hebdo", day: "thu" }, skip: ["2026-12-32"] }).length > 0);
  assert.ok(ok({ ...base, rythme: { type: "bihebdo", day: "thu", anchor: "2026-00-10" } }).length > 0);
});

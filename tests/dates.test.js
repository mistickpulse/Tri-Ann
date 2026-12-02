import { test } from "node:test";
import assert from "node:assert/strict";
import { parisToday, parisNow, addDays, weekdayKey, daysBetween, inWindow } from "../src/assets/js/lib/dates.js";

test("parisToday : minuit à Paris, pas en UTC", () => {
  assert.equal(parisToday(new Date("2026-12-14T23:30:00Z")), "2026-12-15"); // hiver, UTC+1
  assert.equal(parisToday(new Date("2026-07-14T22:30:00Z")), "2026-07-15"); // été, UTC+2
  assert.equal(parisToday(new Date("2026-12-14T22:30:00Z")), "2026-12-14");
});

test("parisNow : jour ISO et minutes", () => {
  assert.deepEqual(parisNow(new Date("2026-12-14T12:05:00Z")), { day: "2026-12-14", minutes: 13 * 60 + 5 });
});

test("addDays traverse changements d'heure et de mois", () => {
  assert.equal(addDays("2026-10-24", 2), "2026-10-26");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("weekdayKey et daysBetween", () => {
  assert.equal(weekdayKey("2026-12-03"), "thu");
  assert.equal(weekdayKey("2026-12-06"), "sun");
  assert.equal(daysBetween("2026-10-15", "2026-10-29"), 14);
  assert.equal(daysBetween("2026-10-29", "2026-10-15"), -14);
});

test("inWindow : bornes incluses, null = ouvert", () => {
  assert.equal(inWindow("2026-12-15", "2026-12-15", null), true);
  assert.equal(inWindow("2026-12-14", "2026-12-15", null), false);
  assert.equal(inWindow("2026-12-20", null, "2026-12-19"), false);
  assert.equal(inWindow("2026-12-19", null, "2026-12-19"), true);
  assert.equal(inWindow("2026-12-19", null, null), true);
});

import { formatTime, isValidDay, imageVersion } from "../src/assets/js/lib/dates.js";

test("formatTime : minuit écrit en toutes lettres", () => {
  assert.equal(formatTime("00:00", "fr"), "minuit");
  assert.equal(formatTime("00:00", "en"), "midnight");
  assert.equal(formatTime("19:00", "fr"), "19h");
  assert.equal(formatTime("19:45", "fr"), "19h45");
  assert.equal(formatTime("19:45", "en"), "19:45");
});

test("isValidDay refuse les dates impossibles", () => {
  assert.equal(isValidDay("2026-12-31"), true);
  assert.equal(isValidDay("2028-02-29"), true);
  assert.equal(isValidDay("2027-02-29"), false);
  assert.equal(isValidDay("2026-13-40"), false);
  assert.equal(isValidDay("2026-04-31"), false);
  assert.equal(isValidDay("40/13/2026"), false);
  assert.equal(isValidDay(""), false);
  assert.equal(isValidDay(null), false);
});

test("imageVersion : même image = même nom, autre image = autre nom", () => {
  assert.equal(imageVersion("AAAA"), imageVersion("AAAA"));
  assert.notEqual(imageVersion("AAAA"), imageVersion("AAAB"));
  assert.match(imageVersion("AAAA"), /^[0-9a-z]{6,}$/);
});

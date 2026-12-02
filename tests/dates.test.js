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

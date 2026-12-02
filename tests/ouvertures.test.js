import { test } from "node:test";
import assert from "node:assert/strict";
import {
  baseHours, weekHours, dayInfo, openingStatus, bannersOn, closureText,
  upcomingExceptions, validateOuvertures, sanitizeOuvertures,
} from "../src/assets/js/lib/ouvertures.js";

const M = "moussy-le-neuf";
const both = [["12:00", "14:00"], ["19:00", "22:00"]];
const week = (open, closed = []) => ({ mon: closed, tue: open, wed: open, thu: open, fri: open, sat: open, sun: closed });
const base = (exceptions = [], habituels = []) => ({
  habituels: [
    { id: "moussy-base", etablissements: [M], from: null, hours: week(both) },
    { id: "lagny-base", etablissements: ["lagny-le-sec"], from: null, hours: week([["11:00", "15:00"]]) },
    ...habituels,
  ],
  exceptions,
});
const exc = (o) => ({ id: o.id || "x", etablissements: [M], message: "", message_en: "", ...o });

test("dayInfo : lundi habituellement fermé", () => {
  const d = dayInfo(base(), M, "2026-12-07");
  assert.deepEqual(d.slots, []);
  assert.equal(d.midi, "ferme");
  assert.equal(d.soir, "ferme");
  assert.deepEqual(d.exceptions, []);
});

test("dayInfo : fermé le soir le 24", () => {
  const e = exc({ from: "2026-12-24", until: "2026-12-24", type: "ferme", service: "soir" });
  const d = dayInfo(base([e]), M, "2026-12-24");
  assert.deepEqual(d.slots, [["12:00", "14:00"]]);
  assert.equal(d.midi, "ouvert");
  assert.equal(d.soir, "ferme");
  assert.deepEqual(d.exceptions, [e]);
  // les autres restaurants ne sont pas touchés
  assert.deepEqual(dayInfo(base([e]), "lagny-le-sec", "2026-12-24").slots, [["11:00", "15:00"]]);
});

test("dayInfo : privatisé le midi", () => {
  const d = dayInfo(base([exc({ from: "2026-12-10", until: "2026-12-10", type: "privatise", service: "midi" })]), M, "2026-12-10");
  assert.equal(d.midi, "privatise");
  assert.equal(d.soir, "ouvert");
  assert.deepEqual(d.slots, [["19:00", "22:00"]]);
});

test("dayInfo : ouverture exceptionnelle un lundi", () => {
  const e = exc({ from: "2026-12-14", until: "2026-12-14", type: "horaires", hours: { midi: null, soir: ["19:00", "21:00"] } });
  const d = dayInfo(base([e]), M, "2026-12-14");
  assert.deepEqual(d.slots, [["19:00", "21:00"]]);
  assert.equal(d.midi, "ferme");
  assert.equal(d.soir, "ouvert");
});

test("dayInfo : horaires sur une période, les jours habituellement fermés restent fermés", () => {
  const e = exc({ from: "2026-12-21", until: "2026-12-27", type: "horaires", hours: { soir: ["18:00", "21:00"] } });
  assert.deepEqual(dayInfo(base([e]), M, "2026-12-22").slots, [["12:00", "14:00"], ["18:00", "21:00"]]); // mardi
  const lundi = dayInfo(base([e]), M, "2026-12-21");
  assert.deepEqual(lundi.slots, []);
  assert.equal(lundi.soir, "ferme");
  assert.deepEqual(dayInfo(base([e]), M, "2026-12-27").slots, []); // dimanche
});

test("dayInfo : la dernière exception l'emporte", () => {
  const a = exc({ id: "a", from: "2026-12-10", until: "2026-12-10", type: "ferme", service: "journee" });
  const b = exc({ id: "b", from: "2026-12-10", until: "2026-12-10", type: "horaires", hours: { soir: ["18:00", "20:00"] } });
  const d = dayInfo(base([a, b]), M, "2026-12-10");
  assert.deepEqual(d.slots, [["18:00", "20:00"]]);
  assert.equal(d.midi, "ferme");
});

test("période à cheval sur un changement d'horaires", () => {
  const ete = { id: "moussy-hiver", etablissements: [M], from: "2026-12-26", hours: { ...week([["12:00", "14:00"], ["19:00", "23:00"]]), sat: [] } };
  const e = exc({ from: "2026-12-24", until: "2026-12-27", type: "horaires", hours: { midi: ["11:30", "15:00"] } });
  const data = base([e], [ete]);
  assert.deepEqual(baseHours(data, M, "2026-12-25"), both);
  assert.deepEqual(baseHours(data, M, "2026-12-29"), [["12:00", "14:00"], ["19:00", "23:00"]]);
  assert.deepEqual(dayInfo(data, M, "2026-12-24").slots, [["11:30", "15:00"], ["19:00", "22:00"]]); // jeudi, ancienne base
  assert.deepEqual(dayInfo(data, M, "2026-12-25").slots, [["11:30", "15:00"], ["19:00", "22:00"]]); // vendredi, ancienne base
  const sam = dayInfo(data, M, "2026-12-26"); // samedi, nouvelle base : samedi fermé (une période n'ouvre pas un jour fermé)
  assert.deepEqual(sam.slots, []);
  assert.equal(sam.soir, "ferme");
  assert.deepEqual(dayInfo(data, M, "2026-12-27").slots, []); // dimanche, fermé d'habitude
  assert.deepEqual(dayInfo(data, M, "2026-12-29").slots, [["12:00", "14:00"], ["19:00", "23:00"]]); // après la période
});

test("weekHours : horaires habituels en vigueur, jour par jour", () => {
  const ete = { id: "moussy-hiver", etablissements: [M], from: "2026-12-26", hours: { ...week(both), sat: [] } };
  assert.deepEqual(weekHours(base([], [ete]), M, "2026-12-02"), week(both));
  assert.deepEqual(weekHours(base([], [ete]), M, "2026-12-26").sat, []);
  assert.deepEqual(weekHours(base(), "inconnu", "2026-12-02").tue, []);
});

test("openingStatus : ouvert, fermé entre deux services, congés", () => {
  assert.deepEqual(openingStatus(base(), M, { day: "2026-12-08", minutes: 13 * 60 }), { open: true, closesAt: "14:00" });
  assert.deepEqual(openingStatus(base(), M, { day: "2026-12-08", minutes: 15 * 60 }), { open: false, opensAt: { day: "2026-12-08", time: "19:00" } });
  assert.deepEqual(openingStatus(base(), M, { day: "2026-12-08", minutes: 14 * 60 }), { open: false, opensAt: { day: "2026-12-08", time: "19:00" } });
  const conges = exc({ from: "2026-12-13", until: "2026-12-15", type: "ferme", service: "journee" });
  assert.deepEqual(openingStatus(base([conges]), M, { day: "2026-12-12", minutes: 23 * 60 }), { open: false, opensAt: { day: "2026-12-16", time: "12:00" } });
  const longues = exc({ from: "2026-12-08", until: "2027-02-01", type: "ferme", service: "journee" });
  assert.deepEqual(openingStatus(base([longues]), M, { day: "2026-12-08", minutes: 600 }), { open: false });
});

test("bannersOn : 15 jours avant, jusqu'à la fin incluse, jamais pour une privatisation", () => {
  const f = exc({ id: "conges", from: "2026-12-22", until: "2026-12-28", type: "ferme", service: "journee" });
  const p = exc({ id: "privat", from: "2026-12-22", until: "2026-12-22", type: "privatise", service: "journee" });
  const h = exc({ id: "horaires", from: "2026-12-22", until: "2026-12-22", type: "horaires", hours: { midi: null } });
  const data = base([f, p, h]);
  assert.deepEqual(bannersOn(data, "2026-12-06"), []);
  assert.deepEqual(bannersOn(data, "2026-12-07").map((b) => b.id), ["conges"]);
  assert.deepEqual(bannersOn(data, "2026-12-28").map((b) => b.id), ["conges"]);
  assert.deepEqual(bannersOn(data, "2026-12-29"), []);
  const [b] = bannersOn(data, "2026-12-07");
  assert.equal(b.showFrom, "2026-12-07");
  assert.equal(b.until, "2026-12-28");
  assert.deepEqual(b.etablissements, [M]);
  assert.match(b.message, /^Fermé du mardi 22 au lundi 28 décembre, réouverture le mardi 29 décembre$/);
  assert.match(b.message_en, /^Closed from Tuesday 22 to Monday 28 December/);
});

test("bannersOn : message saisi conservé, EN généré s'il manque", () => {
  const f = exc({ from: "2026-12-24", until: "2026-12-24", type: "ferme", service: "journee", message: "Joyeux Noël !" });
  const [b] = bannersOn(base([f]), "2026-12-20");
  assert.equal(b.message, "Joyeux Noël !");
  assert.equal(b.message_en, "Closed on Thursday 24 December");
});

test("closureText : un jour, un service, une période", () => {
  const data = base();
  const jour = exc({ from: "2026-12-24", until: "2026-12-24", type: "ferme", service: "journee" });
  const soir = { ...jour, service: "soir" };
  const midi = { ...jour, service: "midi" };
  const conges = exc({ from: "2026-12-21", until: "2026-12-27", type: "ferme", service: "journee" });
  assert.equal(closureText(jour, data, "fr"), "Fermé le jeudi 24 décembre");
  assert.equal(closureText(soir, data, "fr"), "Fermé le soir le jeudi 24 décembre");
  assert.equal(closureText(midi, data, "fr"), "Fermé le midi le jeudi 24 décembre");
  assert.equal(closureText(conges, data, "fr"), "Fermé du lundi 21 au dimanche 27 décembre, réouverture le mardi 29 décembre");
  assert.equal(closureText(jour, data, "en"), "Closed on Thursday 24 December");
  assert.equal(closureText(soir, data, "en"), "Closed in the evening on Thursday 24 December");
  assert.equal(closureText(conges, data, "en"), "Closed from Monday 21 to Sunday 27 December, reopening on Tuesday 29 December");
  const nouvelAn = exc({ from: "2026-12-29", until: "2027-01-01", type: "ferme", service: "journee" });
  assert.equal(closureText(nouvelAn, data, "fr"), "Fermé du mardi 29 décembre au vendredi 1er janvier, réouverture le samedi 2 janvier");
  assert.equal(closureText(nouvelAn, data, "en"), "Closed from Tuesday 29 December to Friday 1 January, reopening on Saturday 2 January");
});

test("upcomingExceptions : à venir ou en cours, triées, pour ce restaurant", () => {
  const a = exc({ id: "a", from: "2026-12-24", until: "2026-12-24", type: "ferme", service: "soir" });
  const b = exc({ id: "b", from: "2026-11-30", until: "2026-12-03", type: "ferme", service: "journee" });
  const c = exc({ id: "c", from: "2026-11-01", until: "2026-11-01", type: "ferme", service: "journee" });
  const d = exc({ id: "d", etablissements: ["lagny-le-sec"], from: "2026-12-10", until: "2026-12-10", type: "ferme", service: "journee" });
  const t = exc({ id: "t", etablissements: ["tous"], from: "2026-12-31", until: "2026-12-31", type: "ferme", service: "soir" });
  assert.deepEqual(upcomingExceptions(base([a, b, c, d, t]), M, "2026-12-02").map((e) => e.id), ["b", "a", "t"]);
});

test("validateOuvertures : données correctes", () => {
  const e = exc({ from: "2026-12-14", until: "2026-12-14", type: "horaires", hours: { midi: null, soir: ["19:00", "21:00"] } });
  assert.deepEqual(validateOuvertures(base([e])), []);
});

test("validateOuvertures : heure, ordre des dates, restaurant, type", () => {
  const errs = validateOuvertures(base([
    exc({ id: "h", from: "2026-12-14", until: "2026-12-14", type: "horaires", hours: { soir: ["19:00", "25:00"] } }),
    exc({ id: "d", from: "2026-12-20", until: "2026-12-19", type: "ferme", service: "journee" }),
    exc({ id: "r", etablissements: [], from: "2026-12-20", until: "2026-12-20", type: "ferme", service: "journee" }),
    exc({ id: "t", from: "2026-12-20", until: "2026-12-20", type: "autre" }),
    exc({ id: "s", from: "2026-12-20", until: "2026-12-20", type: "horaires", hours: { soir: ["21:00", "19:00"] } }),
  ]));
  assert.equal(errs.length, 5, errs.join("\n"));
  assert.match(errs[0], /25:00/);
  assert.match(errs[1], /fin/i);
  assert.match(errs[2], /restaurant/i);
  assert.match(errs[3], /type/i);
  assert.match(errs[4], /21:00/);
  assert.deepEqual(validateOuvertures(null).length, 1);
});

test("sanitizeOuvertures : écarte les entrées invalides avec un avertissement", () => {
  const ok = exc({ id: "ok", from: "2026-12-24", until: "2026-12-24", type: "ferme", service: "soir" });
  const ko = exc({ id: "ko", from: "2026-12-24", until: "2026-12-20", type: "ferme", service: "soir" });
  const warns = [];
  const clean = sanitizeOuvertures(base([ok, ko]), (m) => warns.push(m));
  assert.deepEqual(clean.exceptions.map((e) => e.id), ["ok"]);
  assert.equal(clean.habituels.length, 2);
  assert.equal(warns.length, 1);
  assert.deepEqual(sanitizeOuvertures(undefined, () => {}), { habituels: [], exceptions: [] });
});

test("fermeture à minuit : 00:00 en fin de créneau accepté et compris par openingStatus", () => {
  const tard = { id: "moussy-tard", etablissements: [M], from: "2026-12-01", hours: week([["12:00", "14:00"], ["19:00", "00:00"]]) };
  const data = base([], [tard]);
  assert.deepEqual(validateOuvertures(data), []);
  assert.deepEqual(dayInfo(data, M, "2026-12-08").slots, [["12:00", "14:00"], ["19:00", "00:00"]]);
  assert.equal(dayInfo(data, M, "2026-12-08").soir, "ouvert");
  assert.deepEqual(openingStatus(data, M, { day: "2026-12-08", minutes: 23 * 60 + 30 }), { open: true, closesAt: "00:00" });
  assert.deepEqual(openingStatus(data, M, { day: "2026-12-08", minutes: 20 * 60 }), { open: true, closesAt: "00:00" });
  // samedi 23h59 ouvert, dimanche 0h fermé jusqu'au mardi midi
  assert.deepEqual(openingStatus(data, M, { day: "2026-12-12", minutes: 23 * 60 + 59 }), { open: true, closesAt: "00:00" });
  assert.deepEqual(openingStatus(data, M, { day: "2026-12-13", minutes: 0 }), { open: false, opensAt: { day: "2026-12-15", time: "12:00" } });
  // exception « horaires » jusqu'à minuit le soir
  const nouvelAn = exc({ from: "2026-12-31", until: "2026-12-31", type: "horaires", hours: { soir: ["19:00", "00:00"] } });
  assert.deepEqual(validateOuvertures(base([nouvelAn])), []);
  assert.deepEqual(openingStatus(base([nouvelAn]), M, { day: "2026-12-31", minutes: 23 * 60 }), { open: true, closesAt: "00:00" });
  // minuit en début de créneau reste refusé (fin avant début)
  const bad = exc({ id: "minuit", from: "2026-12-31", until: "2026-12-31", type: "horaires", hours: { soir: ["00:00", "19:00"] } });
  assert.equal(validateOuvertures(base([bad])).length, 1);
});

test("bandeau d'une fermeture de tous les restaurants : date de réouverture", () => {
  const f = { id: "noel", etablissements: ["tous"], from: "2026-12-22", until: "2026-12-28", type: "ferme", service: "journee", message: "", message_en: "" };
  const reouverture = /, réouverture le mardi 29 décembre$/;
  assert.match(bannersOn(base([f]), "2026-12-10")[0].message, reouverture);
  // horaires habituels communs aux 3 restaurants (« tous »)
  const commun = { habituels: [{ id: "base", etablissements: ["tous"], from: null, hours: week(both) }], exceptions: [f] };
  assert.match(bannersOn(commun, "2026-12-10")[0].message, reouverture);
  assert.match(bannersOn(commun, "2026-12-10")[0].message_en, /, reopening on Tuesday 29 December$/);
  // les 3 restaurants cochés un par un
  const trois = { ...f, etablissements: ["moussy-le-neuf", "lagny-le-sec", "saint-maximin"] };
  assert.match(closureText(trois, commun, "fr"), reouverture);
});

test("validateOuvertures : créneau saisi dans le mauvais service", () => {
  const errs = validateOuvertures(base([
    exc({ id: "m", from: "2026-12-14", until: "2026-12-14", type: "horaires", hours: { midi: ["19:00", "21:00"] } }),
    exc({ id: "s", from: "2026-12-14", until: "2026-12-14", type: "horaires", hours: { soir: ["12:00", "14:00"] } }),
  ]));
  assert.equal(errs.length, 2, errs.join("\n"));
  assert.match(errs[0], /midi/i);
  assert.match(errs[1], /soir/i);
});

test("validateOuvertures : restaurant inconnu refusé", () => {
  const errs = validateOuvertures(base(
    [exc({ id: "e", etablissements: ["moussy"], from: "2026-12-14", until: "2026-12-14", type: "ferme", service: "journee" })],
    [{ id: "h", etablissements: ["paris"], from: null, hours: week(both) }],
  ));
  assert.equal(errs.length, 2, errs.join("\n"));
  assert.match(errs[0], /paris/);
  assert.match(errs[1], /moussy/);
  const tous = exc({ etablissements: ["tous"], from: "2026-12-14", until: "2026-12-14", type: "ferme", service: "journee" });
  assert.deepEqual(validateOuvertures(base([tous])), []);
  // liste des restaurants fournie par l'appelant
  assert.equal(validateOuvertures(base([tous]), { restaurants: [M] }).length, 1, "lagny-le-sec inconnu si la liste ne le contient pas");
});

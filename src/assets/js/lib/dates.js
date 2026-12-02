// Dates « jour » (YYYY-MM-DD) en heure de Paris, partagées par le build, le site, l'espace équipe et les tests.
// Toute l'arithmétique se fait en UTC pur : jamais d'heure locale, donc pas de piège au changement d'heure.

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const PARIS = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

const toUtc = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);

export function parisNow(now = new Date()) {
  const p = Object.fromEntries(PARIS.formatToParts(now).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

export const parisToday = (now = new Date()) => parisNow(now).day;

export const addDays = (iso, n) => fromUtc(toUtc(iso) + n * 86400000);

export const weekdayKey = (iso) => DAY_KEYS[new Date(toUtc(iso)).getUTCDay()];

export const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);

export const inWindow = (iso, from, until) => (!from || iso >= from) && (!until || iso <= until);

// Éléments datés (spéciales, bandeaux, exceptions…) : masqués hors de leur fenêtre [data-from, data-until]
export function applyDateWindows(root, today) {
  root.querySelectorAll("[data-from],[data-until]").forEach((el) => {
    el.hidden = !inWindow(today, el.dataset.from || null, el.dataset.until || null);
  });
}

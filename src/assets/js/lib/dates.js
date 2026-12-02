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

// Vraie date du calendrier au format YYYY-MM-DD (refuse 2026-13-40, 2027-02-29…)
export function isValidDay(iso) {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

// Heure affichée : "19h", "19h45", "minuit" (FR) ; "19:45", "midnight" (EN)
export function formatTime(t, lang = "fr") {
  if (t === "00:00" || t === "24:00") return lang === "en" ? "midnight" : "minuit";
  return lang === "en" ? t : t.replace(":00", "h").replace(":", "h");
}

// Empreinte courte d'une image (base64) pour son nom de fichier : une nouvelle photo a toujours
// un nouveau nom, donc jamais l'ancienne restée dans le cache du navigateur ou de GitHub Pages.
export function imageVersion(base64) {
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ base64.length;
  for (let i = 0; i < base64.length; i++) {
    const c = base64.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
  }
  return (h1 >>> 0).toString(36).padStart(7, "0") + (h2 >>> 0).toString(36).padStart(7, "0").slice(0, 3);
}

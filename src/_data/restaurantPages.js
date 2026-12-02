import { readFileSync } from "node:fs";
import { weekHours, sanitizeOuvertures } from "../assets/js/lib/ouvertures.js";
import { parisToday } from "../assets/js/lib/dates.js";

// Une page par restaurant et par langue (horaires habituels en vigueur le jour du build, comme eleventyComputed.js)
export default function () {
  const restaurants = JSON.parse(readFileSync("src/_data/restaurants.json", "utf8"));
  const ouvertures = sanitizeOuvertures(JSON.parse(readFileSync("src/_data/ouvertures.json", "utf8")), () => {});
  const { langs } = JSON.parse(readFileSync("src/_data/site.json", "utf8"));
  const today = parisToday();
  return langs.flatMap((lang) => restaurants.map((resto) => ({ lang, resto: { ...resto, hours: weekHours(ouvertures, resto.slug, today) } })));
}

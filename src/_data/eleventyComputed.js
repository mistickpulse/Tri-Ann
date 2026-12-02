import { weekHours, sanitizeOuvertures } from "../assets/js/lib/ouvertures.js";
import { parisToday } from "../assets/js/lib/dates.js";

// restaurants[].hours : horaires habituels en vigueur le jour du build (src/_data/ouvertures.json).
// Les entrées invalides sont signalées une seule fois par eleventy.config.js ; ici elles sont ignorées en silence.
const silent = () => {};
export default {
  restaurants: (d) => {
    const data = sanitizeOuvertures(d.ouvertures, silent);
    const today = parisToday();
    return (d.restaurants || []).map((r) => ({ ...r, hours: weekHours(data, r.slug, today) }));
  },
};

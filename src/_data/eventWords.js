// Mots des avis Google liés aux événements (champ « avis » de src/_data/evenements.json, ex. « karaok »),
// en minuscules sans accents. Lu par eleventy.config.js et par les scripts d'avis (fetch-reviews, chercher-avis).
import { readFileSync } from "node:fs";

export const plain = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const FILE = new URL("./evenements.json", import.meta.url);

// Événements qui ont un mot d'avis (les désactivés compris : leurs avis restent reconnus)
export function eventsWithWords() {
  try {
    const { evenements = [] } = JSON.parse(readFileSync(FILE, "utf8"));
    return evenements.filter((e) => e && typeof e.avis === "string" && e.avis.trim());
  } catch (err) {
    console.warn(`[evenements.json] illisible : ${err.message}`);
    return [];
  }
}

export default function readEventWords() {
  return [...new Set(eventsWithWords().map((e) => plain(e.avis.trim())))];
}

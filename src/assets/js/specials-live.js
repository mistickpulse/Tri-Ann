// Spéciales du moment : le HTML montre l'état du jour du build ; ici on corrige selon le jour à Paris
// (une spéciale « à partir de demain » apparaît demain sans attendre une reconstruction du site).
import { applyDateWindows, inWindow, parisToday } from "./lib/dates.js";

const today = parisToday();

// Accueil et pages restaurant : cartes datées, et message « pas de spéciale » si le bloc devient vide
document.querySelectorAll("[data-specials-block]").forEach((block) => {
  applyDateWindows(block, today);
  const empty = block.querySelector("[data-no-specials]");
  if (empty) empty.hidden = !!block.querySelector(".special-card:not([hidden])");
});

// Carte : les filtres de menu.js décident de l'affichage ; on marque seulement les plats hors dates
const dishes = document.querySelectorAll("[data-special-section] .dish[data-from], [data-special-section] .dish[data-until]");
if (dishes.length) {
  dishes.forEach((li) => {
    li.toggleAttribute("data-date-off", !inWindow(today, li.dataset.from || null, li.dataset.until || null));
  });
  document.dispatchEvent(new CustomEvent("specials:dates"));
}

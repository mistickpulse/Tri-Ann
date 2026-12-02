import { existsSync, readFileSync } from "node:fs";

// Jeton GitHub de l'espace équipe (bouton « Publier » des Spéciales, Événements, Ouvertures).
// Jamais dans le dépôt (public) et seulement dans la page chiffrée (/admin/) :
// secret GitHub ADMIN_GITHUB_TOKEN en ligne, fichier prive/github.json en local ({ "token": "github_pat_…" }).
// Sans jeton (ou sur localhost), l'espace équipe est en mode essai : rien n'est envoyé à GitHub.
export default function () {
  let token = process.env.ADMIN_GITHUB_TOKEN || null;
  if (!token && existsSync("prive/github.json")) {
    try { token = JSON.parse(readFileSync("prive/github.json", "utf8")).token || null; } catch { console.log("Espace équipe : prive/github.json illisible, mode essai."); }
  }
  return { token: token || null, repo: "mistickpulse/Tri-Ann", branch: "main" };
}

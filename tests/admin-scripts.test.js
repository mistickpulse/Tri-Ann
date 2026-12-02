// L'espace équipe est fait de scripts écrits dans des gabarits (src/_includes/admin-*.njk, src/admin/outil.njk) :
// une faute de syntaxe y bloque tout un onglet (« Chargement... » sans fin). On construit le site dans un dossier
// temporaire et on vérifie chaque script de /admin/ avec `node --check` : la mise en ligne s'arrête avant de publier.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

test("chaque script de l'espace équipe est sans faute de syntaxe", () => {
  const dir = mkdtempSync(join(tmpdir(), "tri-ann-admin-"));
  try {
    const out = join(dir, "site");
    execFileSync(process.execPath, [join(root, "node_modules/@11ty/eleventy/cmd.cjs"), "--quiet", `--output=${out}`], {
      cwd: root,
      stdio: "pipe",
      env: { ...process.env, ADMIN_CODE: "" },
    });
    const pages = readdirSync(join(out, "admin")).filter((f) => f.endsWith(".html"));
    assert.ok(pages.length, "aucune page /admin/ construite");
    let checked = 0;
    for (const page of pages) {
      const html = readFileSync(join(out, "admin", page), "utf8");
      let i = 0;
      for (const [, attrs, code] of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)) {
        if (/json/.test(attrs) || !code.trim()) continue;
        const file = join(dir, `${page}-${i++}.mjs`);
        writeFileSync(file, code);
        const r = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
        assert.equal(r.status, 0, `${page}, script n° ${i} :\n${r.stderr}`);
        checked++;
      }
    }
    assert.ok(checked >= 5, `seulement ${checked} scripts vérifiés`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

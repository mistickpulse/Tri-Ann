import { test } from "node:test";
import assert from "node:assert/strict";
import { createGithubClient, createTrialClient, userMessage, toBase64, fromBase64 } from "../src/assets/js/lib/github.js";

const REPO = "mistickpulse/Tri-Ann";
const BASE = `https://api.github.com/repos/${REPO}`;

// Faux GitHub en mémoire : une branche main, des fichiers par commit, journal des appels.
function fakeGithub({ files = {}, conflicts = 0, status = null, expiry = null, refError = null } = {}) {
  const commits = { c0: { files: { ...files }, parents: [] } };
  const trees = {}, blobs = {};
  let head = "c0", n = 0, left = conflicts;
  const calls = [];
  const res = (body, code = 200) => new Response(JSON.stringify(body), {
    status: code, headers: { "content-type": "application/json", ...(expiry ? { "github-authentication-token-expiration": expiry } : {}) },
  });
  const fetch = async (url, opts = {}) => {
    const method = opts.method || "GET";
    const body = opts.body ? JSON.parse(opts.body) : null;
    calls.push({ method, url, body, headers: opts.headers });
    if (status) return res({ message: "nope" }, status);
    const path = url.replace(BASE, "");
    let m;
    if (method === "GET" && (m = path.match(/^\/contents\/(.+)\?ref=(.+)$/))) {
      const file = decodeURIComponent(m[1]), ref = decodeURIComponent(m[2]);
      const at = commits[ref === "main" ? head : ref];
      if (!at || !(file in at.files)) return res({ message: "Not Found" }, 404);
      const b64 = Buffer.from(at.files[file], "utf8").toString("base64").replace(/(.{60})/g, "$1\n");
      return res({ content: b64, encoding: "base64", sha: "s-" + file });
    }
    if (method === "GET" && path === "/git/ref/heads/main") return res({ object: { sha: head } });
    if (method === "GET" && (m = path.match(/^\/git\/commits\/(.+)$/))) return res({ sha: m[1], tree: { sha: "t-" + m[1] } });
    if (method === "POST" && path === "/git/blobs") { const sha = "b" + ++n; blobs[sha] = body; return res({ sha }, 201); }
    if (method === "POST" && path === "/git/trees") { const sha = "t" + ++n; trees[sha] = body; return res({ sha }, 201); }
    if (method === "POST" && path === "/git/commits") {
      const sha = "c" + ++n;
      const base = commits[body.parents[0]].files;
      const out = { ...base };
      for (const e of trees[body.tree].tree) {
        if (e.sha === null) delete out[e.path]; // suppression (API GitHub : sha null)
        else out[e.path] = Buffer.from(blobs[e.sha].content, "base64").toString("utf8");
      }
      commits[sha] = { files: out, parents: body.parents, message: body.message };
      return res({ sha }, 201);
    }
    if (method === "PATCH" && path === "/git/refs/heads/main") {
      if (refError) return res({ message: refError }, 422);
      if (left > 0) {
        left--;
        // Quelqu'un d'autre a publié entre-temps
        const other = "c" + ++n;
        const prev = commits[head].files;
        commits[other] = { files: { ...prev, "src/_data/autre.json": '{"x":1}\n', "src/_data/liste.json": JSON.stringify({ items: [...JSON.parse(prev["src/_data/liste.json"]).items, "autre"] }) }, parents: [head] };
        head = other;
        return res({ message: "Update is not a fast forward" }, 422);
      }
      if (body.force) throw new Error("force interdit");
      if (commits[body.sha].parents[0] !== head) return res({ message: "Update is not a fast forward" }, 422);
      head = body.sha;
      return res({ object: { sha: head } });
    }
    return res({ message: "route inconnue " + method + " " + path }, 500);
  };
  return { fetch, calls, get head() { return head; }, commits, filesAtHead: () => commits[head].files };
}

test("base64 UTF-8 aller-retour (accents, emoji, gros texte)", () => {
  const s = "Crêpe « Hélène » 🍓 " + "é".repeat(100000);
  assert.equal(fromBase64(toBase64(s)), s);
  assert.equal(toBase64("é"), Buffer.from("é").toString("base64"));
});

test("readJson décode un contenu base64 avec accents et renvoie le sha", async () => {
  const gh = fakeGithub({ files: { "src/_data/specialites.json": JSON.stringify({ nom: "Crêpe Hélène — spéciale « maison »" }) } });
  const client = createGithubClient({ token: "t", repo: REPO, branch: "main", fetch: gh.fetch });
  const { data, sha } = await client.readJson("src/_data/specialites.json");
  assert.deepEqual(data, { nom: "Crêpe Hélène — spéciale « maison »" });
  assert.equal(sha, "s-src/_data/specialites.json");
  const call = gh.calls[0];
  assert.equal(call.headers.Authorization, "Bearer t");
  assert.match(call.url, /\?ref=main$/);
});

test("readJson d'un fichier absent renvoie data null", async () => {
  const gh = fakeGithub();
  const client = createGithubClient({ token: "t", repo: REPO, branch: "main", fetch: gh.fetch });
  assert.deepEqual(await client.readJson("src/_data/rien.json"), { data: null, sha: null });
});

test("publish : un blob par fichier, un seul commit avec parents [sha courant], ref sans force", async () => {
  const gh = fakeGithub({ files: { "src/_data/liste.json": JSON.stringify({ items: ["a"] }) } });
  const client = createGithubClient({ token: "t", repo: REPO, branch: "main", fetch: gh.fetch });
  const out = await client.publish("Spéciale : la Potimarron (Moussy-le-Neuf)", async (read) => {
    const liste = await read("src/_data/liste.json");
    return [
      { path: "src/_data/liste.json", json: { items: [...liste.items, "b"] } },
      { path: "src/assets/img/speciales/x.jpg", base64: Buffer.from("JPEG").toString("base64") },
    ];
  });
  const blobs = gh.calls.filter((c) => c.method === "POST" && c.url.endsWith("/git/blobs"));
  const commits = gh.calls.filter((c) => c.method === "POST" && c.url.endsWith("/git/commits"));
  const trees = gh.calls.filter((c) => c.method === "POST" && c.url.endsWith("/git/trees"));
  assert.equal(blobs.length, 2);
  assert.equal(commits.length, 1);
  assert.deepEqual(commits[0].body.parents, ["c0"]);
  assert.equal(commits[0].body.message, "Spéciale : la Potimarron (Moussy-le-Neuf)");
  assert.equal(trees[0].body.base_tree, "t-c0");
  assert.equal(out.commit, gh.head);
  // JSON indenté avec retour à la ligne final
  assert.equal(gh.filesAtHead()["src/_data/liste.json"], JSON.stringify({ items: ["a", "b"] }, null, 2) + "\n");
  assert.equal(gh.filesAtHead()["src/assets/img/speciales/x.jpg"], "JPEG");
  const patch = gh.calls.find((c) => c.method === "PATCH");
  assert.equal(patch.body.force, false);
});

test("publish réessaie sur conflit en rejouant l'opération sur l'état frais", async () => {
  const gh = fakeGithub({ files: { "src/_data/liste.json": JSON.stringify({ items: ["a"] }) }, conflicts: 1 });
  const client = createGithubClient({ token: "t", repo: REPO, branch: "main", fetch: gh.fetch, retryDelays: [0, 0] });
  const seen = [];
  await client.publish("Test", async (read) => {
    const liste = await read("src/_data/liste.json");
    seen.push(liste.items.join(","));
    return [{ path: "src/_data/liste.json", json: { items: [...liste.items, "moi"] } }];
  });
  assert.deepEqual(seen, ["a", "a,autre"]);
  const final = gh.filesAtHead();
  assert.deepEqual(JSON.parse(final["src/_data/liste.json"]).items, ["a", "autre", "moi"]); // rien d'écrasé
  assert.ok(final["src/_data/autre.json"]);
  const commits = gh.calls.filter((c) => c.method === "POST" && c.url.endsWith("/git/commits"));
  assert.notDeepEqual(commits[1].body.parents, commits[0].body.parents);
});

test("publish abandonne après 3 conflits avec un message lisible", async () => {
  const gh = fakeGithub({ files: { "src/_data/liste.json": JSON.stringify({ items: [] }) }, conflicts: 5 });
  const client = createGithubClient({ token: "t", repo: REPO, branch: "main", fetch: gh.fetch, retryDelays: [0, 0] });
  let builds = 0;
  await assert.rejects(
    client.publish("Test", async () => { builds++; return [{ path: "src/_data/liste.json", json: { items: [] } }]; }),
    (e) => e.message === "conflit" && /même temps/.test(e.userMessage),
  );
  assert.equal(builds, 3);
});

test("401 → message sur le jeton ; réseau → pas de connexion", async () => {
  const gh = fakeGithub({ status: 401 });
  const client = createGithubClient({ token: "t", repo: REPO, branch: "main", fetch: gh.fetch });
  await assert.rejects(client.readJson("x.json"), (e) => e.status === 401 && e.userMessage === "Le jeton GitHub n'est plus valide : prévenir l'administrateur du site.");
  const offline = createGithubClient({ token: "t", repo: REPO, branch: "main", fetch: async () => { throw new TypeError("Failed to fetch"); } });
  await assert.rejects(offline.readJson("x.json"), (e) => e.userMessage === "Pas de connexion, réessaie.");
  assert.equal(userMessage(new Error("boum")), "Échec de la publication, réessaie. (boum)");
  assert.equal(userMessage(Object.assign(new Error("x"), { userMessage: "Lisible" })), "Lisible");
});

test("publish refuse un fichier sans contenu et un JSON vide de build", async () => {
  const gh = fakeGithub();
  const client = createGithubClient({ token: "t", repo: REPO, branch: "main", fetch: gh.fetch });
  await assert.rejects(client.publish("x", async () => []), /aucun fichier/i);
  await assert.rejects(client.publish("x", async () => [{ path: "a.json" }]), /a\.json/);
  assert.equal(gh.calls.filter((c) => c.method !== "GET").length, 0);
});

test("tokenExpiry lit l'en-tête de la dernière réponse", async () => {
  const gh = fakeGithub({ files: { "a.json": "{}" }, expiry: "2027-03-01 10:00:00 UTC" });
  const client = createGithubClient({ token: "t", repo: REPO, branch: "main", fetch: gh.fetch });
  assert.equal(client.tokenExpiry, null);
  await client.readJson("a.json");
  assert.equal(client.tokenExpiry, "2027-03-01 10:00:00 UTC");
});

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), raw: m };
}

test("createTrialClient ne touche jamais fetch, lit la graine puis ce qui a été publié", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error("fetch appelé en mode essai"); };
  try {
    const storage = memoryStorage();
    const seed = { "src/_data/liste.json": { items: ["a"] } };
    const client = createTrialClient({ seed, storage });
    assert.equal(client.mode, "essai");
    const first = await client.readJson("src/_data/liste.json");
    assert.deepEqual(first.data, { items: ["a"] });
    first.data.items.push("muté"); // pas d'effet sur la graine
    assert.deepEqual(seed["src/_data/liste.json"].items, ["a"]);
    const out = await client.publish("Essai", async (read) => {
      const liste = await read("src/_data/liste.json");
      return [
        { path: "src/_data/liste.json", json: { items: [...liste.items, "b"] } },
        { path: "src/assets/img/x.jpg", base64: "QUJD" },
      ];
    });
    assert.ok(out.commit);
    assert.deepEqual((await client.readJson("src/_data/liste.json")).data, { items: ["a", "b"] });
    // Persisté dans localStorage (clé triann-essai), relu par un nouveau client
    const saved = JSON.parse(storage.getItem("triann-essai"));
    assert.deepEqual(saved.files["src/_data/liste.json"], { items: ["a", "b"] });
    assert.equal(saved.journal[0].message, "Essai");
    assert.deepEqual(saved.journal[0].files.map((f) => f.path), ["src/_data/liste.json", "src/assets/img/x.jpg"]);
    const again = createTrialClient({ seed, storage });
    assert.deepEqual((await again.readJson("src/_data/liste.json")).data, { items: ["a", "b"] });
    assert.deepEqual(await again.readJson("absent.json"), { data: null, sha: null });
    assert.equal(again.tokenExpiry, null);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("422 autre qu'un conflit (branche protégée) : pas de rejeu, message avec le détail GitHub", async () => {
  const gh = fakeGithub({ files: { "a.json": "{}" }, refError: "Protected branch update failed for refs/heads/main." });
  const client = createGithubClient({ token: "t", repo: REPO, branch: "main", fetch: gh.fetch, retryDelays: [0, 0] });
  let builds = 0;
  await assert.rejects(
    client.publish("x", async () => { builds++; return [{ path: "a.json", json: {} }]; }),
    (e) => e.status === 422 && /Protected branch/.test(e.userMessage) && !/même temps/.test(e.userMessage),
  );
  assert.equal(builds, 1);
});

test("pause entre deux essais après un conflit", async () => {
  const gh = fakeGithub({ files: { "src/_data/liste.json": JSON.stringify({ items: [] }) }, conflicts: 2 });
  const waits = [];
  const client = createGithubClient({ token: "t", repo: REPO, branch: "main", fetch: gh.fetch, retryDelays: [5, 10], sleep: async (ms) => waits.push(ms) });
  await client.publish("x", async (read) => [{ path: "src/_data/liste.json", json: await read("src/_data/liste.json") }]);
  assert.deepEqual(waits, [5, 10]);
});

test("publish : supprimer un fichier (sha null dans l'arbre, aucun blob)", async () => {
  const gh = fakeGithub({ files: { "src/_data/liste.json": JSON.stringify({ items: ["a"] }), "src/assets/img/speciales/old.jpg": "JPEG" } });
  const client = createGithubClient({ token: "t", repo: REPO, branch: "main", fetch: gh.fetch });
  await client.publish("Spéciale supprimée", async () => [
    { path: "src/_data/liste.json", json: { items: [] } },
    { path: "src/assets/img/speciales/old.jpg", delete: true },
  ]);
  const blobs = gh.calls.filter((c) => c.method === "POST" && c.url.endsWith("/git/blobs"));
  assert.equal(blobs.length, 1, "pas de blob pour un fichier supprimé");
  const tree = gh.calls.find((c) => c.method === "POST" && c.url.endsWith("/git/trees")).body.tree;
  assert.deepEqual(tree.find((e) => e.path.endsWith("old.jpg")), { path: "src/assets/img/speciales/old.jpg", mode: "100644", type: "blob", sha: null });
  assert.equal("src/assets/img/speciales/old.jpg" in gh.filesAtHead(), false);
});

test("createTrialClient note une suppression au journal", async () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const client = createTrialClient({ seed: { "a.json": { x: 1 } }, storage });
  await client.publish("Suppr", async () => [{ path: "a.json", json: { x: 2 } }, { path: "img/old.jpg", delete: true }]);
  const st = JSON.parse(store.get([...store.keys()][0]));
  assert.deepEqual(st.journal[0].files.find((f) => f.path === "img/old.jpg"), { path: "img/old.jpg", deleted: true });
});

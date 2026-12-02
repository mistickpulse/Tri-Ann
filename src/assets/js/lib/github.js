// Client GitHub de l'espace équipe : lit les fichiers JSON du dépôt et publie un commit multi-fichiers
// (Git Data API) sur la branche. Le jeton n'existe que dans la page chiffrée (/admin/).
// createTrialClient : même interface, sans réseau (mode essai, en local ou sans jeton).
// Module ES pur, utilisable dans le navigateur et dans Node (tests).

const API = "https://api.github.com";
const MAX_TRIES = 3;
const TRIAL_KEY = "triann-essai";

const MESSAGES = {
  401: "Le jeton GitHub n'est plus valide : prévenir l'administrateur du site.",
  403: "GitHub refuse l'accès (droits du jeton ou trop de requêtes) : réessaie plus tard, puis prévenir l'administrateur du site.",
  404: "Dépôt ou fichier introuvable sur GitHub : prévenir l'administrateur du site.",
  network: "Pas de connexion, réessaie.",
  conflict: "Quelqu'un d'autre publie en même temps : réessaie dans un instant.",
  server: "GitHub ne répond pas correctement, réessaie dans quelques minutes.",
};

// ---------- Base64 <-> texte UTF-8 (navigateur et Node, par blocs pour les gros fichiers) ----------
export function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function fromBase64(b64) {
  const bin = atob(String(b64).replace(/\s/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export const jsonText = (data) => JSON.stringify(data, null, 2) + "\n";

const fail = (message, userMsg, extra = {}) => Object.assign(new Error(message), { userMessage: userMsg }, extra);

// Message à montrer au directeur pour n'importe quelle erreur
export const userMessage = (err) => err?.userMessage || `Échec de la publication, réessaie. (${err?.message || err})`;

function checkFiles(files) {
  if (!Array.isArray(files) || !files.length) throw fail("Aucun fichier à publier", "Rien à publier.");
  for (const f of files) {
    if (!f || !f.path || (f.delete !== true && f.json === undefined && typeof f.base64 !== "string")) throw fail(`Fichier sans contenu : ${f?.path}`, `Fichier sans contenu : ${f?.path}`);
  }
  return files;
}

const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));

// ---------- Client réel ----------
// retryDelays : pauses (ms) avant le 2e puis le 3e essai après un conflit (la branche vient de bouger,
// GitHub peut encore renvoyer l'ancien état pendant un instant). sleep : remplaçable pour les tests.
export function createGithubClient({
  token, repo, branch = "main", fetch: doFetch = globalThis.fetch.bind(globalThis),
  retryDelays = [500, 1500], sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  const client = { mode: "github", repo, branch, tokenExpiry: null, readJson, publish };

  async function api(method, path, body) {
    let res;
    try {
      res = await doFetch(`${API}/repos/${repo}${path}`, {
        method,
        cache: "no-store", // toujours l'état du dépôt, pas une copie du navigateur
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw fail(`Réseau : ${e.message}`, MESSAGES.network, { cause: e });
    }
    const expiry = res.headers?.get?.("github-authentication-token-expiration");
    if (expiry) client.tokenExpiry = expiry;
    if (!res.ok) {
      let detail = "";
      try { detail = (await res.json()).message || ""; } catch { /* corps vide */ }
      const msg = MESSAGES[res.status] || (res.status >= 500 ? MESSAGES.server : `GitHub a refusé la demande (${res.status} ${detail}).`);
      throw fail(`GitHub ${res.status} ${method} ${path} : ${detail}`, msg, { status: res.status, detail });
    }
    return res.status === 204 ? null : res.json();
  }

  const contentsPath = (path, ref) => `/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`;

  async function readAt(path, ref) {
    try {
      const file = await api("GET", contentsPath(path, ref));
      return { data: JSON.parse(fromBase64(file.content)), sha: file.sha };
    } catch (e) {
      if (e.status === 404) return { data: null, sha: null }; // pas encore créé
      throw e;
    }
  }

  function readJson(path) {
    return readAt(path, branch);
  }

  // build(read) renvoie les fichiers à écrire ; read(path) -> données JSON (ou null) dans l'état
  // exact du commit sur lequel on publie. En cas de conflit (la branche a bougé), on relit et on rejoue build.
  async function publish(message, build) {
    for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
      if (attempt > 1) await sleep(retryDelays[attempt - 2] ?? 0);
      const ref = await api("GET", `/git/ref/heads/${branch}`);
      const parent = ref.object.sha;
      const commit = await api("GET", `/git/commits/${parent}`);
      const files = checkFiles(await build(async (path) => (await readAt(path, parent)).data));
      const tree = [];
      for (const f of files) {
        // { path, delete: true } : fichier supprimé (sha null dans l'arbre, pas de blob)
        if (f.delete === true) { tree.push({ path: f.path, mode: "100644", type: "blob", sha: null }); continue; }
        const content = f.base64 ?? toBase64(jsonText(f.json));
        const blob = await api("POST", "/git/blobs", { content, encoding: "base64" });
        tree.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha });
      }
      const newTree = await api("POST", "/git/trees", { base_tree: commit.tree.sha, tree });
      const created = await api("POST", "/git/commits", { message, tree: newTree.sha, parents: [parent] });
      try {
        await api("PATCH", `/git/refs/heads/${branch}`, { sha: created.sha, force: false });
        return { commit: created.sha };
      } catch (e) {
        // 422 « not a fast forward » = quelqu'un a publié entre-temps : on rejoue sur l'état frais.
        // Autre 422 (branche protégée…) : erreur de réglage, à montrer telle quelle.
        if (e.status !== 422) throw e;
        if (!/fast.?forward/i.test(e.detail || "")) {
          e.userMessage = `GitHub refuse la mise à jour (${e.detail}) : prévenir l'administrateur du site.`;
          throw e;
        }
      }
    }
    throw fail("conflit", MESSAGES.conflict);
  }

  return client;
}

// ---------- Client d'essai (aucun appel réseau) ----------
// Lit d'abord ce qui a été « publié » en essai (localStorage, clé triann-essai), sinon la graine (contenus du build).
// Les images ne sont pas gardées (trop lourdes pour localStorage) : seule leur taille est notée au journal.
export function createTrialClient({ seed = {}, storage = globalThis.localStorage } = {}) {
  const load = () => {
    try { return { files: {}, journal: [], ...JSON.parse(storage?.getItem(TRIAL_KEY) || "{}") }; } catch { return { files: {}, journal: [] }; }
  };
  const read = (path) => {
    const state = load();
    const data = path in state.files ? state.files[path] : seed[path];
    return data == null ? { data: null, sha: null } : { data: clone(data), sha: "essai" };
  };
  return {
    mode: "essai",
    tokenExpiry: null,
    async readJson(path) {
      return read(path);
    },
    async publish(message, build) {
      const files = checkFiles(await build(async (path) => read(path).data));
      const state = load();
      const commit = "essai-" + Date.now().toString(36);
      for (const f of files) {
        if (f.json !== undefined) state.files[f.path] = clone(f.json);
        else if (f.delete === true) delete state.files[f.path];
      }
      state.journal.unshift({
        commit, message, date: new Date().toISOString(),
        files: files.map((f) => (f.delete === true ? { path: f.path, deleted: true } : f.json !== undefined ? { path: f.path } : { path: f.path, base64Length: f.base64.length })),
      });
      state.journal = state.journal.slice(0, 30);
      try { storage.setItem(TRIAL_KEY, JSON.stringify(state)); } catch (e) { throw fail(`Essai : ${e.message}`, "Mode essai : impossible d'enregistrer sur cet appareil (navigation privée ?)."); }
      return { commit };
    },
  };
}

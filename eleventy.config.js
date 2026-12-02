import { readFileSync } from "node:fs";
import { HtmlBasePlugin } from "@11ty/eleventy";
import nunjucks from "nunjucks";
import { addDays, parisToday, inWindow, formatTime } from "./src/assets/js/lib/dates.js";
import { bannerOf, dateRangeText, dayText, sanitizeOuvertures, upcomingExceptions } from "./src/assets/js/lib/ouvertures.js";
import { priceOf, isVisible, status, validateSpecial, mergeCuts, isLibraryOnly } from "./src/assets/js/lib/specials.js";
import { isArchived, nextOccurrence, restaurantsOf, sanitizeEvenements } from "./src/assets/js/lib/recurrence.js";
import readEventWords from "./src/_data/eventWords.js";

export default function (eleventyConfig) {
  // Sous-dossier GitHub Pages (ex. "/Tri-Ann/"). Avec un nom de domaine perso, mettre "/".
  eleventyConfig.addPlugin(HtmlBasePlugin);

  eleventyConfig.addPassthroughCopy({ "src/assets": "assets" });

  // Les contenus éditables (spéciales, événements…) ne génèrent pas de page à eux seuls
  // Spéciales : src/_data/specialites.json (modifié par l'espace équipe). Au build on garde celles en cours
  // et à venir ; les cartes portent data-from / data-until et le navigateur les bascule le jour venu.
  eleventyConfig.addWatchTarget("src/_data/specialites.json");
  eleventyConfig.addCollection("specials", () => {
    const today = parisToday();
    const slugs = JSON.parse(readFileSync("src/_data/restaurants.json", "utf8")).map((r) => r.slug);
    const { specialites = [] } = JSON.parse(readFileSync("src/_data/specialites.json", "utf8"));
    const ORDER = ["salee", "sucree", "cocktail"]; // galette salée, crêpe sucrée, puis cocktail
    return specialites
      .filter((s) => !isLibraryOnly(s)) // en bibliothèque seulement (pas programmée) : jamais sur le site, sans avertissement
      .filter((s) => {
        const errors = validateSpecial(s, slugs);
        if (errors.length) console.warn(`[specialites.json] « ${s.id} » ignorée : ${errors.join(" ")}`);
        return !errors.length && status(s, today) !== "archive";
      })
      .sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type))
      .map((s) => ({ data: { ...s, price: priceOf(s), visible: isVisible(s, today) } }));
  });
  // Au moins une spéciale visible au build (sinon message « pas de spéciale en ce moment »)
  // Carte et catalogue (tous restaurants confondus) : une fiche coupée par un remplacement partiel = un seul plat
  const mergedSpecials = (specials) => {
    const today = parisToday();
    return mergeCuts((specials || []).map((s) => s.data), today).map((d) => ({ data: { ...d, visible: isVisible(d, today) } }));
  };
  eleventyConfig.addFilter("anyVisible", (specials) => (specials || []).some((s) => s.data.visible !== false));
  // --- Événements : src/_data/evenements.json (modifié par l'espace équipe), logique dans lib/recurrence.js ---
  // Au build on garde ceux qui ont encore une occurrence (ou les événements « texte » non terminés) ;
  // le calendrier recalcule chaque jour dans le navigateur. Une entrée invalide est ignorée, jamais d'échec du build.
  eleventyConfig.addWatchTarget("src/_data/evenements.json");
  eleventyConfig.addCollection("events", () => {
    const today = parisToday();
    const slugs = JSON.parse(readFileSync("src/_data/restaurants.json", "utf8")).map((r) => r.slug);
    let data = null;
    try { data = JSON.parse(readFileSync("src/_data/evenements.json", "utf8")); }
    catch (err) { console.warn(`[evenements.json] illisible, aucun événement affiché : ${err.message}`); }
    return sanitizeEvenements(data, slugs)
      .filter((ev) => !isArchived(ev, today))
      .map((ev) => ({ data: ev, next: nextOccurrence(ev, today) || "9999" }))
      .sort((a, b) => a.next.localeCompare(b.next))
      .map(({ data }) => ({ data }));
  });
  eleventyConfig.addCollection("notices", (api) =>
    api.getFilteredByGlob("src/content/notices/*.md").filter((n) => n.data.active !== false)
  );

  // Traduction : t("cle", lang) lit src/_data/i18n.json
  let dict;
  eleventyConfig.on("eleventy.before", () => {
    dict = JSON.parse(readFileSync("src/_data/i18n.json", "utf8"));
  });
  // Numéros de relecture (T1, T2…) : affichés seulement si reviewMode vaut true dans site.json
  let reviewIds = {}, reviewMode = false;
  eleventyConfig.on("eleventy.before", () => {
    reviewMode = JSON.parse(readFileSync("src/_data/site.json", "utf8")).reviewMode === true;
    const { keys } = JSON.parse(readFileSync("src/_data/reviewTags.json", "utf8"));
    reviewIds = Object.fromEntries(keys.map((k, i) => [k, "T" + (i + 1)]));
  });
  eleventyConfig.addNunjucksFilter("rtag", (key) => {
    const id = reviewIds[key];
    if (!reviewMode || !id) return "";
    return new nunjucks.runtime.SafeString(`<span class="rtag" data-rtag="${id}" title="Texte à valider : envoyez « ${id} » dans le groupe pour en discuter">${id}<small>à valider</small></span>`);
  });

  eleventyConfig.addFilter("t", (key, lang) => {
    const entry = key.split(".").reduce((o, k) => (o ? o[k] : undefined), dict);
    if (!entry) return key;
    return entry[lang] ?? entry.fr ?? key;
  });

  // Champ bilingue { fr, en } ou simple texte
  eleventyConfig.addFilter("tr", (value, lang) => {
    if (value == null) return "";
    if (typeof value === "string") return value;
    return value[lang] || value.fr || "";
  });

  // Avis Google enregistrés par scripts/fetch-reviews.mjs : 4 par restaurant, uniquement 4 et 5 étoiles
  // (un 4 étoiles quand il y en a, le reste en 5 étoiles), mélangés à chaque construction du site.
  const shuffle = (list) => {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const plain = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // Mots des avis liés aux événements (champ « avis » de src/_data/evenements.json, ex. karaok)
  let EVENT_WORDS = [];
  eleventyConfig.on("eleventy.before", () => {
    EVENT_WORDS = readEventWords();
  });
  const aboutEvent = (rv) => EVENT_WORDS.some((w) => plain(rv.text).includes(w));
  eleventyConfig.addFilter("reviewQuotes", (data, restaurants, slugs) => {
    const out = [];
    let eventQuotes = 0; // au plus 1 avis qui parle d'un événement (karaoké…) dans la liste
    for (const r of restaurants) {
      if (slugs && !slugs.includes(r.slug)) continue;
      const pool = (data?.places?.[r.placeId]?.reviews || []).map((rv) => ({ ...rv, label: r.city }));
      const fives = shuffle(pool.filter((rv) => rv.rating === 5));
      const fours = shuffle(pool.filter((rv) => rv.rating === 4));
      // Un 4 étoiles, trois 5 étoiles ; s'il en manque, on complète avec les autres
      const order = [...fours.slice(0, 1), ...fives.slice(0, 3), ...fives.slice(3), ...fours.slice(1)];
      let n = 0;
      for (const rv of order) {
        if (n === 4) break;
        if (aboutEvent(rv)) { if (eventQuotes) continue; eventQuotes++; }
        out.push(rv);
        n++;
      }
    }
    return shuffle(out);
  });
  // Avis trop longs : coupés à la fin d'un mot, avec « … »
  const excerpt = (text, max = 220) => {
    const s = String(text || "").replace(/\s+/g, " ").trim();
    if (s.length <= max) return s;
    return s.slice(0, max).replace(/[\s,;:.!?-]+\S*$/, "") + "…";
  };
  eleventyConfig.addFilter("excerpt", excerpt);
  eleventyConfig.addFilter("reviewDate", (iso, lang) =>
    iso ? new Date(iso).toLocaleDateString(lang === "en" ? "en-GB" : "fr-FR", { month: "long", year: "numeric" }) : "");
  eleventyConfig.addFilter("score", (n, lang) => (n ? (lang === "fr" ? n.toFixed(1).replace(".", ",") : n.toFixed(1)) : "–"));
  eleventyConfig.addFilter("stars", (n) => "★".repeat(Math.round(n || 0)).padEnd(5, "☆"));

  // Liste de tous les plats et boissons pour l'outil de menus de l'espace équipe
  eleventyConfig.addFilter("menuCatalog", (menu, drinks, specials) => {
    const fr = (v) => (v == null ? "" : typeof v === "string" ? v : v.fr);
    const out = [];
    // v = taux de TVA proposé dans l'outil de factures : 10 % (repas, boissons sans alcool), 20 % (alcool)
    for (const s of mergedSpecials(specials).filter((s) => s.data.visible)) out.push({ g: "Spécialités du moment", n: s.data.name, d: s.data.description || "", p: s.data.price ?? null, a: s.data.allergens ?? null, v: s.data.type === "cocktail" ? 20 : 10 });
    for (const c of menu.categories)
      for (const sec of c.sections) {
        if (sec.type === "flavours") { for (const g of sec.groups) for (const it of g.items) out.push({ g: `${fr(c.title)} · ${fr(g.title)}`, n: fr(it.name), d: "", p: null, a: it.allergens ?? null }); continue; }
        for (const it of sec.items || []) out.push({ g: [fr(c.title), fr(sec.title)].filter(Boolean).join(" · "), n: fr(it.name), d: fr(it.desc), p: it.price ?? sec.price ?? null, a: it.allergens ?? null, v: 10 });
      }
    // Boissons à plusieurs contenances : prix de la plus petite
    const NO_ALCOHOL = ["softs", "eaux", "boissons-chaudes", "sans-alcool"];
    for (const sec of drinks.sections) for (const it of sec.items) out.push({ g: `Boissons · ${fr(sec.title)}`, n: fr(it.name), d: fr(it.desc), p: it.price ?? (it.prices || []).find((x) => x != null) ?? null, a: it.allergens ?? null, v: NO_ALCOHOL.includes(sec.id) ? 10 : 20 });
    return JSON.stringify(out).replace(/</g, "\\u003c");
  });

  eleventyConfig.addFilter("price", (value, lang) => {
    if (value == null || value === "") return "";
    const n = Number(value);
    return lang === "en"
      ? "€" + n.toFixed(2)
      : n.toFixed(2).replace(".", ",") + " €";
  });

  eleventyConfig.addFilter("route", (routes, key, lang, slug) => {
    const r = routes[key];
    if (!r) return "/";
    const path = r[lang] || r.fr;
    return slug ? path.replace(":slug", slug) : path;
  });

  eleventyConfig.addFilter("forRestaurant", (items, slug) =>
    (items || []).filter((i) => {
      const r = i.data.etablissements;
      return !r || r.length === 0 || r.includes("tous") || r.includes(slug);
    })
  );

  eleventyConfig.addFilter("allergenNames", (ids, all, lang) => all.filter((a) => (ids || []).includes(a.id)).map((a) => a[lang]).join(", "));
  eleventyConfig.addFilter("allergenAttr", (a) => (a == null ? "unknown" : a.length ? a.join(" ") : "none"));
  eleventyConfig.addFilter("json", (v) => JSON.stringify(v));

  const eventIcons = JSON.parse(readFileSync("src/_data/eventIcons.json", "utf8"));
  const eventIconSvg = (name) => (eventIcons[name] && name !== "_info" ? eventIcons[name] : null);
  eleventyConfig.addFilter("eventIcon", (name) => {
    const svg = eventIconSvg(name);
    return svg ? new nunjucks.runtime.SafeString(`<svg class="ic" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${svg}</svg>`) : "";
  });
  // Avis recopiés à la main (src/_data/avisManuels.json) : affichés seulement si la note et le texte sont remplis
  const manualReviews = (manual, slug) =>
    (manual?.[slug] || [])
      .filter((m) => m.note && m.texte)
      .map((m) => ({ rating: m.note, text: m.texte, author: m.auteur, photo: m.photo || null, date: m.date || null }));
  // Extrait d'un avis qui commence à la phrase contenant le mot (ex. karaoké), avec « … » si on coupe
  const aroundWord = (text, word, max) => {
    // Phrases : coupées aux points et aux retours à la ligne (certains avis n'ont pas de ponctuation)
    const sentences = String(text || "")
      .split(/\n+/)
      .flatMap((line) => line.trim().match(/[^.!?]+[.!?]*\s*/g) || [])
      .map((x) => x.trim() + " ");
    const i = sentences.findIndex((x) => plain(x).includes(plain(word)));
    if (i <= 0) return excerpt(text, max);
    return "… " + excerpt(sentences.slice(i).join(""), max);
  };
  const eventReviews = (word, slugs, restaurants, reviews, manual) => {
    if (!word) return [];
    const list = restaurants
      .filter((r) => slugs.includes(r.slug))
      .flatMap((r) => [...(reviews?.places?.[r.placeId]?.reviews || []), ...manualReviews(manual, r.slug)].map((rv) => ({ ...rv, label: r.city })))
      .filter((rv) => rv.rating >= 4 && plain(rv.text).includes(plain(word)));
    // Jusqu'à 4 avis par restaurant (les pages restaurant ne montrent que les leurs), mélangés
    const perResto = Object.values(Object.groupBy(shuffle(list), (rv) => rv.label)).flatMap((l) => l.slice(0, 4));
    return shuffle(perResto).map((rv) => ({ rating: rv.rating, author: rv.author, label: rv.label, text: aroundWord(rv.text, word, 130) }));
  };
  // Données du calendrier : rythme de chaque événement daté ; events.js calcule les occurrences (lib/recurrence.js)
  // et masque celles des services fermés ou privatisés (horaires lus sur <body data-ouvertures>).
  const withBase = (path) => (path && path.startsWith("/") ? (process.env.PATH_PREFIX || "/").replace(/\/$/, "") + path : path || null);
  eleventyConfig.addFilter("calendarData", (events, restaurants, reviews, manual) => {
    const all = restaurants.map((r) => r.slug);
    const bi = (d, k) => (d[k] ? { fr: d[k], en: d[k + "_en"] || d[k] } : null);
    const list = (events || [])
      .map(({ data: d }) => d)
      .filter((d) => d.rythme.type !== "texte")
      .map((d) => ({
        id: d.id,
        name: bi(d, "name"),
        short: bi(d, "short"),
        icon: eventIconSvg(d.icon),
        desc: bi(d, "description"),
        time: bi(d, "time"),
        image: withBase(d.image),
        start: d.start || null,
        rythme: d.rythme,
        from: d.from || null,
        until: d.until || null,
        skip: d.skip || [],
        etablissements: d.etablissements,
        restaurants: restaurantsOf(d, all),
        reviews: eventReviews(d.avis, restaurantsOf(d, all), restaurants, reviews, manual),
      }));
    return JSON.stringify({
      restaurants: restaurants.map(({ slug, city, color, phone, phoneIntl }) => ({ slug, city, color, phone, phoneIntl })),
      events: list,
    }).replace(/</g, "\\u003c");
  });
  // Événements sans date (rythme « texte », ex. concerts annoncés sur les réseaux)
  eleventyConfig.addFilter("undatedEvents", (events, restaurants, only) =>
    (events || [])
      .filter((e) => e.data.rythme.type === "texte")
      .map(({ data: d }) => ({
        name: { fr: d.name, en: d.name_en || d.name },
        recurring: { fr: d.rythme.recurring || "", en: d.rythme.recurring_en || d.rythme.recurring || "" },
        icon: d.icon || null,
        restaurants: restaurants.filter((r) => (!only || r.slug === only) && restaurantsOf(d, restaurants.map((x) => x.slug)).includes(r.slug)),
      }))
      .filter((e) => e.restaurants.length)
  );
  eleventyConfig.addFilter("takeawayData", (restaurants) =>
    JSON.stringify(restaurants.map(({ slug, city, phone, phoneIntl }) => ({ slug, city, phone, phoneIntl }))).replace(/</g, "\\u003c")
  );
  // « Disponible seulement à Lagny-le-Sec et Saint-Maximin » / « Dans nos 3 restaurants »
  const availability = (slugs, restaurants) => {
    if (!slugs || !slugs.length || slugs.includes("tous") || slugs.length >= restaurants.length)
      return { fr: "Dans nos 3 restaurants", en: "In all 3 restaurants", all: true };
    const cities = restaurants.filter((r) => slugs.includes(r.slug)).map((r) => r.city);
    const list = (and) => (cities.length > 1 ? cities.slice(0, -1).join(", ") + ` ${and} ` + cities.at(-1) : cities[0]);
    return { fr: `Disponible seulement à ${list("et")}`, en: `Only available in ${list("and")}` };
  };
  // Spéciales d'un type (salee / sucree / cocktail), au format d'un plat de la carte
  eleventyConfig.addFilter("specialsOfType", (specials, type, restaurants = []) =>
    mergedSpecials(specials)
      .filter((s) => s.data.type === type)
      .map((s) => {
        const r = s.data.etablissements;
        return {
          name: s.data.name,
          price: s.data.price,
          desc: { fr: s.data.description, en: s.data.description_en || s.data.description },
          tags: s.data.tags || [],
          allergens: s.data.allergens ?? null,
          image: s.data.image || null,
          restos: !r || !r.length || r.includes("tous") ? "tous" : r.join(" "),
          availability: availability(r, restaurants),
          from: s.data.from || null,
          until: s.data.until || null,
          visible: s.data.visible !== false,
        };
      })
  );

  const toDate = (d) => (d instanceof Date ? d : new Date(d));
  eleventyConfig.addFilter("dateIso", (d) => toDate(d).toISOString().slice(0, 10));
  eleventyConfig.addFilter("dateShort", (d, lang) =>
    toDate(d).toLocaleDateString(lang === "en" ? "en-GB" : "fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Paris" })
  );

  // « Mardi – Samedi · 12h–14h / 19h–22h » à partir des horaires (jours consécutifs identiques regroupés)
  const DAY_ORDER = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const DAY_NAMES = {
    fr: { mon: "lundi", tue: "mardi", wed: "mercredi", thu: "jeudi", fri: "vendredi", sat: "samedi", sun: "dimanche" },
    en: { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" },
  };
  const fmtTime = formatTime;
  // Heure affichée dans les templates : 19h, 19h45, minuit (FR) ; 19:45, midnight (EN)
  eleventyConfig.addFilter("heure", (t, lang) => formatTime(t, lang));
  eleventyConfig.addFilter("hoursSummary", (hours, lang) => {
    const groups = [];
    for (const d of DAY_ORDER) {
      const key = JSON.stringify(hours[d] || []);
      const last = groups.at(-1);
      if (last && last.key === key) last.days.push(d);
      else groups.push({ key, days: [d], slots: hours[d] || [] });
    }
    const names = DAY_NAMES[lang] || DAY_NAMES.fr;
    return groups
      .filter((g) => g.slots.length)
      .map((g) => {
        const days = g.days.length > 1 ? `${names[g.days[0]]}–${names[g.days.at(-1)]}` : names[g.days[0]];
        const slots = g.slots.map(([a, b]) => `${fmtTime(a, lang)}–${fmtTime(b, lang)}`).join(" / ");
        return `${days.charAt(0).toUpperCase() + days.slice(1)} · ${slots}`;
      })
      .join(" · ");
  });

  // --- Ouvertures (src/_data/ouvertures.json, logique dans src/assets/js/lib/ouvertures.js) ---
  // Les entrées invalides sont signalées une fois par build puis ignorées : une saisie ne casse jamais le build.
  eleventyConfig.on("eleventy.before", () => {
    sanitizeOuvertures(JSON.parse(readFileSync("src/_data/ouvertures.json", "utf8")));
  });
  const cleanOuvertures = (data) => sanitizeOuvertures(data, () => {});
  const tx = (key, lang) => {
    const entry = key.split(".").reduce((o, k) => (o ? o[k] : undefined), dict);
    return entry?.[lang] ?? entry?.fr ?? key;
  };
  const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const slotText = ([a, b], lang) => `${fmtTime(a, lang)}–${fmtTime(b, lang)}`;
  // Tout le JSON des ouvertures sur <body data-ouvertures> : lu par main.js (statut) et events.js (calendrier)
  eleventyConfig.addFilter("ouverturesJson", (data) => JSON.stringify(cleanOuvertures(data)).replace(/</g, "\\u003c"));
  // Bandeaux de fermeture pas encore terminés ; hidden = hors de la fenêtre au moment du build (main.js corrige chaque jour)
  eleventyConfig.addFilter("banners", (data, restaurants) => {
    const clean = cleanOuvertures(data);
    const today = parisToday();
    return clean.exceptions
      .filter((e) => e.type === "ferme" && e.until >= today)
      .map((e) => {
        const b = bannerOf(e, clean);
        const r = e.etablissements;
        const all = r.includes("tous") || restaurants.every((x) => r.includes(x.slug));
        const cities = all ? "" : restaurants.filter((x) => r.includes(x.slug)).map((x) => x.city).join(", ");
        return { ...b, cities, hidden: !inWindow(today, b.showFrom, b.until) };
      });
  });
  // Section « Horaires exceptionnels » d'une page restaurant : exceptions en cours ou à venir au build
  eleventyConfig.addFilter("exceptionsFor", (data, slug) => {
    const clean = cleanOuvertures(data);
    const label = (e, lang) => {
      if (e.type === "ferme") return tx({ journee: "resto.closed", midi: "resto.closedLunch", soir: "resto.closedDinner" }[e.service], lang);
      if (e.type === "privatise") return tx({ journee: "resto.privatised", midi: "resto.privatisedLunch", soir: "resto.privatisedDinner" }[e.service], lang);
      const h = e.hours || {};
      const open = ["midi", "soir"].filter((k) => h[k]).map((k) => slotText(h[k], lang));
      const parts = open.length ? [`${tx("resto.hours", lang)}${lang === "en" ? ":" : " :"} ${open.join(" / ")}`] : [];
      if (h.midi === null) parts.push(tx("resto.closedLunch", lang));
      if (h.soir === null) parts.push(tx("resto.closedDinner", lang));
      return parts.join(" · ");
    };
    const dates = (e, lang) => capitalize(e.from === e.until ? dayText(e.from, lang) : dateRangeText(e.from, e.until, lang));
    return upcomingExceptions(clean, slug, parisToday()).map((e) => ({
      id: e.id,
      from: e.from,
      until: e.until,
      dates: { fr: dates(e, "fr"), en: dates(e, "en") },
      label: { fr: label(e, "fr"), en: label(e, "en") },
      message: { fr: String(e.message || "").trim(), en: String(e.message_en || "").trim() || String(e.message || "").trim() },
    }));
  });
  // Bandeaux manuels (notices) : « until » = jour de réouverture, donc masqués à partir de ce jour-là
  // (une date mal écrite donne un bandeau sans date de fin plutôt qu'un build en échec)
  eleventyConfig.addFilter("dayBefore", (d) => {
    const iso = d instanceof Date && !isNaN(d) ? d.toISOString().slice(0, 10) : String(d ?? "");
    return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !isNaN(Date.parse(iso)) ? addDays(iso, -1) : "";
  });
  // --- fin Ouvertures ---

  eleventyConfig.addGlobalData("year", () => new Date().getFullYear());

  // Fiches « Restaurant » lisibles par Google (schema.org)
  const DAYS = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
  eleventyConfig.addFilter("restaurantsLd", (restaurants, site, lang) => {
    const route = (key, slug) => site.url + site.routes[key][lang].replace(":slug", slug || "");
    const ld = restaurants.map((r) => ({
      "@context": "https://schema.org",
      "@type": "Restaurant",
      name: `${r.name} – ${r.city}`,
      servesCuisine: ["Crêperie", "Bretonne"],
      priceRange: "€€",
      telephone: r.phoneIntl,
      url: route("restaurant", r.slug),
      hasMenu: route("menu"),
      acceptsReservations: true,
      // Photos du restaurant (salle, façade) puis une galette ; logo pour la fiche Google
      image: [...(r.photos || []).map((p) => site.url + p.src), `${site.url}/assets/img/photos/partage-galette.jpg`],
      logo: `${site.url}/assets/img/logo-512.jpg`,
      address: { "@type": "PostalAddress", streetAddress: r.street, postalCode: r.postalCode, addressLocality: r.city, addressCountry: "FR" },
      sameAs: [r.facebook, r.instagram],
      openingHoursSpecification: Object.entries(r.hours).flatMap(([d, slots]) =>
        slots.map(([opens, closes]) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: DAYS[d], opens, closes }))
      ),
    }));
    return JSON.stringify(ld).replace(/</g, "\\u003c");
  });

  return {
    dir: { input: "src", includes: "_includes", data: "_data", output: "_site" },
    pathPrefix: process.env.PATH_PREFIX || "/",
    templateFormats: ["njk", "md"],
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
  };
}

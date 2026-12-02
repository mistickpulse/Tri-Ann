// Calendrier des événements des 3 restaurants (module ES).
// Les rythmes (date, plusieurs dates, chaque semaine, toutes les 2 semaines, chaque mois) sont calculés par lib/recurrence.js ;
// un service fermé ou privatisé ce jour-là (horaires de <body data-ouvertures>) masque l'événement : la fermeture l'emporte toujours.
// Tout est calculé dans le navigateur à partir d'aujourd'hui (heure de Paris) : le calendrier ne vieillit pas entre deux mises en ligne.
import { parisToday as parisTodayIso } from "./lib/dates.js";
import { occursOn, restaurantsOn, serviceOf } from "./lib/recurrence.js";
import { baseHours, dayInfo } from "./lib/ouvertures.js";

{
  const svg = (paths, size = 22) => (paths ? `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>` : "");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const GOOGLE = '<svg class="google-logo" width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>';
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parisToday = () => {
    const [y, m, d] = parisTodayIso().split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  let ouvertures = { habituels: [], exceptions: [] };
  try { ouvertures = JSON.parse(document.body.dataset.ouvertures || "{}"); } catch { /* horaires absents : rien n'est masqué par une fermeture */ }
  const hasHours = (ouvertures.habituels || []).length > 0;

  document.querySelectorAll("[data-calendar]").forEach((root) => {
    const lang = root.dataset.lang || "fr";
    const locale = lang === "en" ? "en-GB" : "fr-FR";
    const data = JSON.parse(root.querySelector("[data-calendar-data]").textContent);
    const restos = Object.fromEntries(data.restaurants.map((r) => [r.slug, r]));
    const t = (o) => (o ? o[lang] || o.fr : "");
    const today = parisToday();
    let month = new Date(today.getFullYear(), today.getMonth(), 1);
    let filter = root.dataset.only || "";
    let selected = null;

    const grid = root.querySelector("[data-cal-grid]");
    const title = root.querySelector("[data-cal-title]");
    const detail = root.querySelector("[data-cal-detail]");
    const upcoming = root.querySelector("[data-cal-upcoming]");
    const sideTitle = root.querySelector("[data-cal-side-title]");

    const allSlugs = data.restaurants.map((r) => r.slug);
    const shown = () => (filter ? [filter] : allSlugs);

    // Occurrences d'un jour donné (filtrées par restaurant), sans les restaurants fermés ou privatisés sur ce service
    function eventsOn(date) {
      const key = iso(date);
      return data.events
        .map((e) => {
          const open = (hasHours ? restaurantsOn(e, key, ouvertures, e.restaurants) : occursOn(e, key) ? e.restaurants : []).filter((r) => shown().includes(r));
          // Restaurants où l'événement a lieu d'habitude mais fermés ou privatisés ce jour-là (bloc « Réserver », grisés)
          const closed = occursOn(e, key) ? e.restaurants.filter((r) => shown().includes(r) && !open.includes(r)) : [];
          return { ...e, restaurants: open, closed };
        })
        .filter((e) => e.restaurants.length);
    }

    // Mention « Fermé / Fermé le midi / Fermé le soir / Privatisé » d'un restaurant ce jour-là :
    // seulement quand une exception (fermeture, privatisation, horaires modifiés) ferme un service habituellement ouvert
    const LUNCH_END = "16:00";
    function closureOf(slug, key) {
      if (!hasHours) return null;
      const info = dayInfo(ouvertures, slug, key);
      if (!info.exceptions.length) return null;
      const base = baseHours(ouvertures, slug, key);
      const usual = { midi: base.some((x) => x[0] < LUNCH_END), soir: base.some((x) => x[0] >= LUNCH_END) };
      const hit = ["midi", "soir"].filter((k) => info[k] === "privatise" || (info[k] !== "ouvert" && usual[k]));
      if (!hit.length) return null;
      // Privatisé : on précise le service (midi ou soir) quand un seul est privatisé
      const priv = hit.filter((k) => info[k] === "privatise");
      if (priv.length) return priv.length === 2 ? "privatised" : priv[0] === "midi" ? "privatisedLunch" : "privatisedDinner";
      if (info.midi !== "ouvert" && info.soir !== "ouvert") return "closed";
      return info.midi !== "ouvert" ? "closedLunch" : "closedDinner";
    }
    const LABELS = { closed: root.dataset.closed, closedLunch: root.dataset.closedLunch, closedDinner: root.dataset.closedDinner, privatised: root.dataset.privatised, privatisedLunch: root.dataset.privatisedLunch, privatisedDinner: root.dataset.privatisedDinner };
    // [{ label, slugs }] : un seul libellé sans pastille quand il vaut pour tous les restaurants affichés
    function closuresOn(date) {
      const key = iso(date);
      const per = shown().map((slug) => ({ slug, kind: closureOf(slug, key) })).filter((x) => x.kind);
      if (!per.length) return [];
      if (per.length === shown().length && per.every((x) => x.kind === per[0].kind)) return [{ label: LABELS[per[0].kind], slugs: [] }];
      return per.map((x) => ({ label: LABELS[x.kind], slugs: [x.slug] }));
    }
    // Fermeture d'un seul restaurant (vue « Les 3 restaurants ») : son nom est écrit, pas seulement sa pastille,
    // pour qu'on ne lise pas « Fermé » et l'événement d'un autre restaurant comme une seule information
    const closureHtml = (list) =>
      list.map((c) => `<span class="cal-closed">${dots(c.slugs)}<span class="cal-closed-txt">${c.slugs.length ? `<span class="cal-closed-city">${esc(c.slugs.map((s) => restos[s].city).join(", "))}</span> ` : ""}${esc(c.label)}</span></span>`).join("");
    const closureText = (list) =>
      list.map((c) => (c.slugs.length ? `${c.label} (${c.slugs.map((s) => restos[s].city).join(", ")})` : c.label)).join(", ");

    const dots = (slugs) => slugs.map((s) => `<span class="cal-dot" style="--c:${restos[s].color}" title="${esc(restos[s].city)}"></span>`).join("");
    const where = (slugs) => slugs.map((s) => `<span class="cal-tag" style="--c:${restos[s].color}">${esc(restos[s].city)}</span>`).join("");
    // Réservation par téléphone : un bouton par restaurant où a lieu l'événement
    // Bloc refermable (croix) ; il réapparaît à chaque nouveau clic sur un événement, car le détail est redessiné
    // « Établissement fermé le jeudi 24 décembre au soir » : sous la ligne grisée d'un restaurant fermé ce jour-là
    function closedNote(slug, e, date) {
      const info = dayInfo(ouvertures, slug, iso(date));
      const svc = serviceOf(e);
      const priv = info[svc] === "privatise";
      const allDay = info.midi !== "ouvert" && info.soir !== "ouvert";
      const day = date.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
      if (lang === "en") return `${priv ? "Privately booked" : "Closed"} on ${day}${allDay ? "" : svc === "soir" ? " (evening)" : " (lunch)"}`;
      return `Établissement ${priv ? "privatisé" : "fermé"} le ${day}${allDay ? "" : svc === "soir" ? " au soir" : " le midi"}`;
    }
    const book = (slugs, e, date) => `<div class="cal-book">
      <div class="cal-book-head">
        <p class="cal-book-title">${esc(root.dataset.bookTitle)}</p>
        <button type="button" class="cal-book-close" data-book-close aria-label="${esc(root.dataset.bookClose)}">&times;</button>
      </div>
      ${slugs.map((s) => `<a class="cal-book-row" href="tel:${restos[s].phoneIntl}" aria-label="${esc(root.dataset.bookLabel)} ${esc(restos[s].city)} : ${esc(restos[s].phone)}">
        <span class="cal-book-city"><span class="cal-dot" style="--c:${restos[s].color}"></span>${esc(restos[s].city)}</span>
        <span class="cal-book-phone"><svg class="ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>${esc(restos[s].phone)}</span></a>`).join("")}
      ${(e.closed || []).map((s) => `<div class="cal-book-row is-closed" aria-disabled="true">
        <span class="cal-book-city"><span class="cal-dot" style="--c:${restos[s].color}"></span>${esc(restos[s].city)}</span>
        <span class="cal-book-phone"></span></div>
        <p class="cal-book-closed small">${esc(closedNote(s, e, date))}</p>`).join("")}
      <p class="muted small">${esc(root.dataset.bookNote)}</p>
    </div>`;
    const longDate = (d) => cap(d.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" }));

    function renderGrid() {
      title.textContent = cap(month.toLocaleDateString(locale, { month: "long", year: "numeric" }));
      const first = new Date(month);
      const offset = (first.getDay() + 6) % 7; // semaine commençant le lundi
      const cells = [];
      for (let i = 0; i < offset; i++) cells.push(`<div class="cal-cell is-empty" aria-hidden="true"></div>`);
      const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      for (let n = 1; n <= days; n++) {
        const d = new Date(month.getFullYear(), month.getMonth(), n);
        const evs = eventsOn(d);
        const closures = closuresOn(d);
        const past = d < today;
        // Case hachurée seulement si tous les restaurants affichés sont fermés toute la journée (pas pour un seul des 3)
        const allClosed = closures.length === 1 && !closures[0].slugs.length && closures[0].label === LABELS.closed;
        const cls = ["cal-cell", past && "is-past", iso(d) === iso(today) && "is-today", evs.length && "has-events", closures.length && "has-closure", allClosed && "all-closed", selected && iso(d) === iso(selected) && "is-selected"].filter(Boolean).join(" ");
        const pills = evs.map((e) => `<span class="cal-pill">${dots(e.restaurants)}<span class="cal-pill-name">${esc(t(e.short) || t(e.name))}</span></span>`).join("");
        const label = [longDate(d), closureText(closures), evs.map((e) => t(e.name)).join(", ")].filter(Boolean).join(" : ");
        cells.push(evs.length || closures.length
          ? `<button type="button" class="${cls}" data-day="${iso(d)}" aria-label="${esc(label)}"><span class="cal-num">${n}</span>${closureHtml(closures)}${pills}</button>`
          : `<div class="${cls}"${closures.length ? ` aria-label="${esc(label)}"` : ""}><span class="cal-num">${n}</span>${closureHtml(closures)}</div>`);
      }
      grid.innerHTML = cells.join("");
      // Pas de retour avant le mois en cours
      root.querySelector("[data-cal-prev]").disabled = month <= new Date(today.getFullYear(), today.getMonth(), 1);
    }

    // Avis Google qui parlent de l'événement (ex. karaoké) : petit bandeau, un avis à la fois
    function reviews(e) {
      const list = (e.reviews || []).filter((rv) => !filter || rv.label === restos[filter]?.city);
      if (!list.length) return "";
      return `<div class="cal-ticker" data-ticker aria-label="${lang === "en" ? "Google reviews" : "Avis Google"}">
        ${GOOGLE}
        <div class="ticker-items">${list.map((rv, i) => `
          <p class="ticker-item"${i ? " hidden" : ""}><span class="stars">${"★".repeat(rv.rating)}</span> « ${esc(rv.text)} » <span class="muted">· ${esc(rv.author)}, ${esc(rv.label)}</span></p>`).join("")}</div>
      </div>`;
    }
    let tickerTimer = null;
    function startTickers() {
      clearInterval(tickerTimer);
      const items = [...detail.querySelectorAll(".ticker-item")];
      if (items.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      let i = 0;
      const next = () => { items[i].hidden = true; i = (i + 1) % items.length; items[i].hidden = false; };
      tickerTimer = setInterval(next, 6000);
      detail.querySelector("[data-ticker]").addEventListener("click", () => { next(); clearInterval(tickerTimer); tickerTimer = setInterval(next, 6000); });
    }

    // Fermetures et privatisations du jour, en entrées complètes dans le détail (comme un événement) :
    // « Privatisé le midi », « Fermé le soir », « Fermé toute la journée »… avec le restaurant et le message éventuel
    const NOTICE_TXT = {
      fr: { ferme: "Fermé", privatise: "Privatisé", midi: "le midi", soir: "le soir", day: "toute la journée" },
      en: { ferme: "Closed", privatise: "Private event", midi: "at lunch", soir: "in the evening", day: "all day" },
    };
    const NOTICE_IC = '<path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z"/><path d="M4.9 4.9l14.2 14.2"/>';
    function noticesOn(date) {
      const key = iso(date);
      const L = NOTICE_TXT[lang] || NOTICE_TXT.fr;
      const groups = new Map();
      for (const slug of shown()) {
        if (!closureOf(slug, key)) continue;
        const info = dayInfo(ouvertures, slug, key);
        const base = baseHours(ouvertures, slug, key);
        const usual = { midi: base.some((x) => x[0] < LUNCH_END), soir: base.some((x) => x[0] >= LUNCH_END) };
        const hit = ["midi", "soir"].filter((k) => info[k] === "privatise" || (info[k] !== "ouvert" && usual[k]));
        const state = (k) => (info[k] === "privatise" ? "privatise" : "ferme");
        const title = hit.length === 2 && state("midi") === state("soir")
          ? `${L[state("midi")]} ${L.day}`
          : hit.map((k) => `${L[state(k)]} ${L[k]}`).join(" · ");
        const msg = info.exceptions.map((x) => (lang === "en" && x.message_en) || x.message).filter(Boolean).join(" ");
        const id = title + "|" + msg;
        if (!groups.has(id)) groups.set(id, { title, msg, slugs: [] });
        groups.get(id).slugs.push(slug);
      }
      return [...groups.values()];
    }

    function renderDetail() {
      if (!selected) { detail.hidden = true; return; }
      const evs = eventsOn(selected);
      detail.hidden = false;
      const notices = noticesOn(selected);
      detail.innerHTML = `<h3>${esc(longDate(selected))}</h3>` + notices.map((n) => `
        <article class="cal-event cal-notice">
          <h4><span class="ev-ic">${svg(NOTICE_IC, 18)}</span>${esc(n.title)}</h4>
          ${n.msg ? `<p class="muted">${esc(n.msg)}</p>` : ""}
          <p class="cal-where">${where(n.slugs)}</p>
        </article>`).join("") + evs.map((e) => `
        <article class="cal-event">
          ${e.image ? `<img class="cal-poster" src="${esc(e.image)}" alt="${esc(t(e.name))}" data-zoom loading="lazy">` : ""}
          <h4>${e.icon ? `<span class="ev-ic">${svg(e.icon, 18)}</span>` : ""}${esc(t(e.name))}${e.time ? ` <span class="muted">· ${esc(t(e.time))}</span>` : ""}</h4>
          ${e.desc ? `<p class="muted">${esc(t(e.desc))}</p>` : ""}
          <p class="cal-where">${where(e.restaurants)}</p>
          ${selected >= today ? book(e.restaurants, e, selected) : ""}
          ${reviews(e)}
        </article>`).join("");
      startTickers();
    }

    // Liste de droite : uniquement les événements du mois affiché (à partir d'aujourd'hui pour le mois en cours)
    function renderUpcoming() {
      const items = [];
      const last = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      for (let n = 1; n <= last; n++) {
        const d = new Date(month.getFullYear(), month.getMonth(), n);
        if (d < today) continue;
        eventsOn(d).forEach((e) => items.push({ d, e }));
      }
      const isCurrent = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();
      sideTitle.textContent = isCurrent ? root.dataset.titleCurrent : root.dataset.titleMonth.replace("{m}", month.toLocaleDateString(locale, { month: "long" }));
      upcoming.innerHTML = items.length
        ? items.map(({ d, e }) => `<li>
            <button type="button" class="up-item" data-goto="${iso(d)}">
              <span class="up-date"><b>${d.getDate()}</b><small>${esc(d.toLocaleDateString(locale, { month: "short" }))}</small></span>
              <span class="up-body"><b>${esc(t(e.name))}</b><small class="muted">${esc(cap(d.toLocaleDateString(locale, { weekday: "long" })))}${e.time ? " · " + esc(t(e.time)) : ""}</small><span class="cal-where">${where(e.restaurants)}</span></span>
              ${e.image ? `<img class="up-thumb" src="${esc(e.image)}" alt="" loading="lazy" width="56" height="56">` : e.icon ? `<span class="up-ic">${svg(e.icon)}</span>` : ""}
            </button></li>`).join("")
        : `<li class="muted">${esc(root.dataset.empty)}</li>`;
    }

    function render() { renderGrid(); renderDetail(); renderUpcoming(); }

    detail.addEventListener("click", (e) => {
      if (e.target.closest("[data-book-close]")) e.target.closest(".cal-book").remove();
    });
    grid.addEventListener("click", (e) => {
      const b = e.target.closest("[data-day]");
      if (!b) return;
      const [y, m, d] = b.dataset.day.split("-").map(Number);
      selected = new Date(y, m - 1, d);
      renderGrid(); renderDetail();
      root.querySelector(".cal-side").scrollTo({ top: 0, behavior: "smooth" });
    });
    upcoming.addEventListener("click", (e) => {
      const b = e.target.closest("[data-goto]");
      if (!b) return;
      const [y, m, d] = b.dataset.goto.split("-").map(Number);
      selected = new Date(y, m - 1, d);
      renderGrid(); renderDetail();
      detail.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
    root.querySelector("[data-cal-prev]").addEventListener("click", () => { month = new Date(month.getFullYear(), month.getMonth() - 1, 1); renderGrid(); renderUpcoming(); });
    root.querySelector("[data-cal-next]").addEventListener("click", () => { month = new Date(month.getFullYear(), month.getMonth() + 1, 1); renderGrid(); renderUpcoming(); });
    root.querySelectorAll("[data-cal-filter]").forEach((b) =>
      b.addEventListener("click", () => {
        filter = b.dataset.calFilter;
        root.querySelectorAll("[data-cal-filter]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        if (selected && !eventsOn(selected).length) selected = null;
        render();
      })
    );

    // Par défaut : le prochain jour avec un événement est sélectionné
    for (let i = 0; i < 60 && !selected; i++) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      if (eventsOn(d).length) selected = d;
    }
    if (selected && selected.getMonth() !== month.getMonth()) month = new Date(selected.getFullYear(), selected.getMonth(), 1);
    root.classList.add("is-ready");
    render();
  });
}

/* Étalon : graphe interactif, menu des versions, comparaisons, tri des tableaux et thème.
 *
 * Sans ce script, les pages restent complètes : tableaux et graphe des versions actuelles, dessinés
 * par site/build.py. Avec lui, le lecteur ajoute ou retire des versions, compare deux réglages, et le
 * graphe répond au survol, au toucher et au clavier. Aucune ressource extérieure, aucun envoi : le
 * choix des versions (sessionStorage) et du thème (localStorage) reste dans le navigateur.
 *
 * Les données viennent du bloc JSON « etalon-data » de la page. Les textes aussi : ce fichier n'en
 * contient aucun. Les calculs (rangs, frontière, comparaisons) suivent les mêmes règles que
 * build.py ; tests/test_site.py compare les deux.
 */
(function (global) {
  "use strict";

  // ------------------------------------------------------------------ calculs, sans page

  function model(data) {
    const at = new Map(data.players.map((x, i) => [x.p, i]));
    const n = data.players.length;
    // Écart de force p − q en points pour 100 parties : [bas, haut, part des tirages positifs].
    // data.diffs range les paires i < j ligne par ligne, dans l'ordre des joueurs.
    function diff(p, q) {
      if (!data.diffs.length) return null;
      const i = at.get(p), j = at.get(q);
      const cell = (a, b) => data.diffs[a * n - (a * (a + 1)) / 2 + (b - a - 1)];
      if (i < j) return cell(i, j);
      const d = cell(j, i);
      return d && [-d[1], -d[0], 1 - d[2]];
    }
    return {
      data, diff,
      get: (p) => data.players[at.get(p)],
      engine: (e) => data.engines.find((x) => x.id === e),
      stronger(p, q) { const d = diff(p, q); return !!d && d[0] > 0; },
    };
  }

  function ranks(m, ps) {
    const out = {};
    ps.forEach((p, i) => {
      out[p] = !m.data.diffs.length ? [i + 1, i + 1]
        : [1 + ps.filter((q) => q !== p && m.stronger(q, p)).length,
          ps.length - ps.filter((q) => q !== p && m.stronger(p, q)).length];
    });
    return out;
  }

  function frontier(m, ps) {
    let best = -Infinity;
    return ps.map(m.get).filter((x) => x.c !== null)
      .sort((a, b) => a.c - b.c || b.v - a.v)
      .filter((x) => (x.v > best ? ((best = x.v), true) : false)).map((x) => x.p);
  }

  function num(data, x, nd, sign) {
    const s = ((sign && x >= 0 ? "+" : "") + x.toFixed(nd)).replace("-", "\u2212");
    return data.lang === "fr" ? s.replace(".", ",") : s;
  }

  const rankText = (r) => (r[0] === r[1] ? String(r[0]) : `${r[0]}\u2013${r[1]}`);

  /** Lignes du tableau de la frontière : textes des cellules, dans l'ordre des colonnes. */
  function frontierRows(m, ps) {
    const d = m.data, t = d.t, fr = frontier(m, ps);
    return fr.map((p, i) => {
      const x = m.get(p), g = i ? m.diff(p, fr[i - 1]) : null;
      return {
        p, cells: [x.label, x.tt, x.vt,
          i ? num(d, x.v - m.get(fr[i - 1]).v, 2, true) : "\u2014",
          g ? `[${num(d, g[0], 2, true)}${d.sep}${num(d, g[1], 2, true)}]` : "\u2014",
          g ? num(d, g[2], 2) : "\u2014", g ? (g[0] > 0 ? t.yes : t.no) : ""],
      };
    });
  }

  /** Fonction de répartition de la loi normale, à 1e-7 près (Abramowitz et Stegun, 26.2.17). */
  function normal(z) {
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const tail = 0.3989422804014327 * Math.exp((-z * z) / 2) * t
      * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z > 0 ? 1 - tail : tail;
  }

  /** Deux réglages comparés, textes déjà mis en forme (même calcul que gabarits/pages/comparer.py).
   *  ahead : chance, en %, que p ait marqué plus de points que q après chaque nombre de parties. */
  function duel(m, p, q, sessions) {
    const d = m.data, t = d.t, a = m.get(p), b = m.get(q), x = m.diff(p, q), gap = a.v - b.v;
    const same = !!x && x[0] === 0 && x[1] === 0;           // deux versions au jeu identique : ni écart ni intervalle
    const verdict = !x ? "" : same ? t.same : x[0] > 0 ? t.clear.replace("{a}", a.label)
      : x[1] < 0 ? t.clear.replace("{a}", b.label) : t.close;
    return {
      gap: same ? "0" : num(d, gap, 2, true), ci: x && !same ? `[${num(d, x[0], 2, true)}${d.sep}${num(d, x[1], 2, true)}]` : "\u2014", verdict,
      time: [a.tt || "\u2014", b.tt || "\u2014"], ahead: sessions.map((n) => Math.round(100 * normal((gap * Math.sqrt(n)) / d.sd))),
    };
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { model, ranks, frontier, frontierRows, rankText, duel, num };
    return;
  }

  // ------------------------------------------------------------------ toutes les pages : thème, tri

  const root = document.documentElement;
  document.querySelectorAll("[data-theme-switch]").forEach((b) => {
    b.hidden = false;
    b.addEventListener("click", () => {
      const now = root.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      root.dataset.theme = now === "dark" ? "light" : "dark";
      try { localStorage.setItem("etalon-theme", root.dataset.theme); } catch (err) { /* le choix vaut pour cette page */ }
    });
  });

  for (const table of document.querySelectorAll("table[data-sort]")) {
    const body = table.tBodies[0], first = [...body.rows];
    const heads = [...table.tHead.rows[0].cells];
    heads.forEach((th, i) => {
      if (!first.some((r) => r.cells[i] && r.cells[i].dataset.v !== undefined)) return;
      const b = document.createElement("button");
      b.type = "button";
      b.append(...th.childNodes);
      th.append(b);
      b.addEventListener("click", () => {
        const was = th.getAttribute("aria-sort");
        const to = was === "descending" ? "ascending" : "descending";
        const value = (r) => (r.cells[i].dataset.v === undefined ? null : Number(r.cells[i].dataset.v));
        heads.forEach((h) => h.removeAttribute("aria-sort"));
        th.setAttribute("aria-sort", to);
        const k = to === "descending" ? -1 : 1;
        body.append(...[...body.rows].sort((r, q) => {
          const x = value(r), y = value(q);
          return x === null || y === null ? (x === null) - (y === null) : k * (x - y);
        }));
      });
    });
  }

  // Sur un téléphone, le menu défile : l'onglet de la page doit se voir.
  const tab = document.querySelector(".top nav [aria-current]");
  if (tab) tab.parentNode.scrollLeft = tab.offsetLeft - tab.parentNode.offsetLeft - 60;

  /** Une bascule : n boutons, un seul enfoncé. */
  function segment(box, choose) {
    const buttons = [...box.querySelectorAll("button")];
    box.hidden = false;
    buttons.forEach((b, i) => b.addEventListener("click", () => {
      buttons.forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
      choose(i);
    }));
  }

  document.querySelectorAll("[data-lead]").forEach((box) => {
    const lists = box.querySelectorAll("ol");
    segment(box.querySelector(".seg"), (i) => lists.forEach((l, k) => { l.hidden = k !== i; }));
  });

  // ------------------------------------------------------------------ pages avec des données

  const source = document.getElementById("etalon-data");
  if (!source) return;
  const M = model(JSON.parse(source.textContent));
  const D = M.data, T = D.t;
  const KEY = "etalon-versions";
  const defaults = D.engines.filter((e) => !e.older).map((e) => e.id);
  let shown = new Set(defaults);
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) || "null");
    const known = (kept || []).filter((e) => M.engine(e));
    if (known.length) shown = new Set(known);
  } catch (err) { /* stockage indisponible : versions par défaut */ }

  // Sur la page d'un moteur, ce moteur est toujours sur le graphe, même si sa version est ancienne.
  const held = (document.querySelector("[data-focus]") || { dataset: {} }).dataset.focus;
  if (held) shown.add(held);
  // Page Comparer : les versions actuelles, et les deux réglages choisis, quelle que soit leur version.
  let extra = new Set();
  if (document.querySelector("[data-compare]")) shown = new Set(defaults);

  const seen = (x) => shown.has(x.e) || extra.has(x.p);
  const visible = () => D.players.filter(seen).map((x) => x.p);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function el(tag, attrs, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v === null || v === undefined) continue;
      n.setAttribute(k, v === true ? "" : v);
    }
    n.append(...children.filter((c) => c !== null && c !== undefined));
    return n;
  }

  function mark(shape, x, y, cls, k = 1) {
    const f = (v) => v.toFixed(1);
    const at = (list) => list.map(([a, b]) => `${f(x + k * a)},${f(y + k * b)}`).join(" ");
    const poly = (list) => `<polygon class="${cls}" points="${at(list)}"/>`;
    switch (shape) {
      case "square": return `<rect class="${cls}" x="${f(x - 4.5 * k)}" y="${f(y - 4.5 * k)}" width="${f(9 * k)}" height="${f(9 * k)}" rx="1"/>`;
      case "diamond": return poly([[0, -6], [6, 0], [0, 6], [-6, 0]]);
      case "triangle": return poly([[0, -6], [5.6, 4.2], [-5.6, 4.2]]);
      case "triangle-down": return poly([[0, 6], [5.6, -4.2], [-5.6, -4.2]]);
      case "pentagon": return poly([0, 1, 2, 3, 4].map((i) => [5.8 * Math.sin((2 * Math.PI * i) / 5), -5.8 * Math.cos((2 * Math.PI * i) / 5)]));
      default: return `<circle class="${cls}" cx="${f(x)}" cy="${f(y)}" r="${f(4.5 * k)}"/>`;
    }
  }

  function icon(e) {
    const s = el("span", { class: `ico fam-${e.family}${e.older ? " old" : ""}`, "aria-hidden": "true" });
    s.innerHTML = `<svg viewBox="0 0 16 16">${mark(e.shape, 8, 8, "mark")}</svg>`;
    return s;
  }

  // ------------------------------------------------------------------ menu des versions

  const pickers = [];

  function buildPicker(place) {
    const count = el("span", { class: "count" });
    const boxes = new Map();
    const group = (title, list) => {
      if (!list.length) return null;
      const f = el("fieldset", {}, el("legend", {}, title));
      for (const e of list) {
        const box = el("input", { type: "checkbox", value: e.id });
        box.addEventListener("change", () => {
          box.checked ? shown.add(e.id) : shown.delete(e.id);
          changed(place);
        });
        boxes.set(e.id, box);
        f.append(el("label", {}, box, icon(e), el("span", {}, e.name)));
      }
      return f;
    };
    const reset = el("button", { type: "button", class: "reset" }, T.reset);
    reset.addEventListener("click", () => { shown = new Set(held ? [...defaults, held] : defaults); changed(place); });
    const box = el("details", { class: "picker" },
      el("summary", {}, el("span", {}, T.versions), count),
      el("div", { class: "panel" },
        group(T.current, D.engines.filter((e) => !e.older)),
        group(T.older, D.engines.filter((e) => e.older)), reset));
    box.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && box.open) { box.open = false; box.querySelector("summary").focus(); }
    });
    document.addEventListener("pointerdown", (ev) => { if (box.open && !box.contains(ev.target)) box.open = false; });
    place.append(box);
    pickers.push(() => {
      count.textContent = T.count.replace("{n}", shown.size).replace("{m}", D.engines.length);
      for (const [e, b] of boxes) {
        b.checked = shown.has(e);
        b.disabled = e === held || (shown.size === 1 && shown.has(e));      // il en reste toujours une
      }
      reset.disabled = [...shown].every((e) => e === held || defaults.includes(e)) && defaults.every((e) => shown.has(e));
    });
  }

  /** ``place`` : le menu employé. Il garde sa place à l'écran quand un tableau change de hauteur
   *  au-dessus de lui (la feuille de style coupe l'ancrage du navigateur, qui le ferait en double). */
  function changed(place) {
    try { sessionStorage.setItem(KEY, JSON.stringify([...shown])); } catch (err) { /* rien */ }
    const y = place.getBoundingClientRect().top;
    refresh();
    window.scrollBy(0, place.getBoundingClientRect().top - y);
  }

  // ------------------------------------------------------------------ tableaux

  function updateTables() {
    const ps = visible(), front = new Set(frontier(M, ps));
    for (const table of document.querySelectorAll("table[data-ranked]")) {
      const rows = [...table.querySelectorAll("tbody tr[data-p]")];
      const here = rows.map((r) => r.dataset.p).filter((p) => shown.has(M.get(p).e));
      const rk = ranks(M, here);
      for (const row of rows) {
        const p = row.dataset.p;
        row.hidden = !(p in rk);
        if (row.hidden) continue;
        row.querySelector(".rk").textContent = rankText(rk[p]);
        const f = row.querySelector(".fr");
        if (f) f.textContent = front.has(p) ? T.yes : "";
      }
    }
    for (const body of document.querySelectorAll("table[data-frontier] tbody")) {
      body.replaceChildren(...frontierRows(M, ps).map(({ p, cells }) => el("tr", {}, ...cells.map((c, i) =>
        i === 0 ? el("td", { class: "key" }, icon(M.engine(M.get(p).e)), c)
          : el("td", { class: i < 6 ? "n" : null }, c)))));
    }
  }

  // ------------------------------------------------------------------ graphe

  const ruler = document.createElement("canvas").getContext("2d");
  function textWidth(s, weight) {
    ruler.font = `${weight || 620} 13px Archivo, system-ui, sans-serif`;
    return ruler.measureText(s).width;
  }

  const overlap = (b, others) => others.reduce((s, o) =>
    s + Math.max(0, Math.min(b[2], o[2]) - Math.max(b[0], o[0])) * Math.max(0, Math.min(b[3], o[3]) - Math.max(b[1], o[1])), 0);

  const gap = (b, [x, y]) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3]));

  /** Place une étiquette autour d'un point. Exclus : sortir du cadre, toucher une étiquette déjà
   *  posée, ou tomber plus près d'un des points ``others`` que du sien. Parmi le reste, la place qui
   *  chevauche le moins ``avoid`` (obstacles, du plus au moins important). null si rien ne va. */
  function placeLabel(x, y, w, bounds, placed, others, avoid, reach) {
    // reach : nombre de places essayées, des plus proches du point aux plus lointaines (avec un trait).
    const spots = [[-9, -9, 1], [9, 17, 0], [-9, 17, 1], [9, -9, 0], [-9, -23, 1], [9, -23, 0], [-9, 31, 1], [9, 31, 0],
      [-9, -41, 1], [9, -41, 0], [-9, 49, 1], [9, 49, 0]].slice(0, reach);
    let best = null;
    spots.forEach(([dx, dy, end], i) => {
      const x0 = x + dx - (end ? w : 0), ty = y + dy;
      const box = [x0, ty - 10, x0 + w, ty + 3];
      const out = box[0] < bounds[0] || box[1] < bounds[1] || box[2] > bounds[2] || box[3] > bounds[3];
      const mine = gap(box, [x, y]);
      const bad = out || overlap(box, placed) > 0 || others.some((o) => (o[0] !== x || o[1] !== y) && gap(box, o) < mine - 1);
      const cost = [bad ? 1 : 0, ...avoid.map((o) => Math.round(overlap(box, o))), i];
      if (!best || cost.some((c, k) => c < best.cost[k] && cost.slice(0, k).every((v, j) => v === best.cost[j]))) {
        best = { box, cost, x: x0, y: ty, leader: i >= 8 };
      }
    });
    return best.cost[0] ? null : best;
  }

  function buildChart(card) {
    const plot = card.querySelector(".plot"), legend = card.querySelector("ul.legend");
    const uid = `c-${card.dataset.chart}`;
    const tip = el("div", { class: "tip", "aria-hidden": "true" });
    // Mis en avant au repos : le moteur de la page, ou les deux réglages comparés.
    let rest = card.dataset.focus ? { e: card.dataset.focus, p: null } : null;
    let zoom = card.dataset.chart === "zoom";
    let points = [], svg = null, width = 0, pinned = null, active = null;
    plot.classList.remove("static");

    function draw() {
      width = Math.round(plot.clientWidth);
      if (!width) return;
      const narrow = width < 560;
      const W = width, H = narrow ? 380 : Math.max(420, Math.min(540, Math.round(W * 0.57)));
      const L = narrow ? 32 : 44, R = narrow ? 8 : 14, TOP = 34, B = 50;
      // L'échelle compte toutes les versions mesurées : ajouter une version ne déplace pas les autres.
      const anchor = M.get(D.anchor);
      const all = D.players.filter((x) => x.c !== null && (!zoom || x.v >= anchor.v));
      const pts = all.filter(seen).sort((a, b) => a.c - b.c);
      const lg = Math.log10;
      const lo = Math.floor(lg(Math.min(...all.map((x) => x.c)) / 1.5));
      const hi = Math.ceil(lg(Math.max(...all.map((x) => x.c)) * 1.5));
      const vs = all.flatMap((x) => (x.lo === null ? [x.v] : [x.lo, x.hi]));
      const range = Math.max(...vs) - Math.min(...vs);
      const step = range <= 4 ? 0.5 : range <= 8 ? 1 : 2;
      const ylo = Math.floor(Math.min(...vs) / step) * step - step / 2;
      const yhi = Math.ceil(Math.max(...vs) / step) * step + step / 2;
      const X = (c) => L + ((lg(c) - lo) / (hi - lo)) * (W - L - R);
      const Y = (v) => TOP + ((yhi - v) / (yhi - ylo)) * (H - TOP - B);
      const f = (v) => v.toFixed(1);
      const out = [];

      for (let v = Math.ceil(ylo / step) * step; v <= yhi + 1e-9; v += step) {
        const zero = Math.abs(v) < 1e-9;
        out.push(`<line class="${zero ? "zero" : "grid"}" x1="${L}" x2="${W - R}" y1="${f(Y(v))}" y2="${f(Y(v))}"/>`,
          `<text class="tick" x="${L - 8}" y="${f(Y(v) + 4)}" text-anchor="end">${num(D, zero ? 0 : v, step < 1 ? 1 : 0, !zero)}</text>`);
      }
      // L'axe des temps est une règle graduée, à l'échelle logarithmique.
      const every = (W - L - R) / (hi - lo) < 52 ? 2 : 1;
      const budgets = D.budgets.map(([b]) => b);
      for (let k = lo; k <= hi; k++) {
        const c = 10 ** k, x = X(c), big = budgets.includes(c);
        const lab = c >= 1000 ? `${num(D, c / 1000, 0)}\u202fs` : `${num(D, c, Math.max(0, -k))}\u202fms`;
        if (k > lo && k < hi) out.push(`<line class="${big ? "budget" : "grid"}" x1="${f(x)}" x2="${f(x)}" y1="${TOP}" y2="${H - B}"/>`);
        out.push(`<line class="axis" x1="${f(x)}" x2="${f(x)}" y1="${H - B}" y2="${H - B + 9}"/>`);
        if ((every === 1 || (hi - k) % every === 0) && !(narrow && k === lo)) {
          out.push(`<text class="${big ? "budget-label" : "tick"}" x="${f(x)}" y="${H - B + 24}" text-anchor="${k === lo ? "start" : k === hi ? "end" : "middle"}">${lab}</text>`);
        }
        if (k < hi) for (let n = 2; n < 10; n++) out.push(`<line class="minor" x1="${f(X(n * c))}" x2="${f(X(n * c))}" y1="${H - B}" y2="${H - B + (n === 5 ? 6 : 4)}"/>`);
      }
      out.push(`<line class="axis" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>`,
        `<text class="axis-title" x="${W - R}" y="${H - 5}" text-anchor="end">${esc(T.x_short)}</text>`,
        `<text class="axis-title" x="0" y="14">${esc(T.y)}</text>`);
      if (!zoom) out.push(`<text class="zero-label" x="${W - R}" y="${f(Y(0) + 16)}" text-anchor="end">${esc(T.zero)}</text>`);

      const front = frontier(M, visible()).filter((p) => pts.some((x) => x.p === p)).map(M.get);
      if (front.length) {
        const path = `M${f(X(front[0].c))},${f(Y(front[0].v))}${front.slice(1).map((x) => ` H${f(X(x.c))} V${f(Y(x.v))}`).join("")} H${W - R}`;
        out.unshift(`<path class="under" d="${path} V${H - B} H${f(X(front[0].c))} Z"/>`);
        out.push(`<path class="frontier" d="${path}"/>`);
      }

      const xy = new Map(pts.map((x) => [x.p, [X(x.c), Y(x.v)]]));
      const around = (list) => list.map((x) => { const [a, b] = xy.get(x.p); return [a - 7, b - 7, a + 7, b + 7]; });
      const whisk = (list) => list.filter((x) => x.lo !== null).map((x) => [X(x.c) - 1, Y(x.hi), X(x.c) + 1, Y(x.lo)]);
      const bounds = [L, TOP - 12, W - 2, H - B];
      const byEngine = D.engines.map((e) => ({ e, list: pts.filter((x) => x.e === e.id) }))
        .filter((g) => g.list.length);

      // Ligne qui relie les réglages d'un même moteur : visible seulement au survol.
      for (const { e, list } of byEngine) {
        if (list.length > 1) {
          out.push(`<polyline class="trail fam-${e.family}" data-e="${esc(e.id)}" points="${list
            .map((x) => xy.get(x.p).map(f).join(",")).join(" ")}"/>`);
        }
      }
      const duo = rest && rest.set ? pts.filter((x) => rest.set.includes(x.p)) : [];
      if (duo.length === 2) {
        const [[a, b], [c, d]] = duo.map((x) => xy.get(x.p));
        out.push(`<line class="duo" data-duo x1="${f(a)}" y1="${f(b)}" x2="${f(c)}" y2="${f(d)}"/>`);
      }
      const rk = ranks(M, visible());
      pts.forEach((x, i) => {
        const e = M.engine(x.e), [a, b] = xy.get(x.p);
        out.push(`<g class="pt fam-${e.family}${e.older ? " old" : ""}" data-p="${esc(x.p)}" data-e="${esc(x.e)}" role="img" tabindex="${i ? -1 : 0}" aria-label="${esc(x.tip)}">`,
          x.lo !== null && x.hi > x.lo ? `<line class="whisker" x1="${f(a)}" x2="${f(a)}" y1="${f(Y(x.lo))}" y2="${f(Y(x.hi))}"/>` : "",
          `<circle class="halo" cx="${f(a)}" cy="${f(b)}" r="11"/>`, mark(e.shape, a, b, "mark", narrow ? 1.1 : 1.35), "</g>");
      });

      const text = (p, s, cls, extra) => `<text class="${cls}" x="${f(p.x)}" y="${f(p.y)}"${extra || ""}>${esc(s)}</text>`;
      const placed = [];
      for (const x of front) {                                // étiquettes au repos : la frontière
        const [a, b] = xy.get(x.p);
        const p = placeLabel(a, b, textWidth(x.label), bounds, placed, [...xy.values()], [around(pts), whisk(pts)], narrow ? 4 : zoom ? 12 : 8);
        if (!p) continue;
        placed.push(p.box);
        if (p.leader) out.push(`<line class="leader" x1="${f(a)}" y1="${f(b + (p.y < b ? -6 : 6))}" x2="${f(a)}" y2="${f(p.y < b ? p.y + 3 : p.y - 12)}"/>`);
        out.push(text(p, x.label, "label"));
      }
      for (const { e, list } of byEngine) {                   // étiquettes au survol : les réglages du moteur
        const done = [];
        for (const x of list) {
          const [a, b] = xy.get(x.p);
          const p = placeLabel(a, b, textWidth(x.s, 600), bounds, done, list.map((z) => xy.get(z.p)), [around(list), whisk(list)], 8);
          if (!p) continue;
          done.push(p.box);
          out.push(text(p, x.s, "own", ` data-e="${esc(e.id)}"`));
        }
      }

      const said = [];
      for (const x of duo) {                                  // les deux réglages comparés, nommés en entier
        const [a, b] = xy.get(x.p);
        const p = placeLabel(a, b, textWidth(x.label), bounds, said, duo.map((z) => xy.get(z.p)), [around(duo), around(pts)], 8);
        if (!p) continue;
        said.push(p.box);
        out.push(text(p, x.label, "own", " data-duo"));
      }

      plot.innerHTML = `<svg class="pareto live" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="group" aria-labelledby="${uid}">`
        + `<title id="${uid}">${esc(zoom ? T.title_zoom : T.title)}</title>${out.join("")}</svg>`;
      svg = plot.firstElementChild;
      plot.append(tip);
      points = pts.map((x) => ({ x, at: xy.get(x.p), node: svg.querySelector(`[data-p="${CSS.escape(x.p)}"]`), rank: rk[x.p], front: front.includes(x) }));
      if (pinned && !points.some((q) => q.x.e === pinned.e && (!pinned.p || q.x.p === pinned.p))) pinned = null;
      activate(pinned, true);
    }

    // Mise en avant : ``what`` = {e: moteur, p: réglage ou null} ; null rend le graphe à l'état de repos.
    function activate(asked, force) {
      const what = asked && points.some((q) => q.x.e === asked.e && (!asked.p || q.x.p === asked.p)) ? asked : rest;
      if (!force && (active === what || (active && what && !what.set && active.e === what.e && active.p === what.p))) return;
      active = what;
      const set = what && what.set;
      const lit = (n) => (set ? "duo" in n.dataset || set.includes(n.dataset.p) : n.dataset.e === what.e);
      svg.classList.toggle("focus", !!what);
      svg.querySelectorAll("[data-e], [data-duo]").forEach((n) => n.classList.toggle("on", !!what && lit(n)));
      points.forEach((q) => q.node.classList.toggle("cur", !!what && q.x.p === what.p));
      legend.querySelectorAll("button").forEach((b) => {
        b.classList.toggle("off", !!what && (set ? !set.some((p) => M.get(p).e === b.dataset.e) : b.dataset.e !== what.e));
        b.setAttribute("aria-pressed", String(!!pinned && b.dataset.e === pinned.e));
      });
      showTip(what && what.p ? points.find((q) => q.x.p === what.p) : null);
    }

    function pin(what) {
      pinned = what;
      activate(what, true);
      tip.classList.toggle("held", !!(what && what.p));
    }

    function showTip(q) {
      tip.classList.toggle("open", !!q);
      if (!q) return;
      const e = M.engine(q.x.e);
      const line = (cls, strong, rest) => el("p", { class: cls }, strong ? el("strong", {}, strong) : null, rest ? ` ${rest}` : null);
      const link = el("a", { href: e.url, tabindex: "-1" }, T.sheet);
      tip.className = `tip open fam-${e.family}${pinned && pinned.p ? " held" : ""}`;
      tip.replaceChildren(el("p", { class: "who" }, icon(e), q.x.label_long),
        line("v", q.x.vt, T.unit), q.x.ct ? line("c", null, `${T.ci} ${q.x.ct}`) : "",
        line("v", q.x.tt, T.per),
        line("c", null, T.rank.replace("{r}", rankText(q.rank)).replace("{n}", visible().length)),
        q.front ? line("c", null, T.on_front) : "",
        el("p", { class: "go" }, link));
      // Parmi huit places autour du point et, à défaut, deux en bas du graphe, celle qui cache le moins les réglages mis en avant
      // et la ligne qui les relie (suivie par petits pas).
      const w = tip.offsetWidth, h = tip.offsetHeight, [x, y] = q.at, H = svg.clientHeight;
      const mates = points.filter((r) => r.x.e === q.x.e).map((r) => r.at);
      const own = mates.map(([a, b]) => [a - 9, b - 9, a + 9, b + 9]);
      mates.slice(1).forEach(([a, b], i) => {
        const [c, d] = mates[i], n = Math.ceil(Math.hypot(a - c, b - d) / 6);
        for (let k = 1; k < n; k++) own.push([c + ((a - c) * k) / n - 1, d + ((b - d) * k) / n - 1, c + ((a - c) * k) / n + 1, d + ((b - d) * k) / n + 1]);
      });
      const clamp = (v, max) => Math.max(0, Math.min(v, max));
      const spots = [[x + 18, y - h / 2], [x - 18 - w, y - h / 2], [x - w / 2, y + 26], [x - w / 2, y - 26 - h],
        [x + 16, y + 16], [x - 16 - w, y + 16], [x + 16, y - 16 - h], [x - 16 - w, y - 16 - h],
        [width - w - 4, H - h - 50], [40, H - h - 50]].map(([a, b], i) => {
        const p = [clamp(a, width - w), clamp(b, H - h)];
        return { p, cost: overlap([p[0], p[1], p[0] + w, p[1] + h], own) * 10 + Math.abs(p[0] - a) + Math.abs(p[1] - b) + (i < 8 ? i : 200) };
      }).sort((a, b) => a.cost - b.cost);
      tip.style.left = `${Math.round(spots[0].p[0])}px`;
      tip.style.top = `${Math.round(spots[0].p[1])}px`;
    }

    function nearest(ev, reach) {
      const box = svg.getBoundingClientRect(), k = width / box.width;
      const x = (ev.clientX - box.left) * k, y = (ev.clientY - box.top) * k;
      let best = null, d = reach;
      for (const q of points) {
        const r = Math.hypot(q.at[0] - x, q.at[1] - y);
        if (r < d) { d = r; best = q; }
      }
      return best && { e: best.x.e, p: best.x.p };
    }

    plot.addEventListener("pointermove", (ev) => {
      if (ev.pointerType === "touch" || pinned || tip.contains(ev.target)) return;
      activate(nearest(ev, 26));
    });
    plot.addEventListener("pointerleave", () => { if (!pinned) activate(null); });
    plot.addEventListener("click", (ev) => {
      if (tip.contains(ev.target)) return;
      const q = nearest(ev, 34);
      pin(q && pinned && pinned.p === q.p ? null : q);
    });
    document.addEventListener("pointerdown", (ev) => { if (pinned && !card.contains(ev.target)) pin(null); });
    // La souris ne donne pas le focus à un point : le focus vient donc toujours du clavier.
    plot.addEventListener("mousedown", (ev) => { if (!tip.contains(ev.target)) ev.preventDefault(); });
    plot.addEventListener("focusin", (ev) => {
      const g = ev.target.closest("[data-p]");
      if (g) { pinned = null; activate({ e: g.dataset.e, p: g.dataset.p }); }
    });
    plot.addEventListener("focusout", () => { if (!pinned) activate(null); });
    card.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") return pin(null);
      const g = ev.target.closest && ev.target.closest("[data-p]");
      if (!g) return;
      const i = points.findIndex((q) => q.node === g);
      const to = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, Home: 0, End: points.length - 1 }[ev.key];
      if (to === undefined || !points[to]) return;
      ev.preventDefault();
      g.setAttribute("tabindex", "-1");
      points[to].node.setAttribute("tabindex", "0");
      points[to].node.focus();
      pinned = null;
      activate({ e: points[to].x.e, p: points[to].x.p });
    });

    function buildLegend() {
      const items = D.engines.filter((e) => points.some((q) => q.x.e === e.id)).map((e) => {
        const b = el("button", { type: "button", "data-e": e.id, "aria-pressed": "false" }, icon(e), e.name);
        b.addEventListener("pointerenter", (ev) => { if (ev.pointerType !== "touch" && !pinned) activate({ e: e.id, p: null }); });
        b.addEventListener("pointerleave", () => { if (!pinned) activate(null); });
        b.addEventListener("focus", () => { if (!pinned && b.matches(":focus-visible")) activate({ e: e.id, p: null }); });
        b.addEventListener("blur", () => { if (!pinned) activate(null); });
        b.addEventListener("click", () => pin(pinned && pinned.e === e.id && !pinned.p ? null : { e: e.id, p: null }));
        return el("li", {}, b);
      });
      const key = legend.querySelector(".key-frontier");
      legend.replaceChildren(...items, ...(key ? [key] : []));
    }

    const seg = card.querySelector("[data-zoom]");
    if (seg) segment(seg, (i) => { zoom = i === 1; pinned = null; render(); });

    function render() { draw(); buildLegend(); activate(pinned, true); }
    new ResizeObserver(() => { if (Math.round(plot.clientWidth) !== width) draw(); }).observe(plot);
    return {
      render, activate: (what) => { if (!pinned) activate(what); },
      /** Met deux réglages en avant, et les montre même si leur version est ancienne. */
      pair(a, b) { extra = new Set([a, b]); rest = { set: [a, b] }; pinned = null; render(); },
    };
  }

  // ------------------------------------------------------------------ comparaison

  /** Deux listes de réglages : le même des deux côtés les échange. ``done`` reçoit la nouvelle paire.
   *  Renvoie une fonction qui impose une paire. */
  function buildPair(selects, start, done) {
    let now = start;
    const show = () => {
      selects.forEach((s, i) => {
        s.value = now[i];
        const old = s.parentNode.querySelector(".ico");
        if (old) old.replaceWith(icon(M.engine(M.get(now[i]).e)));
      });
      done(now);
    };
    selects.forEach((s, i) => s.addEventListener("change", () => {
      const other = 1 - i;
      if (s.value === now[other]) now = now.map((_, k) => now[1 - k]);
      else now = now.map((p, k) => (k === i ? s.value : p));
      show();
    }));
    show();
    return (pair) => { now = pair; show(); };
  }

  const percent = (n) => (D.lang === "fr" ? `${n}\u202f%` : `${n}%`);
  const pairHash = ([a, b]) => `#a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`;

  function buildDuel(box) {
    const selects = [...box.querySelectorAll("select[data-side]")];
    const q = (name) => box.querySelector(`[data-${name}]`);
    const ahead = q("ahead"), open = q("open");
    box.querySelector(".pickers").hidden = false;
    box.querySelector(".pair").hidden = true;
    buildPair(selects, selects.map((s) => s.value), (now) => {
      const two = (cell, values) => cell.replaceChildren(...values.map((v, i) => el("span", {}, icon(M.engine(M.get(now[i]).e)), el("b", {}, v))));
      const x = duel(M, now[0], now[1], [Number(ahead.dataset.ahead)]);
      q("gap").textContent = x.gap;
      q("verdict").textContent = x.verdict;
      q("ci").textContent = x.ci;
      two(q("time"), x.time);
      two(ahead, [x.ahead[0], 100 - x.ahead[0]].map(percent));
      open.href = open.href.split("#")[0] + pairHash(now);
    });
  }

  // ------------------------------------------------------------------ mise en route

  document.querySelectorAll("[data-tools]").forEach(buildPicker);
  const charts = [...document.querySelectorAll("[data-chart]")].filter((c) => c.querySelector(".plot svg")).map(buildChart);
  function refresh() {
    pickers.forEach((u) => u());
    updateTables();
    charts.forEach((c) => c.render());
  }
  refresh();
  document.querySelectorAll("[data-duel]").forEach(buildDuel);
  document.querySelectorAll("[data-lead] a[data-p]").forEach((a) => {
    const what = { e: M.get(a.dataset.p).e, p: a.dataset.p };
    a.addEventListener("pointerenter", (ev) => { if (ev.pointerType !== "touch") charts.forEach((c) => c.activate(what)); });
    a.addEventListener("pointerleave", () => charts.forEach((c) => c.activate(null)));
    a.addEventListener("focus", () => { if (a.matches(":focus-visible")) charts.forEach((c) => c.activate(what)); });
    a.addEventListener("blur", () => charts.forEach((c) => c.activate(null)));
  });
  global.Etalon = { M, duel, ranks, rankText, num, el, icon, percent, buildPair, pairHash, charts };     // pour comparer.js

  // Les étiquettes sont placées d'après la largeur des mots : on redessine quand la police est là.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => charts.forEach((c) => c.render()));
})(this);

/* Étalon : menu des versions, classements recalculés et graphe interactif.
 *
 * Sans ce script, les pages restent complètes : tableaux et graphe des versions actuelles, dessinés
 * par site/build.py. Avec lui, le lecteur ajoute ou retire des versions, et le graphe répond au
 * survol, au toucher et au clavier. Aucune ressource extérieure, aucun envoi : le choix des versions
 * reste dans le navigateur, le temps de la visite (sessionStorage).
 *
 * Les données viennent du bloc JSON « etalon-data » de la page. Les textes aussi : ce fichier n'en
 * contient aucun. Les calculs (rangs, frontière) suivent les mêmes règles que build.py ;
 * tests/test_site.py compare les deux.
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
        p, cells: [x.label, x.tt, num(d, x.v, 2, true),
          i ? num(d, x.v - m.get(fr[i - 1]).v, 2, true) : "\u2014",
          g ? `[${num(d, g[0], 2, true)}${d.sep}${num(d, g[1], 2, true)}]` : "\u2014",
          g ? num(d, g[2], 2) : "\u2014", g ? (g[0] > 0 ? t.yes : t.no) : ""],
      };
    });
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { model, ranks, frontier, frontierRows, rankText };
    return;
  }

  // ------------------------------------------------------------------ page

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

  const visible = () => D.players.filter((x) => shown.has(x.e)).map((x) => x.p);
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
    const s = el("span", { class: "ico", "aria-hidden": "true" });
    s.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16">${mark(e.shape, 8, 8, "mark")}</svg>`;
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
        f.append(el("label", { class: `fam-${e.family}` }, box, icon(e), el("span", {}, e.name)));
      }
      return f;
    };
    const reset = el("button", { type: "button", class: "reset" }, T.reset);
    reset.addEventListener("click", () => { shown = new Set(defaults); changed(place); });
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
        b.disabled = shown.size === 1 && shown.has(e);      // il en reste toujours une
      }
      reset.disabled = shown.size === defaults.length && defaults.every((e) => shown.has(e));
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
        i === 0 ? el("td", { class: `key fam-${M.engine(M.get(p).e).family}` }, el("span", { class: "dot" }), c)
          : el("td", { class: i < 6 ? "n" : null }, c)))));
    }
  }

  // ------------------------------------------------------------------ graphe

  const ruler = document.createElement("canvas").getContext("2d");
  function textWidth(s, weight) {
    ruler.font = `${weight || 400} 12px system-ui, -apple-system, "Segoe UI", sans-serif`;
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
    const zoom = card.dataset.chart === "zoom";
    const plot = card.querySelector(".plot"), legend = card.querySelector("ul.legend");
    const uid = `c-${card.dataset.chart}`;
    const tip = el("div", { class: "tip", "aria-hidden": "true" });
    let points = [], svg = null, width = 0, pinned = null, active = null;
    plot.classList.remove("static");

    function draw() {
      width = Math.round(plot.clientWidth);
      if (!width) return;
      const narrow = width < 620;
      const W = width, H = narrow ? 400 : Math.max(430, Math.min(500, Math.round(W / 2)));
      const L = narrow ? 34 : 62, R = narrow ? 12 : 26, TOP = narrow ? 34 : 36, B = narrow ? 46 : 52;
      // L'échelle compte toutes les versions mesurées : ajouter une version ne déplace pas les autres.
      const anchor = M.get(D.anchor);
      const all = D.players.filter((x) => x.c !== null && (!zoom || x.v >= anchor.v));
      const pts = all.filter((x) => shown.has(x.e)).sort((a, b) => a.c - b.c);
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
        out.push(`<line class="${zero ? "axis" : "grid"}" x1="${L}" x2="${W - R}" y1="${f(Y(v))}" y2="${f(Y(v))}"/>`,
          `<text class="tick" x="${L - 7}" y="${f(Y(v) + 4)}" text-anchor="end">${num(D, zero ? 0 : v, step < 1 ? 1 : 0, !zero)}</text>`);
      }
      const every = (W - L - R) / (hi - lo) < 52 ? 2 : 1;
      for (let k = lo; k <= hi; k++) {
        const c = 10 ** k, x = f(X(c));
        const lab = c >= 1000 ? `${num(D, c / 1000, 0)}\u202fs` : `${num(D, c, Math.max(0, -k))}\u202fms`;
        out.push(`<line class="axis" x1="${x}" x2="${x}" y1="${H - B}" y2="${H - B + 5}"/>`);
        if ((k - lo) % every === 0) out.push(`<text class="tick" x="${x}" y="${H - B + 18}" text-anchor="middle">${lab}</text>`);
      }
      D.budgets.forEach(([b, lab]) => {
        if (!(lo < lg(b) && lg(b) <= hi)) return;
        out.push(`<line class="budget" x1="${f(X(b))}" x2="${f(X(b))}" y1="${TOP - 8}" y2="${H - B}"/>`);
        if (!narrow) out.push(`<text class="budget-label" x="${f(X(b) + 4)}" y="${TOP - 12}">\u2264 ${lab}</text>`);
      });
      out.push(`<line class="axis" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>`,
        `<text class="axis-title" x="${f((L + W - R) / 2)}" y="${H - 8}" text-anchor="middle">${esc(narrow ? T.x_short : T.x)}</text>`,
        narrow ? `<text class="axis-title" x="2" y="14">${esc(T.y)}</text>`
          : `<text class="axis-title" transform="translate(15 ${f((TOP + H - B) / 2)}) rotate(-90)" text-anchor="middle">${esc(T.y)}</text>`);

      const front = frontier(M, visible()).filter((p) => pts.some((x) => x.p === p)).map(M.get);
      if (front.length) {
        out.push(`<path class="frontier" d="M${f(X(front[0].c))},${f(Y(front[0].v))}${front.slice(1)
          .map((x) => ` H${f(X(x.c))} V${f(Y(x.v))}`).join("")} H${W - R}"/>`);
      }

      const xy = new Map(pts.map((x) => [x.p, [X(x.c), Y(x.v)]]));
      const around = (list) => list.map((x) => { const [a, b] = xy.get(x.p); return [a - 7, b - 7, a + 7, b + 7]; });
      const whisk = (list) => list.filter((x) => x.lo !== null).map((x) => [X(x.c) - 1, Y(x.hi), X(x.c) + 1, Y(x.lo)]);
      const bounds = [L, TOP - 6, W - 4, H - B];
      const byEngine = D.engines.filter((e) => shown.has(e.id)).map((e) => ({ e, list: pts.filter((x) => x.e === e.id) }))
        .filter((g) => g.list.length);

      // Ligne qui relie les réglages d'un même moteur : visible seulement au survol.
      for (const { e, list } of byEngine) {
        if (list.length > 1) {
          out.push(`<polyline class="trail fam-${e.family}" data-e="${esc(e.id)}" points="${list
            .map((x) => xy.get(x.p).map(f).join(",")).join(" ")}"/>`);
        }
      }
      const rk = ranks(M, visible());
      pts.forEach((x, i) => {
        const e = M.engine(x.e), [a, b] = xy.get(x.p);
        out.push(`<g class="pt fam-${e.family}" data-p="${esc(x.p)}" data-e="${esc(x.e)}" role="img" tabindex="${i ? -1 : 0}" aria-label="${esc(x.tip)}">`,
          x.lo !== null && x.hi > x.lo ? `<line class="whisker" x1="${f(a)}" x2="${f(a)}" y1="${f(Y(x.lo))}" y2="${f(Y(x.hi))}"/>` : "",
          `<circle class="halo" cx="${f(a)}" cy="${f(b)}" r="11"/>`, mark(e.shape, a, b, "mark", narrow ? 1 : 1.1), "</g>");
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

      plot.innerHTML = `<svg class="pareto live" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="group" aria-labelledby="${uid}">`
        + `<title id="${uid}">${esc(zoom ? T.title_zoom : T.title)}</title>${out.join("")}</svg>`;
      svg = plot.firstElementChild;
      plot.append(tip);
      points = pts.map((x) => ({ x, at: xy.get(x.p), node: svg.querySelector(`[data-p="${CSS.escape(x.p)}"]`), rank: rk[x.p], front: front.includes(x) }));
      if (pinned && !shown.has(pinned.e)) pinned = null;
      active = null;
      activate(pinned);
    }

    // Mise en avant : ``what`` = {e: moteur, p: réglage ou null} ; null rend le graphe à l'état de repos.
    function activate(what) {
      if (active && what && active.e === what.e && active.p === what.p) return;
      if (!active && !what) return showTip(null);
      active = what;
      svg.classList.toggle("focus", !!what);
      svg.querySelectorAll("[data-e]").forEach((n) => n.classList.toggle("on", !!what && n.dataset.e === what.e));
      points.forEach((q) => q.node.classList.toggle("cur", !!what && q.x.p === what.p));
      legend.querySelectorAll("button").forEach((b) => {
        b.classList.toggle("off", !!what && b.dataset.e !== what.e);
        b.setAttribute("aria-pressed", String(!!pinned && b.dataset.e === pinned.e));
      });
      showTip(what && what.p ? points.find((q) => q.x.p === what.p) : null);
    }

    function pin(what) {
      pinned = what;
      active = null;
      if (what) activate(what);
      else { active = {}; activate(null); }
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
      const items = D.engines.filter((e) => shown.has(e.id) && points.some((q) => q.x.e === e.id)).map((e) => {
        const b = el("button", { type: "button", "data-e": e.id, "aria-pressed": "false" }, icon(e), e.name);
        b.addEventListener("pointerenter", (ev) => { if (ev.pointerType !== "touch" && !pinned) activate({ e: e.id, p: null }); });
        b.addEventListener("pointerleave", () => { if (!pinned) activate(null); });
        b.addEventListener("focus", () => { if (!pinned && b.matches(":focus-visible")) activate({ e: e.id, p: null }); });
        b.addEventListener("blur", () => { if (!pinned) activate(null); });
        b.addEventListener("click", () => pin(pinned && pinned.e === e.id && !pinned.p ? null : { e: e.id, p: null }));
        return el("li", { class: `fam-${e.family}` }, b);
      });
      const key = legend.querySelector(".key-frontier");
      legend.replaceChildren(...items, ...(key ? [key] : []));
    }

    new ResizeObserver(() => { if (Math.round(plot.clientWidth) !== width) draw(); }).observe(plot);
    return () => { draw(); buildLegend(); activate(pinned); };
  }

  // ------------------------------------------------------------------ mise en route

  document.querySelectorAll("[data-tools]").forEach(buildPicker);
  const charts = [...document.querySelectorAll("[data-chart]")].filter((c) => c.querySelector(".plot svg")).map(buildChart);
  function refresh() {
    pickers.forEach((u) => u());
    updateTables();
    charts.forEach((draw) => draw());
  }
  refresh();
})(this);

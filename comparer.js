/* Étalon, page Comparer : refait la page pour les deux réglages choisis, et garde la paire dans l'adresse.
 * Chargé après etalon.js (données, écart, graphe) et plateau.js (plateaux). Les calculs suivent ceux de
 * gabarits/pages/comparer.py ; tests/test_site.py compare les deux. */
(function (global) {
  "use strict";

  const LIMITS = [1, 2, 5, 10, 15, 20, 30, 50];
  const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, k) => values[k]);

  /** Tout ce que la page dit d'une paire, en plus de l'écart. ``E`` : les fonctions d'etalon.js ; ``t`` : les textes. */
  function details(E, m, p, q, t) {
    const d = m.data, at = new Map(d.players.map((x, i) => [x.p, i])), i = at.get(p), j = at.get(q), n = d.players.length;
    const older = new Set(d.engines.filter((e) => e.older).map((e) => e.id));
    const a = m.get(p), b = m.get(q), thousands = (x) => x.toLocaleString("en").replace(/,/g, d.lang === "fr" ? "\u202f" : ",");
    const rk = E.ranks(m, d.players.filter((x) => !older.has(x.e) || x.p === p || x.p === q).map((x) => x.p));
    const faster = ["", ""];
    if (a.c && b.c) {
      const r = Math.max(a.c, b.c) / Math.min(a.c, b.c);
      if (r >= 1.15) faster[b.c < a.c ? 1 : 0] = fill(t.faster, { x: r < 3 ? E.num(d, r, 1) : thousands(Math.round(r)) });
    }
    const match = d.matches.find(([x, y]) => (x === i && y === j) || (x === j && y === i));
    const [lo, hi] = [Math.min(i, j), Math.max(i, j)];
    const [known, same] = d.replies[lo * n - (lo * (lo + 1)) / 2 + (hi - lo - 1)];
    const x = m.diff(p, q) || [0, 0], gap = a.v - b.v;
    const top = LIMITS.find((v) => v >= Math.max(Math.abs(x[0]), Math.abs(x[1]), Math.abs(gap)));
    const one = d.openings[i] || {}, two = d.openings[j] || {};
    return {
      rank: [E.rankText(rk[p]), E.rankText(rk[q])], faster, character: [d.character[i], d.character[j]],
      direct: !match ? "" : fill(t.direct, { v: E.num(d, match[0] === i ? match[3] : -match[3], 2, true), h: E.num(d, match[4], 2), n: thousands(match[2]) }),
      replies: known ? fill(t.replies_v, { x: Math.round((100 * same) / known), n: known }) : "",
      openings: Object.keys(one).filter((r) => two[r] && one[r] !== two[r]).sort((r, s) => s - r).map((r) => [r, one[r], two[r]]),
      line: [top, ...[x[0], x[1], gap].map((v) => (50 + (50 * v) / top).toFixed(1))],
    };
  }

  if (typeof module === "object" && module.exports) { module.exports = { details }; return; }

  const E = global.Etalon, P = global.EtalonPlateau, box = document.querySelector("[data-compare]");
  if (!E || !P || !box) return;
  const { M, el, icon } = E, D = M.data, t = {};
  for (const [k, v] of Object.entries(box.dataset)) if (/^t[A-Z]/.test(k)) t[k[1].toLowerCase() + k.slice(2)] = v;
  const q = (name) => document.querySelector(`[data-${name}]`);
  const engine = (p) => M.engine(M.get(p).e);
  const who = (p) => el("span", { class: "who" }, icon(engine(p)), M.get(p).label);
  const selects = [...box.querySelectorAll("select[data-side]")];
  const copy = q("copy");
  let copied = "";

  function show([a, b]) {
    const both = [a, b], odds = [...document.querySelectorAll("[data-ahead]")];
    const x = E.duel(M, a, b, odds.map((o) => Number(o.dataset.ahead))), y = details(E, M, a, b, t);
    E.charts.forEach((c) => c.pair(a, b));
    q("gap").textContent = x.gap;
    q("verdict").textContent = x.verdict;
    q("ci").textContent = x.ci;
    const [top, lo, hi, at] = y.line, line = q("line");
    line.querySelector(".ci").style.cssText = `left:${lo}%;right:${(100 - hi).toFixed(1)}%`;
    line.querySelector("b").style.left = `${at}%`;
    q("scale").replaceChildren(...[`\u2212${top}`, "0", `+${top}`].map((s) => el("span", {}, s)));
    q("ends").replaceChildren(...[b, a].map((p) => el("span", {}, fill(t.side, { a: M.get(p).label }))));

    document.querySelectorAll("[data-name]").forEach((th) => th.replaceChildren(who(both[th.dataset.name])));
    const row = (key, cells) => {
      const tr = document.querySelector(`[data-row="${key}"]`), tds = tr.querySelectorAll("td");
      tr.hidden = !cells[0];
      cells.forEach((c, i) => tds[i].replaceChildren(...[].concat(c)));
    };
    row("score", both.map((p) => M.get(p).vt));
    row("rank", y.rank);
    row("time", x.time.map((s, i) => [s, el("small", {}, y.faster[i])]));
    row("direct", [y.direct]);
    row("replies", [y.replies]);
    y.character[0].forEach((_, i) => row(`c${i}`, y.character.map((c) => c[i])));

    q("heads").replaceChildren(who(a), who(b));
    odds.forEach((o, i) => {
      const n = x.ahead[i], [left, right] = o.querySelectorAll("b"), bars = o.querySelectorAll("i");
      left.textContent = E.percent(n);
      right.textContent = E.percent(100 - n);
      bars[0].className = `fam-${engine(a).family}`;
      bars[0].style.width = `${n}%`;
      bars[1].className = `fam-${engine(b).family}${engine(a).family === engine(b).family ? " twin" : ""}`;
    });

    const figure = (p, r, play) => {
      const f = el("figure", {}, el("figcaption", {}, who(p), el("b", {}, play)));
      f.insertAdjacentHTML("afterbegin", P.board(P.START, P.parsePlay(play), `${r[0]}-${r[1]} : ${play}`));
      return f;
    };
    q("openings").replaceChildren(...(y.openings.length ? y.openings.map(([r, one, two]) =>
      el("div", { class: "roll" }, el("h3", {}, `${r[0]}-${r[1]}`), figure(a, r, one), figure(b, r, two))) : [el("p", {}, t.noopening)]));

    const hash = E.pairHash(both);
    try { history.replaceState(null, "", hash); } catch (err) { /* page ouverte dans un cadre qui le refuse */ }
    copied = fill(t.text, { a: M.get(a).label, b: M.get(b).label, gap: x.gap, ci: x.ci, verdict: x.verdict, ta: x.time[0], tb: x.time[1],
      url: document.querySelector('link[rel="canonical"]').href + hash });
  }

  /** La paire demandée par l'adresse, ou null. */
  function asked() {
    const h = new URLSearchParams(location.hash.slice(1));
    const pair = [h.get("a"), h.get("b")].filter((p) => D.players.some((x) => x.p === p));
    return pair.length === 2 && pair[0] !== pair[1] ? pair : null;
  }
  const choose = E.buildPair(selects, asked() || selects.map((s) => s.value), show);
  addEventListener("hashchange", () => { const pair = asked(); if (pair) choose(pair); });

  copy.hidden = false;
  const label = copy.textContent;
  copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(copied); } catch (err) {      // ancien navigateur, ou page ouverte depuis le disque
      const area = el("textarea", { readonly: true, style: "position:fixed;opacity:0" });
      area.value = copied;
      document.body.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    copy.textContent = t.copied;
    setTimeout(() => { copy.textContent = label; }, 1600);
  });
})(this);

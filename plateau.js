/* Étalon : un plateau de backgammon en SVG, le même dessin que site/gabarits/plateau.py, qui l'explique ;
 * tests/test_site.py compare les deux. Chargé seulement par les pages qui dessinent des positions. */
(function (global) {
  "use strict";

  const CW = 26, D = 22, EDGE = 9, BAR = 24, GAP = 34;
  const W = 2 * EDGE + 12 * CW + BAR, H = 2 * EDGE + 10 * D + GAP;
  const HALF = [0, 0, 0, 0, 0, 5, 0, 3, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0];
  const START = [HALF, HALF];                      // (adversaire, joueur au trait), comme core/board.py

  const g = (x) => String(Number(x.toPrecision(6)));
  const f = (x) => x.toFixed(1);
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" }[c]));

  function px(p) {
    const right = EDGE + 6 * CW + BAR;
    if (p <= 6) return W - EDGE - (p - 0.5) * CW;
    if (p <= 12) return EDGE + 6 * CW - (p - 6.5) * CW;
    if (p <= 18) return EDGE + (p - 12.5) * CW;
    return right + (p - 18.5) * CW;
  }

  function py(p, k) {
    const off = EDGE + D / 2 + Math.min(k, 4) * D;
    return p <= 12 ? H - off : off;
  }

  function stack(p, n, cls) {
    let out = "";
    for (let k = 0; k < Math.min(n, 5); k++) out += `<circle class="${cls}" cx="${g(px(p))}" cy="${g(py(p, k))}" r="${g(D / 2 - 1)}"/>`;
    if (n > 5) out += `<text class="${cls}-n" x="${g(px(p))}" y="${g(py(p, 4) + 4)}" text-anchor="middle">${n}</text>`;
    return out;
  }

  function arrow([x1, y1], [x2, y2]) {
    const mid = H / 2, bend = Math.abs(y1 - y2) < 2 * D ? 0.55 : 0.2;
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2 + (mid - (y1 + y2) / 2) * bend * 1.6;
    const dx = x2 - cx, dy = y2 - cy, n = Math.sqrt(dx * dx + dy * dy) || 1;
    const ex = x2 - (dx / n) * (D / 2 + 2), ey = y2 - (dy / n) * (D / 2 + 2), ux = dx / n, uy = dy / n;
    const head = [[ex, ey], [ex - 8 * ux + 4.6 * uy, ey - 8 * uy - 4.6 * ux], [ex - 8 * ux - 4.6 * uy, ey - 8 * uy + 4.6 * ux]];
    return `<path class="bd-line" d="M${f(x1)},${f(y1)} Q${f(cx)},${f(cy)} ${f(ex - 5 * ux)},${f(ey - 5 * uy)}"/>`
      + `<polygon class="bd-head" points="${head.map(([a, b]) => `${f(a)},${f(b)}`).join(" ")}"/>`;
  }

  /** ``position`` : [adversaire, joueur au trait] avant le coup ; ``moves`` : [[départ, arrivée], …]. */
  function board(position, moves, title) {
    const opp = [...position[0]], me = [...position[1]];
    for (const [a, b] of moves) {
      me[a - 1]--;
      if (b >= 1) {
        if (opp[24 - b] === 1) { opp[24 - b] = 0; opp[24]++; }
        me[b - 1]++;
      }
    }
    const barX = (EDGE + 6 * CW + EDGE + 6 * CW + BAR) / 2;
    let out = `<svg class="bd" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">`
      + `<rect class="bd-frame" x="1" y="1" width="${W - 2}" height="${H - 2}" rx="5"/>`
      + `<rect class="bd-bar" x="${EDGE + 6 * CW}" y="${EDGE}" width="${BAR}" height="${H - 2 * EDGE}"/>`;
    for (let p = 1; p <= 24; p++) {
      const x = px(p), up = p <= 12;
      const base = up ? H - EDGE : EDGE, tip = up ? H - EDGE - 4.7 * D : EDGE + 4.7 * D;
      out += `<polygon class="bd-pt${p % 2}" points="${g(x - CW / 2)},${g(base)} ${g(x)},${g(tip)} ${g(x + CW / 2)},${g(base)}"/>`;
    }
    const left = {}, came = {};
    let ghosts = "", arrows = "";
    for (const [a, b] of moves) {
      const k = a <= 24 ? me[a - 1] + (left[a] || 0) : 0;
      left[a] = (left[a] || 0) + 1;
      const start = a <= 24 ? [px(a), py(a, k)] : [EDGE + 6 * CW + BAR / 2, H / 2 + D];
      if (b < 1) continue;
      const j = me[b - 1] - 1 - (came[b] || 0);
      came[b] = (came[b] || 0) + 1;
      ghosts += `<circle class="bd-ghost" cx="${g(start[0])}" cy="${g(start[1])}" r="${g(D / 2 - 2)}"/>`;
      arrows += arrow(start, [px(b), py(b, j)]);
    }
    for (let p = 1; p <= 24; p++) {
      if (me[p - 1]) out += stack(p, me[p - 1], "bd-me");
      if (opp[p - 1]) out += stack(25 - p, opp[p - 1], "bd-op");
    }
    for (const [n, cls, y] of [[me[24], "bd-me", H / 2 + D], [opp[24], "bd-op", H / 2 - D]]) {
      if (!n) continue;
      out += `<circle class="${cls}" cx="${g(barX)}" cy="${g(y)}" r="${g(D / 2 - 1)}"/>`;
      if (n > 1) out += `<text class="${cls}-n" x="${g(barX)}" y="${g(y + 4)}" text-anchor="middle">${n}</text>`;
    }
    return `${out}${ghosts}${arrows}</svg>`;
  }

  /** « 24/18 13/11(2) » : [[24, 18], [13, 11], [13, 11]]. */
  function parsePlay(play) {
    const out = [];
    for (let part of play.split(/\s+/)) {
      if (!part || part === "\u2014") continue;
      let n = 1;
      const m = part.match(/^(.*)\((\d+)\)$/);
      if (m) { part = m[1]; n = Number(m[2]); }
      const pts = part.replace(/\*/g, "").split("/").map((x) => (x === "bar" ? 25 : x === "off" ? 0 : Number(x)));
      for (let i = 0; i < n; i++) out.push([pts[0], pts[pts.length - 1]]);
    }
    return out;
  }

  const api = { START, board, parsePlay };
  if (typeof module === "object" && module.exports) module.exports = api;
  else global.EtalonPlateau = api;
})(this);

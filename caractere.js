/* Étalon, pages des moteurs : nomme les points du caractère, et montre un réglage sur les quatre règles à la
 * fois, au survol, au toucher ou depuis la liste des réglages. Sans ce script, chaque point garde son titre. */
(function () {
  "use strict";
  const box = document.querySelector("[data-character]");
  if (!box) return;

  const strips = [...box.querySelectorAll(".strip")].map((node) => {
    const track = node.querySelector(".track");
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.setAttribute("aria-hidden", "true");
    track.append(tag);
    return { node, track, tag, marks: [...track.querySelectorAll("[data-p]")] };
  });
  const keys = [...box.querySelectorAll(".keys button")];
  box.querySelector(".keys").hidden = false;
  strips.forEach((s) => s.marks.forEach((m) => m.removeAttribute("title")));      // l'étiquette remplace le titre
  let pinned = null;

  /** Écrit le nom des réglages du moteur au-dessus de leur point, sur deux rangs, quand la place le permet. */
  function label() {
    for (const { track, marks } of strips) {
      track.querySelectorAll(".name").forEach((n) => n.remove());
      const width = track.clientWidth, own = marks.filter((m) => m.tagName === "B");
      const x = new Map(own.map((m) => [m, (parseFloat(m.style.left) / 100) * width]));
      const rows = [[], []];
      for (const m of own) {
        const n = document.createElement("span");
        n.className = "name";
        n.textContent = m.dataset.n;
        n.setAttribute("aria-hidden", "true");
        track.append(n);
        const w = n.offsetWidth, c = x.get(m);
        // Au-dessus du point ; sinon au rang du haut, relié par un trait qui ne doit rien traverser.
        const at = Math.max(0, Math.min(width - w, c - w / 2)), free = (row) => rows[row].every(([a, b]) => at > b + 5 || at + w < a - 5);
        const clear = rows[0].every(([a, b]) => c < a - 2 || c > b + 2);
        const row = free(0) && rows[1].every(([, , p]) => p < at - 2 || p > at + w + 2) ? 0 : free(1) && clear ? 1 : -1;
        if (row < 0) { n.remove(); continue; }                     // pas de place : le survol le dira
        rows[row].push([at, at + w, c]);
        n.style.left = `${at.toFixed(1)}px`;
        n.dataset.row = row;
        if (row) {
          const line = document.createElement("span");
          line.className = "name stem";
          line.style.left = `${c.toFixed(1)}px`;
          track.append(line);
        }
      }
    }
  }

  function show(p) {
    box.classList.toggle("focus", !!p);
    keys.forEach((k) => k.setAttribute("aria-pressed", String(k.dataset.p === p)));
    for (const { track, tag, marks } of strips) {
      const m = marks.find((x) => x.dataset.p === p);
      marks.forEach((x) => x.classList.toggle("on", x === m));
      tag.hidden = !m;
      if (!m) continue;
      const strong = document.createElement("strong");
      strong.textContent = m.dataset.v;
      tag.replaceChildren(`${m.dataset.n} `, strong);
      const width = track.clientWidth, c = (parseFloat(m.style.left) / 100) * width;
      tag.style.left = `${Math.max(0, Math.min(width - tag.offsetWidth, c - tag.offsetWidth / 2)).toFixed(1)}px`;
    }
  }

  function nearest({ track, marks }, ev, reach) {
    const r = track.getBoundingClientRect(), x = ev.clientX - r.left;
    let best = null, d = reach;
    for (const m of marks) {
      // À distance égale, les points du moteur passent avant les repères gris.
      const gap = Math.abs((parseFloat(m.style.left) / 100) * r.width - x) - (m.tagName === "B" ? 2 : 0);
      if (gap < d) { d = gap; best = m; }
    }
    return best && best.dataset.p;
  }

  for (const s of strips) {
    s.track.addEventListener("pointermove", (ev) => { if (ev.pointerType !== "touch" && !pinned) show(nearest(s, ev, 14)); });
    s.track.addEventListener("pointerleave", () => { if (!pinned) show(null); });
    s.track.addEventListener("click", (ev) => {
      const p = nearest(s, ev, 26);
      pinned = p === pinned ? null : p;
      show(pinned);
    });
  }
  keys.forEach((k) => {
    k.addEventListener("pointerenter", (ev) => { if (ev.pointerType !== "touch" && !pinned) show(k.dataset.p); });
    k.addEventListener("pointerleave", () => { if (!pinned) show(null); });
    k.addEventListener("click", () => { pinned = pinned === k.dataset.p ? null : k.dataset.p; show(pinned); });
  });
  document.addEventListener("pointerdown", (ev) => { if (pinned && !box.contains(ev.target)) { pinned = null; show(null); } });
  box.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { pinned = null; show(null); } });

  let width = 0;
  new ResizeObserver(() => { if (box.clientWidth !== width) { width = box.clientWidth; label(); show(pinned); } }).observe(box);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(label);
})();

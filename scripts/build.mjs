// Builds the profile drawing set: assets/<sheet>-light.svg and assets/<sheet>-dark.svg,
// plus the revision list inside README.md. Inputs: data/profile.json, data/prs.json, data/sprites.json.
// Lettering is Hershey Sans (plotter) and EMS Tech (hand redlines), baked to stroked paths,
// so every SVG renders identically through GitHub's image proxy with no font loading.
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const hershey = require("hersheytext");

const SPR = JSON.parse(fs.readFileSync("data/sprites.json", "utf8"));
const PRS = JSON.parse(fs.readFileSync("data/prs.json", "utf8"));
const P = JSON.parse(fs.readFileSync("data/profile.json", "utf8"));

// ---------------------------------------------------------------- tokens
const THEMES = {
  light: { ground: "#fbfcfd", grid: "#edf2f8", ink: "#1a1d21", soft: "#525c68", cons: "#8fb8de", mark: "#c8281e", trim: "#cfd8e3" },
  dark: { ground: "#0f356b", grid: "#16427e", ink: "#eef4ff", soft: "#b7cdec", cons: "#4f86cf", mark: "#ffc24a", trim: "#2b5c9f" },
};

// "Drawn" date: the latest revision activity, so the sheet only changes when the record does.
const DRAWN = PRS.map((p) => p.merged || p.opened).sort().pop() || "2026-11-29";
const REV_LETTERS = "ABCDEFGHJKLMNPRTUVWY"; // drawing convention skips I, O, Q, S, X, Z
const revLetter = (i) => (i < REV_LETTERS.length ? REV_LETTERS[i] : REV_LETTERS[Math.floor(i / REV_LETTERS.length) - 1] + REV_LETTERS[i % REV_LETTERS.length]);
const REVS = PRS.map((p, i) => ({ ...p, rev: revLetter(i) }));
const LATEST_REV = REVS.length ? REVS[REVS.length - 1].rev : "-";

const r = (n) => Math.round(n * 10) / 10;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ---------------------------------------------------------------- lettering
const FONT = {
  plot: hershey.getFontData("hershey_sans_1"),
  bold: hershey.getFontData("hershey_sans_med"),
  hand: hershey.getFontData("ems_tech"),
};
const CAP = { plot: 662, bold: 662, hand: 677 };
const WEIGHT = { plot: 0.085, bold: 0.12, hand: 0.1 };
// Hershey Sans punctuation sits high and reads as a dash at small sizes; redraw it on the baseline.
const sq = (x, y, s = 34) => `M ${x} ${y} L ${x + s} ${y} L ${x + s} ${y + s} L ${x} ${y + s} L ${x} ${y}`;
const PUNCT = {
  ".": { width: 252, d: sq(105, 8) },
  ":": { width: 252, d: `${sq(105, 8)} ${sq(105, 300)}` },
  ",": { width: 252, d: `${sq(105, 20)} M 139 20 L 105 -90` },
};
const MISSING = new Set();
const glyph = (font, ch) => {
  const g = (font !== "hand" && PUNCT[ch]) || FONT[font].getChar(ch);
  if (!g) MISSING.add(`${font}:${ch}`);
  return g || FONT[font].getChar("?");
};

function measure(str, font = "plot", size = 10) {
  let w = 0;
  for (const ch of str) w += glyph(font, ch)?.width ?? 378;
  return (w * size) / CAP[font];
}

function fit(str, maxW, font = "plot", size = 10) {
  if (measure(str, font, size) <= maxW) return str;
  let s = str;
  while (s.length > 1 && measure(s + "...", font, size) > maxW) s = s.slice(0, -1);
  return s.trimEnd() + "...";
}

let clock = 0; // running animation clock, reset per sheet
function text(str, x, y, { size = 10, font = "plot", anchor = "start", cls = "ink", at, sw } = {}) {
  const s = size / CAP[font];
  const w = measure(str, font, size);
  let cx = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
  let d = "";
  for (const ch of str) {
    const g = glyph(font, ch);
    if (g?.d) d += g.d.replace(/([ML])\s*(-?[\d.]+)\s+(-?[\d.]+)/g, (_, c, gx, gy) => `${c}${r(cx + gx * s)} ${r(y - gy * s)}`);
    cx += (g?.width ?? 378) * s;
  }
  if (!d) return "";
  const delay = at ?? clock;
  return `<path class="t ${cls}" d="${d}" pathLength="1" style="--d:${delay.toFixed(2)}s;stroke-width:${r(sw ?? size * WEIGHT[font])}"/>`;
}

// ---------------------------------------------------------------- linework
const path = (d, cls = "ink w2", at = clock) => `<path class="l ${cls}" d="${d}" pathLength="1" style="--d:${at.toFixed(2)}s"/>`;
const line = (x1, y1, x2, y2, cls, at) => path(`M${r(x1)} ${r(y1)}L${r(x2)} ${r(y2)}`, cls, at);
const box = (x, y, w, h, cls, at) => path(`M${r(x)} ${r(y)}h${r(w)}v${r(h)}h${r(-w)}Z`, cls, at);
const solid = (d, cls = "fill", at = clock) => `<path class="f ${cls}" d="${d}" style="--d:${at.toFixed(2)}s"/>`;

function arrow(x, y, dir) {
  // filled dimension arrowhead with its tip at (x, y)
  const L = 6, W = 1.8;
  const pts = { up: [[0, 0], [-W, L], [W, L]], down: [[0, 0], [-W, -L], [W, -L]], left: [[0, 0], [L, -W], [L, W]], right: [[0, 0], [-L, -W], [-L, W]] }[dir];
  return solid(`M${pts.map(([a, b]) => `${r(x + a)} ${r(y + b)}`).join("L")}Z`);
}

function dimV(x, y1, y2, label, extFrom) {
  let o = line(extFrom - 3, y1, x - 4, y1, "ink w1") + line(extFrom - 3, y2, x - 4, y2, "ink w1");
  o += line(x, y1, x, y2, "ink w1") + arrow(x, y1, "up") + arrow(x, y2, "down");
  const my = (y1 + y2) / 2;
  o += `<g transform="rotate(-90 ${r(x - 6)} ${r(my)})">${text(label, x - 6, my, { size: 9, anchor: "middle" })}</g>`;
  return o;
}

function dimH(y, x1, x2, label, extFrom) {
  let o = line(x1, extFrom + 3, x1, y + 4, "ink w1") + line(x2, extFrom + 3, x2, y + 4, "ink w1");
  o += line(x1, y, x2, y, "ink w1") + arrow(x1, y, "left") + arrow(x2, y, "right");
  o += text(label, (x1 + x2) / 2, y - 4, { size: 9, anchor: "middle" });
  return o;
}

function sprite(name, x, y, u, { step = 0.016 } = {}) {
  const grid = SPR.sprites[name];
  let out = "";
  const start = clock;
  grid.forEach((row, j) => {
    let runs = "";
    for (let i = 0; i < row.length; ) {
      const c = row[i];
      if (c < 0) { i++; continue; }
      let k = i;
      while (k < row.length && row[k] === c) k++;
      runs += `<rect x="${r(x + i * u)}" y="${r(y + j * u)}" width="${r((k - i) * u + 0.1)}" height="${r(u + 0.4)}" fill="${SPR.palette[c]}"/>`;
      i = k;
    }
    if (runs) out += `<g class="f" shape-rendering="crispEdges" style="--d:${(start + j * step).toFixed(2)}s">${runs}</g>`;
  });
  return out;
}
const spriteSize = (name, u) => [SPR.sprites[name][0].length * u, SPR.sprites[name].length * u];

function triangle(cx, cy, size, cls = "ink w1") {
  const h = size * 0.9;
  return path(`M${r(cx)} ${r(cy - h * 0.62)}L${r(cx + size / 2)} ${r(cy + h * 0.38)}L${r(cx - size / 2)} ${r(cy + h * 0.38)}Z`, cls);
}

// ---------------------------------------------------------------- sheet frame
function frame(W, H, cols, rowsN) {
  let o = `<rect x="0" y="0" width="${W}" height="${H}" fill="var(--ground)"/>`;
  const m = 22, iw = W - 2 * m, ih = H - 2 * m;
  // drafting grid at the sprite pixel unit
  let g = "";
  for (let x = m + 10; x < W - m; x += 10) g += `M${x} ${m}V${H - m}`;
  for (let y = m + 10; y < H - m; y += 10) g += `M${m} ${y}H${W - m}`;
  o += `<path d="${g}" stroke="var(--grid)" stroke-width="0.5" fill="none"/>`;
  clock = 0;
  o += box(6, 6, W - 12, H - 12, "trim w1", 0);
  o += box(m, m, iw, ih, "ink w3", 0.05);
  // zone markers
  for (let i = 0; i < cols; i++) {
    const x0 = m + (iw / cols) * i, xc = x0 + iw / cols / 2;
    if (i) o += line(x0, 6, x0, m, "ink w1", 0.2) + line(x0, H - m, x0, H - 6, "ink w1", 0.2);
    o += text(String(i + 1), xc, 17.5, { size: 7, anchor: "middle", at: 0.25 }) + text(String(i + 1), xc, H - 10.5, { size: 7, anchor: "middle", at: 0.25 });
  }
  for (let j = 0; j < rowsN; j++) {
    const y0 = m + (ih / rowsN) * j, yc = y0 + ih / rowsN / 2 + 3.5;
    if (j) o += line(6, y0, m, y0, "ink w1", 0.2) + line(W - m, y0, W - 6, y0, "ink w1", 0.2);
    const L = "ABCDEFGH"[j];
    o += text(L, 14, yc, { size: 7, anchor: "middle", at: 0.25 }) + text(L, W - 14, yc, { size: 7, anchor: "middle", at: 0.25 });
  }
  // centring marks
  o += line(W / 2, 6, W / 2, m + 8, "ink w2", 0.3) + line(W / 2, H - 6, W / 2, H - m - 8, "ink w2", 0.3);
  o += line(6, H / 2, m + 8, H / 2, "ink w2", 0.3) + line(W - 6, H / 2, W - m - 8, H / 2, "ink w2", 0.3);
  return o;
}

function svg(W, H, theme, title, desc, body) {
  const t = THEMES[theme];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">
<title id="t">${esc(title)}</title><desc id="d">${esc(desc)}</desc>
<style>
svg{--ground:${t.ground};--grid:${t.grid};--ink:${t.ink};--soft:${t.soft};--cons:${t.cons};--mark:${t.mark};--trim:${t.trim}}
.l,.t{fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1;stroke-dashoffset:0;animation:plot .9s cubic-bezier(.16,1,.3,1) var(--d,0s) backwards}
.t{animation-duration:.6s}
.f{animation:pop .2s steps(1,end) var(--d,0s) backwards}
@keyframes plot{from{stroke-dashoffset:1}}
@keyframes pop{from{opacity:0}}
.ink{stroke:var(--ink)}.soft{stroke:var(--soft)}.cons{stroke:var(--cons)}.mark{stroke:var(--mark)}.trim{stroke:var(--trim)}
.w1{stroke-width:.6}.w2{stroke-width:1}.w3{stroke-width:1.8}
.fill{fill:var(--ink)}.fmark{fill:var(--mark)}
@media (prefers-reduced-motion:reduce){.l,.t,.f{animation:none}}
</style>
${body}
</svg>
`;
}

// ---------------------------------------------------------------- A-01 general arrangement
function sheetA01() {
  const W = 1000, H = 660;
  let o = frame(W, H, 8, 6);

  // --- orthographic views of the character, one shared baseline
  const u = 5, base = 402;
  const views = [
    ["front", 128, "FRONT"],
    ["front34", 243, "3/4"],
    ["side", 358, "SIDE"],
    ["back", 473, "REAR"],
  ];
  const tallest = Math.max(...views.map(([n]) => spriteSize(n, u)[1]));
  const front = SPR.sprites.front;
  const eyeRow = 10, beltRow = 31; // rows on the front sprite: glasses, waistband
  const yTop = base - tallest, yEye = base - front.length * u + eyeRow * u + u / 2, yBelt = base - front.length * u + beltRow * u;
  clock = 0.35;
  for (const y of [yTop, yEye, yBelt, base]) o += line(52, y, 540, y, "cons w1", clock);
  clock = 0.6;
  for (const [n, cx, label] of views) {
    const [w, h] = spriteSize(n, u);
    o += sprite(n, cx - w / 2, base - h, u);
    o += text(label, cx, base + 47, { size: 10, anchor: "middle", font: "bold", at: 1.3 });
  }
  o += text("VIEW A", 236, base + 64, { size: 8, anchor: "end", font: "bold", at: 1.35 }) + text("TURNAROUND   SCALE 5:1   (1 PX = 5 UNITS)", 244, base + 64, { size: 7.5, cls: "soft", at: 1.35 });
  clock = 1.2;
  const [fw, fh] = spriteSize("front", u);
  o += dimV(62, base - fh, base, `${front.length}`, 128 - fw / 2);
  for (const [n, cx] of views) {
    const [w] = spriteSize(n, u);
    o += dimH(base + 22, cx - w / 2, cx + w / 2, `${SPR.sprites[n][0].length}`, base);
  }

  // --- revisions block (top right)
  const rx = 612, ry = 34, rw = 354, rh = 21;
  const shown = REVS.slice(-3);
  const rows = shown.length + 2, c1 = rx + 28, c3 = rx + rw - 104;
  clock = 0.4;
  o += box(rx, ry, rw, rh * rows, "ink w2");
  o += text("REVISIONS", rx + rw / 2, ry + 14.5, { size: 9, anchor: "middle", font: "bold" });
  o += line(rx, ry + rh, rx + rw, ry + rh, "ink w1") + line(rx, ry + rh * 2, rx + rw, ry + rh * 2, "ink w2");
  for (const x of [c1, c3]) o += line(x, ry + rh, x, ry + rh * rows, "ink w1");
  o += text("REV", (rx + c1) / 2, ry + rh + 14.5, { size: 7.5, anchor: "middle" });
  o += text("UPSTREAM PULL REQUEST", c1 + 7, ry + rh + 14.5, { size: 7.5 });
  o += text("STATUS", c3 + 7, ry + rh + 14.5, { size: 7.5 });
  clock = 1.5;
  shown.forEach((p, i) => {
    const y = ry + rh * (i + 2), ty = y + 14.5;
    if (i) o += line(rx, y, rx + rw, y, "ink w1");
    const flag = p.state === "merged" ? "ink" : "mark";
    o += triangle((rx + c1) / 2, y + rh / 2 + 1, 14, `${flag} w1`) + text(p.rev, (rx + c1) / 2, y + rh / 2 + 4.2, { size: 6.5, anchor: "middle", cls: flag });
    const desc = `${p.repo.split("/")[1]} #${p.number}  ${p.title.replace(/^\w+(\([^)]*\))?:\s*/, "")}`;
    o += text(fit(desc, c3 - c1 - 12, "plot", 8), c1 + 7, ty, { size: 8 });
    o += p.state === "merged"
      ? text("MERGED", c3 + 7, ty, { size: 8, font: "bold" })
      : text("in review", c3 + 7, ty + 0.5, { size: 9, font: "hand", cls: "mark" });
  });
  if (REVS.length > shown.length) o += text(`+ ${REVS.length - shown.length} EARLIER: SEE SHEET A-05`, rx + rw, ry + rh * rows + 12, { size: 7, anchor: "end", cls: "soft", at: 1.7 });

  // --- detail views of the props
  clock = 0.9;
  P.details.forEach((d, i) => {
    const cx = 640 + i * 126, cy = 232, R = 50;
    o += path(`M${cx - R} ${cy}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0`, "ink w2", 0.8 + i * 0.1);
    const g = SPR.sprites[d.sprite];
    const uu = Math.min(76 / g[0].length, 76 / g.length);
    o += sprite(d.sprite, cx - (g[0].length * uu) / 2, cy - (g.length * uu) / 2, uu, { step: 0.02 });
    o += text(`DETAIL ${d.letter}`, cx, cy + R + 18, { size: 9, anchor: "middle", font: "bold", at: 1.4 });
    d.lines.forEach((ln, k) => (o += text(ln, cx, cy + R + 32 + k * 12, { size: 8, anchor: "middle", cls: "soft", at: 1.45 })));
  });

  // --- general notes
  clock = 1.6;
  const nx = 596, ny = 356;
  o += text("NOTES", nx, ny, { size: 9, font: "bold" });
  const notes = [
    "1. ALL DIMENSIONS IN PIXELS.",
    "2. FIGURE AND DETAILS DRAWN FROM THE 2025 BANNER.",
    "3. SELECTED WORK ON SHEETS A-02 TO A-04.",
    "4. REVISIONS LIST UPSTREAM PULL REQUESTS.",
  ];
  notes.forEach((n, i) => (o += text(n, nx, ny + 16 + i * 13, { size: 7.5 })));

  // --- parts list (stack)
  const px = 40, py = 484, pw = 520, prh = 17;
  clock = 1.1;
  o += box(px, py, pw, prh * (P.parts.length + 2), "ink w2");
  o += text("PARTS LIST", px + pw / 2, py + 12.5, { size: 9, anchor: "middle", font: "bold" });
  o += line(px, py + prh, px + pw, py + prh, "ink w1") + line(px, py + prh * 2, px + pw, py + prh * 2, "ink w2");
  const q1 = px + 40, q2 = px + pw - 110;
  o += line(q1, py + prh, q1, py + prh * (P.parts.length + 2), "ink w1") + line(q2, py + prh, q2, py + prh * (P.parts.length + 2), "ink w1");
  o += text("ITEM", px + 20, py + prh + 12.5, { size: 7.5, anchor: "middle" }) + text("PART", q1 + 8, py + prh + 12.5, { size: 7.5 }) + text("USED FOR", q2 + 8, py + prh + 12.5, { size: 7.5 });
  clock = 1.7;
  P.parts.forEach(([part, use], i) => {
    const y = py + prh * (i + 2);
    if (i) o += line(px, y, px + pw, y, "ink w1");
    o += text(String(i + 1), px + 20, y + 12.2, { size: 8.5, anchor: "middle" }) + text(part, q1 + 8, y + 12.2, { size: 8.5 }) + text(use, q2 + 8, y + 12.2, { size: 8.5 });
  });

  // --- title block (bottom right)
  const tx = 596, ty = 444, tw = 370, th = 182;
  const R = [0, 62, 90, 118, 146, 182].map((v) => ty + v);
  const split = tx + tw - 96, mid = tx + 196, q = [tx + 112, tx + 196, tx + 283];
  clock = 1.0;
  o += box(tx, ty, tw, th, "ink w3");
  o += line(tx, R[1], tx + tw, R[1], "ink w2") + line(split, R[0], split, R[1], "ink w2");
  for (const y of [R[2], R[3], R[4]]) o += line(tx, y, tx + tw, y, "ink w1");
  o += line(mid, R[2], mid, R[4], "ink w1");
  for (const x of q) o += line(x, R[4], x, R[5], "ink w1");
  clock = 1.25;
  const cell = (k, v, x, y0, size = 9) => text(k, x + 7, y0 + 10, { size: 6.5, cls: "soft" }) + text(v, x + 7, y0 + 23, { size });
  o += text("TITLE", tx + 7, R[0] + 11, { size: 6.5, cls: "soft" });
  o += text(P.name.toUpperCase(), tx + 10, R[0] + 49, { size: 24, font: "bold", sw: 2.2 });
  o += text("SHEET", split + 7, R[0] + 11, { size: 6.5, cls: "soft" });
  o += text("A-01", split + 48, R[0] + 49, { size: 22, font: "bold", anchor: "middle", sw: 2.1 });
  o += cell("DESCRIPTION", `${P.role.toUpperCase()}, ${P.company.toUpperCase()}`, tx, R[1], 9.5);
  o += cell("LOCATION", P.location.toUpperCase(), tx, R[2]) + cell("PORTFOLIO", P.siteLabel, mid, R[2]);
  o += cell("GITHUB", "Vrund4591", tx, R[3]) + cell("DRAWING", "GENERAL ARRANGEMENT", mid, R[3], 8);
  const cells = [["DRAWN", DRAWN], ["SCALE", "5:1"], ["UNITS", "PX"], ["REV", LATEST_REV]];
  cells.forEach(([k, v], i) => {
    const x = i ? q[i - 1] : tx;
    o += text(k, x + 7, R[4] + 12, { size: 6.5, cls: "soft" }) + text(v, x + 7, R[4] + 28, { size: 10 });
  });

  const desc = `Engineering-drawing sheet A-01. Front, three-quarter, side and rear views of Vrund Patel's pixel-art character, 20 by 46 pixels at 5:1. Details of a laptop, a camera and a potted plant. Revisions: ${REVS.map((p) => `${p.rev} ${p.repo}#${p.number} ${p.state}`).join("; ")}. Parts list: ${P.parts.map((p) => p[0]).join("; ")}. Title block: ${P.name}, ${P.role}, ${P.company}, ${P.location}, ${P.siteLabel}.`;
  return { W, H, title: `${P.name} - general arrangement (sheet A-01)`, desc, body: o };
}


// ---------------------------------------------------------------- shared marks
function arrowRight(x, y, len, cls = "ink w2", at = clock) {
  return line(x, y, x + len, y, cls, at) + path(`M${r(x + len - 6)} ${r(y - 3.5)}L${r(x + len)} ${r(y)}L${r(x + len - 6)} ${r(y + 3.5)}`, cls, at);
}

function cloud(x, y, w, h, s = 7, cls = "mark w2") {
  // revision cloud: outward scallops, clockwise round the rectangle
  const nx = Math.max(2, Math.round(w / (s * 2))), ny = Math.max(1, Math.round(h / (s * 2)));
  const sx = w / nx, sy = h / ny;
  let d = `M${r(x)} ${r(y)}`;
  for (let i = 0; i < nx; i++) d += `a${r(sx / 2)} ${r(sx / 2)} 0 0 1 ${r(sx)} 0`;
  for (let i = 0; i < ny; i++) d += `a${r(sy / 2)} ${r(sy / 2)} 0 0 1 0 ${r(sy)}`;
  for (let i = 0; i < nx; i++) d += `a${r(sx / 2)} ${r(sx / 2)} 0 0 1 ${r(-sx)} 0`;
  for (let i = 0; i < ny; i++) d += `a${r(sy / 2)} ${r(sy / 2)} 0 0 1 0 ${r(-sy)}`;
  return path(d, cls);
}

const fitSize = (str, maxW, font, size) => Math.min(size, (size * maxW) / measure(str, font, size));


// ---------------------------------------------------------------- project drawings
const circle = (cx, cy, R, cls = "ink w2", at = clock) => path(`M${r(cx - R)} ${r(cy)}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0`, cls, at);
const labelBox = (x, y, w, h, label, sub, at) =>
  box(x, y, w, h, "ink w2", at) + text(label, x + w / 2, y + (sub ? h / 2 - 1 : h / 2 + 3.5), { size: 9, anchor: "middle", at: (at ?? clock) + 0.3 }) +
  (sub ? text(sub, x + w / 2, y + h / 2 + 10, { size: 6.5, anchor: "middle", cls: "soft", at: (at ?? clock) + 0.35 }) : "");
function cylinder(x, y, w, h, at = clock) {
  const rx = w / 2, ry = 7;
  return path(`M${x} ${y + ry}a${rx} ${ry} 0 1 0 ${w} 0a${rx} ${ry} 0 1 0 ${-w} 0M${x} ${y + ry}V${y + h - ry}a${rx} ${ry} 0 0 0 ${w} 0V${y + ry}`, "ink w2", at);
}
const wire = (pts, cls = "ink w1", at = clock) => path(`M${pts.map(([a, b]) => `${r(a)} ${r(b)}`).join("L")}`, cls, at);

const DIAGRAMS = {
  // RMC case study: Next.js -> NestJS (REST, JWT, RBAC) with Sales/Purchase, Lab and Accounting modules
  // over a 116-model Postgres schema; Redis cache, Socket.io dispatch feed, Puppeteer invoices.
  rmc() {
    let o = "";
    clock = 0.5;
    o += labelBox(48, 92, 84, 32, "NEXT.JS", "ANT DESIGN 6");
    o += labelBox(48, 150, 84, 32, "SOCKET.IO", "/DISPATCH");
    o += box(160, 58, 208, 144, "ink w3", 0.55);
    o += text("NESTJS API", 172, 75, { size: 9, font: "bold", at: 0.8 }) + text("REST / JWT / RBAC", 356, 75, { size: 6.5, anchor: "end", cls: "soft", at: 0.8 });
    const mods = [["SALES / PURCHASE", "ORDER-TO-CASH"], ["LAB", "IS-STANDARD TESTS"], ["ACCOUNTING", "GST / LEDGERS"]];
    mods.forEach(([m, sub], i) => (o += labelBox(172, 84 + i * 39, 184, 32, m, sub, 0.7 + i * 0.1)));
    o += labelBox(398, 50, 92, 28, "REDIS", "CACHE / SESSIONS", 0.6);
    o += cylinder(398, 92, 92, 62, 0.65) + text("POSTGRESQL", 444, 124, { size: 8.5, anchor: "middle", at: 0.95 }) + text("116 MODELS", 444, 137, { size: 6.5, anchor: "middle", cls: "soft", at: 1 });
    o += labelBox(398, 166, 92, 30, "PUPPETEER", "PDF INVOICES", 0.7);
    clock = 1.15;
    o += wire([[132, 108], [160, 108]]) + arrow(160, 108, "right");
    o += wire([[132, 166], [160, 166]]) + arrow(132, 166, "left");
    o += wire([[368, 64], [398, 64]]) + arrow(398, 64, "right");
    for (const i of [0, 1, 2]) o += wire([[356, 100 + i * 39], [382, 100 + i * 39]]);
    o += wire([[382, 100], [382, 178]]) + wire([[382, 123], [398, 123]]) + arrow(398, 123, "right");
    o += wire([[382, 178], [398, 181]]) + arrow(398, 181, "right");
    return { title: "ASSEMBLY: MODULE LAYOUT", svg: o, desc: "Next.js and a Socket.io dispatch feed around a NestJS API with sales and purchase, lab, and accounting modules, over Redis, a 116-model PostgreSQL schema and Puppeteer PDF invoices." };
  },
  // SwasthyaSetu case study: district dashboard over every PHC/CHC; deterministic redistribution engine
  // (FEFO + Haversine) moves near-expiry surplus to a facility about to stock out; Gemini only narrates.
  swasthyasetu() {
    let o = "";
    clock = 0.5;
    o += labelBox(196, 46, 168, 30, "DISTRICT DASHBOARD", "DHO / LIVE OVER SOCKET.IO");
    o += text("ENGINE: FEFO + HAVERSINE", 508, 58, { size: 6.5, anchor: "end", cls: "soft", at: 1.8 }) + text("GEMINI ONLY NARRATES", 508, 68, { size: 6.5, anchor: "end", cls: "soft", at: 1.8 });
    const fac = [["PHC 1", 78], ["PHC 2", 166], ["CHC", 260], ["PHC 3", 354], ["PHC 4", 442]];
    const fy = 114;
    fac.forEach(([name, cx], i) => {
      o += wire([[280, 76], [280, 88], [cx, 88], [cx, fy - 17]], "cons w1", 0.7);
      o += circle(cx, fy, 17, "ink w2", 0.8 + i * 0.05) + text(name, cx, fy + 2.6, { size: 6.5, anchor: "middle", at: 1 + i * 0.05 });
    });
    o += text("NEAR-EXPIRY SURPLUS", 166, fy + 30, { size: 6.5, anchor: "middle", cls: "soft", at: 1.2 });
    o += text("ABOUT TO STOCK OUT", 442, fy + 30, { size: 6.5, anchor: "middle", cls: "soft", at: 1.2 });
    clock = 1.45;
    o += path(`M166 ${fy + 36}C 220 ${fy + 72} 390 ${fy + 72} 442 ${fy + 36}`, "mark w2");
    o += `<g class="f" style="--d:1.6s"><path class="fmark" d="M442 ${fy + 36}l-1.5 7.2l-4.6 -4.9z"/></g>`;
    o += text("redistribute before either happens", 304, fy + 86, { size: 9, anchor: "middle", font: "hand", cls: "mark", at: 1.7 });
    return { title: "SITE PLAN: STOCK FLOW", svg: o, desc: "A district dashboard feeding five facilities, PHC 1 to 4 and a CHC; a redline arrow moves near-expiry surplus from PHC 2 to PHC 4, which is about to stock out. Engine: FEFO plus Haversine; Gemini only narrates." };
  },
  // ParikshaMind case study: React -> FastAPI (session, answer, progress) -> self-hosted Cognee
  // (SQLite + LanceDB + Ladybug graph, local fastembed) -> Groq Llama-3.3-70B; pre-generated question bank.
  parikshamind() {
    let o = "";
    clock = 0.5;
    o += labelBox(48, 82, 86, 34, "LEARNER", "REACT");
    o += labelBox(186, 82, 96, 34, "TUTOR API", "FASTAPI");
    o += labelBox(48, 156, 108, 30, "QUESTION BANK", "PRE-GENERATED", 0.6);
    // the knowledge graph itself
    const gx = 418, gy = 108;
    o += circle(gx, gy, 58, "cons w1", 0.55);
    const ring = [0, 1, 2, 3, 4, 5, 6].map((k) => [gx + 38 * Math.cos(-1.3 + k * 0.9), gy + 34 * Math.sin(-1.3 + k * 0.9)]);
    const outer = [[gx - 50, gy - 16], [gx + 46, gy + 28], [gx + 16, gy - 50]];
    clock = 0.85;
    ring.forEach(([x, y]) => (o += wire([[gx, gy], [x, y]])));
    [[0, 1], [1, 2], [3, 4], [5, 6], [2, 4]].forEach(([a, b]) => (o += wire([ring[a], ring[b]])));
    o += wire([ring[4], outer[0]]) + wire([ring[2], outer[1]]) + wire([ring[0], outer[2]]);
    o += `<g class="f" style="--d:1.05s"><circle cx="${gx}" cy="${gy}" r="5" class="fill"/>${[...ring, ...outer].map(([x, y]) => `<circle cx="${r(x)}" cy="${r(y)}" r="3" fill="var(--ground)" stroke="var(--ink)" stroke-width=".8"/>`).join("")}</g>`;
    o += text("COGNEE GRAPH", gx, gy + 74, { size: 8, anchor: "middle", font: "bold", at: 1.1 });
    o += text("SQLITE / LANCEDB / LADYBUG", gx, gy + 86, { size: 6, anchor: "middle", cls: "soft", at: 1.1 });
    clock = 1.2;
    o += wire([[134, 92], [186, 92]]) + arrow(186, 92, "right") + text("ANSWER", 160, 87, { size: 6, anchor: "middle", cls: "soft" });
    o += wire([[186, 108], [134, 108]]) + arrow(134, 108, "left") + text("NEXT Q", 160, 119, { size: 6, anchor: "middle", cls: "soft" });
    o += wire([[282, 92], [360, 92]]) + arrow(360, 92, "right") + text("REMEMBER", 321, 87, { size: 6, anchor: "middle", cls: "soft" });
    o += path("M362 126C 338 152 300 152 278 118", "mark w2", 1.45) + `<g class="f" style="--d:1.6s"><path class="fmark" d="M278 118l6.4 3.6l-5.6 3.4z"/></g>`;
    o += text("recall weak topics", 322, 162, { size: 8.5, anchor: "middle", font: "hand", cls: "mark", at: 1.6 });
    o += wire([[234, 116], [234, 171], [156, 171]]) + arrow(156, 171, "left") + text("SERVE", 196, 166, { size: 6, anchor: "middle", cls: "soft" });
    return { title: "DIAGRAM: MEMORY LOOP", svg: o, desc: "A learner answers through the FastAPI tutor, which remembers into a self-hosted Cognee knowledge graph (SQLite, LanceDB, Ladybug), recalls weak topics, and serves the next question from a pre-generated bank." };
  },
};

// ---------------------------------------------------------------- A-02..A-04 selected work
function sheetProject(sp) {
  const W = 1000, H = 230;
  let o = frame(W, H, 8, 2);

  // each project gets its own drawing, taken from its case-study architecture
  clock = 0.35;
  const dwg = DIAGRAMS[sp.slug]();
  o += text(dwg.title, 46, 48, { size: 8, font: "bold" });
  o += dwg.svg;

  // title block: name, proof, stack, case-study pointer
  const tx = 530, ty = 34, tw = 436, th = 162;
  const R = [0, 50, 116, 162].map((v) => ty + v), split = tx + tw - 92, mid = tx + 292;
  clock = 0.5;
  o += box(tx, ty, tw, th, "ink w3");
  o += line(tx, R[1], tx + tw, R[1], "ink w2") + line(split, R[0], split, R[1], "ink w2") + line(tx, R[2], tx + tw, R[2], "ink w1") + line(mid, R[2], mid, R[3], "ink w1");
  clock = 0.8;
  o += text("PROJECT", tx + 7, R[0] + 11, { size: 6.5, cls: "soft" });
  o += text(sp.name.toUpperCase(), tx + 10, R[0] + 42, { size: fitSize(sp.name.toUpperCase(), split - tx - 20, "bold", 22), font: "bold", sw: 2 });
  o += text("SHEET", split + 7, R[0] + 11, { size: 6.5, cls: "soft" });
  o += text(sp.id, split + 46, R[0] + 41, { size: 18, font: "bold", anchor: "middle", sw: 1.8 });
  o += text("WHAT IT DOES", tx + 7, R[1] + 11, { size: 6.5, cls: "soft" });
  sp.proof.forEach((ln, i) => (o += text(ln, tx + 10, R[1] + 27 + i * 14.5, { size: 9.5, at: 1.0 + i * 0.08 })));
  o += text("STACK", tx + 7, R[2] + 11, { size: 6.5, cls: "soft" });
  o += text(fit(sp.stack, mid - tx - 18, "plot", 8.5), tx + 10, R[2] + 31, { size: 8.5 });
  o += text("CASE STUDY", mid + 7, R[2] + 11, { size: 6.5, cls: "soft" });
  o += text("OPEN", mid + 10, R[2] + 28, { size: 10, font: "bold", at: 1.3 }) + arrowRight(mid + 48, R[2] + 24, 34, "ink w2", 1.35);
  const slug = `/case-studies/${sp.slug}`;
  o += text(slug, mid + 10, R[2] + 40, { size: fitSize(slug, tx + tw - mid - 18, "plot", 6.5), cls: "soft", at: 1.4 });

  const desc = `Sheet ${sp.id}: ${sp.name}. ${sp.proof.join(" ")} Stack: ${sp.stack}. Drawing: ${dwg.desc} Links to the case study.`;
  return { W, H, title: `${sp.name} (sheet ${sp.id})`, desc, body: o };
}

// ---------------------------------------------------------------- A-05 revisions
function sheetRevisions() {
  const rh = 30, top = 98, n = Math.max(REVS.length, 1), W = 1000, H = top + rh * (n + 1) + 66;
  let o = frame(W, H, 8, Math.max(2, Math.round((H - 44) / 100)));
  const merged = REVS.filter((p) => p.state === "merged").length, open = REVS.length - merged;
  clock = 0.35;
  o += text("REVISIONS", 46, 62, { size: 20, font: "bold", sw: 1.9 });
  o += text("UPSTREAM PULL REQUESTS, OLDEST FIRST", 46, 80, { size: 8, cls: "soft" });
  o += text(`${merged} MERGED`, 954, 62, { size: 13, font: "bold", anchor: "end", sw: 1.4 });
  o += text(`${open} in review`, 954, 82, { size: 12, font: "hand", anchor: "end", cls: "mark" });

  const tx = 40, tw = 920, xs = [tx, tx + 44, tx + 244, tx + 604, tx + 710, tx + tw];
  clock = 0.6;
  o += box(tx, top, tw, rh * (n + 1), "ink w2");
  o += line(tx, top + rh, tx + tw, top + rh, "ink w2");
  for (const x of xs.slice(1, -1)) o += line(x, top, x, top + rh * (n + 1), "ink w1");
  ["REV", "REPOSITORY", "PULL REQUEST", "OPENED", "STATUS"].forEach((h, i) => (o += text(h, i ? xs[i] + 9 : (xs[0] + xs[1]) / 2, top + 19, { size: 8, anchor: i ? "start" : "middle" })));
  clock = 1.1;
  if (!REVS.length) o += text("NO REVISIONS YET", tx + tw / 2, top + rh + 20, { size: 10, anchor: "middle", cls: "soft" });
  REVS.forEach((p, i) => {
    const y = top + rh * (i + 1), ty = y + 19.5;
    clock = 1.1 + i * 0.12;
    if (i) o += line(tx, y, tx + tw, y, "ink w1");
    const flag = p.state === "merged" ? "ink" : "mark";
    o += triangle((xs[0] + xs[1]) / 2, y + rh / 2 + 1, 18, `${flag} w1`) + text(p.rev, (xs[0] + xs[1]) / 2, y + rh / 2 + 5, { size: 8, anchor: "middle", cls: flag });
    o += text(fit(p.repo, xs[2] - xs[1] - 16, "plot", 10), xs[1] + 9, ty, { size: 10 });
    o += text(fit(`#${p.number}  ${p.title.replace(/^\w+(\([^)]*\))?:\s*/, "")}`, xs[3] - xs[2] - 16, "plot", 10), xs[2] + 9, ty, { size: 10 });
    o += text(p.opened, xs[3] + 9, ty, { size: 9 });
    if (p.state === "merged") o += text("MERGED", xs[4] + 9, ty, { size: 10, font: "bold" }) + text(p.merged, xs[5] - 9, ty, { size: 8.5, anchor: "end", cls: "soft" });
    else {
      const lw = measure("in review", "hand", 12);
      o += text("in review", xs[4] + 22, ty + 1, { size: 12, font: "hand", cls: "mark" }) + cloud(xs[4] + 13, y + 7.5, lw + 18, rh - 15, 5, "mark w1");
    }
  });
  o += text("NOTE: REDRAWN DAILY FROM THE GITHUB API BY .github/workflows/refresh.yml", tx, H - 34, { size: 7.5, cls: "soft", at: 1.6 });
  o += text(`SHEET A-05   REV ${LATEST_REV}   ${DRAWN}`, tx + tw, H - 34, { size: 7.5, anchor: "end", cls: "soft", at: 1.6 });

  const desc = `Sheet A-05, revisions: ${merged} merged and ${open} in review. ${REVS.map((p) => `${p.rev}: ${p.repo} pull request ${p.number}, ${p.title}, opened ${p.opened}, ${p.state === "merged" ? `merged ${p.merged}` : "in review"}`).join(". ")}.`;
  return { W, H, title: "Upstream pull requests (sheet A-05)", desc, body: o };
}

// ---------------------------------------------------------------- A-06 issued for
function sheetIssued() {
  const W = 1000, H = 236;
  let o = frame(W, H, 8, 2);
  clock = 0.35;
  o += text("APPROVALS", 46, 50, { size: 8, font: "bold" });
  P.stamps.forEach((lines, i) => {
    const cx = 140 + i * 172, cy = 132, w = 156, h = 92, rot = [-4, 3, -2][i];
    clock = 0.8 + i * 0.25;
    const head = lines[0].toUpperCase();
    let g = box(cx - w / 2, cy - h / 2, w, h, "mark w3") + box(cx - w / 2 + 5, cy - h / 2 + 5, w - 10, h - 10, "mark w1");
    g += text(head, cx, cy - 6, { size: fitSize(head, w - 24, "bold", 15), font: "bold", anchor: "middle", cls: "mark", sw: 1.7 });
    lines.slice(1).forEach((l, k) => (g += text(l.toUpperCase(), cx, cy + 14 + k * 12, { size: fitSize(l.toUpperCase(), w - 24, "plot", 8.5), anchor: "middle", cls: "mark" })));
    o += `<g transform="rotate(${rot} ${cx} ${cy})">${g}</g>`;
  });

  const tx = 596, ty = 34, tw = 370, th = 168;
  const R = [0, 40, 72, 104, 136, 168].map((v) => ty + v), q = [tx + 150, tx + 260];
  clock = 0.5;
  o += box(tx, ty, tw, th, "ink w3");
  for (const y of R.slice(1, -1)) o += line(tx, y, tx + tw, y, y === R[1] ? "ink w2" : "ink w1");
  for (const x of q) o += line(x, R[4], x, R[5], "ink w1");
  clock = 0.9;
  o += text("ISSUED FOR", tx + 7, R[0] + 11, { size: 6.5, cls: "soft" });
  o += text("HIRE AND COLLABORATION", tx + 10, R[0] + 31, { size: 13, font: "bold", sw: 1.4 });
  const cell = (k, v, y0) => text(k, tx + 7, y0 + 11, { size: 6.5, cls: "soft" }) + text(v, tx + 10, y0 + 26, { size: 10 });
  o += cell("EMAIL", P.email, R[1]) + cell("LINKEDIN", P.linkedin.replace("https://", ""), R[2]) + cell("PORTFOLIO", P.siteLabel, R[3]);
  [["STATUS", "END OF SET"], ["SHEET", "A-06"], ["REV", LATEST_REV]].forEach(([k, v], i) => {
    const x = i ? q[i - 1] : tx;
    o += text(k, x + 7, R[4] + 11, { size: 6.5, cls: "soft" }) + text(v, x + 10, R[4] + 26, { size: 10, font: i ? "plot" : "bold" });
  });
  const desc = `Sheet A-06, issued for hire and collaboration. Approval stamps: ${P.stamps.map((s) => s.join(", ")).join("; ")}. Contact: ${P.email}, ${P.linkedin}, ${P.site}.`;
  return { W, H, title: "Approvals and contact (sheet A-06)", desc, body: o };
}

// ---------------------------------------------------------------- README revision log
function writeReadmeLog() {
  const start = "<!-- revisions:start -->", end = "<!-- revisions:end -->";
  const readme = fs.readFileSync("README.md", "utf8");
  if (!readme.includes(start)) return;
  const rows = REVS.map((p) => `| ${p.rev} | [${p.repo}#${p.number}](${p.url}) | ${esc(p.title).replace(/\|/g, "\\|")} | ${p.state === "merged" ? `merged ${p.merged}` : "in review"} |`);
  const table = ["| Rev | Pull request | Title | Status |", "| --- | --- | --- | --- |", ...rows].join("\n");
  const next = readme.replace(new RegExp(`${start}[\\s\\S]*?${end}`), `${start}\n${table}\n${end}`);
  if (next !== readme) fs.writeFileSync("README.md", next);
}

// ---------------------------------------------------------------- write
const SHEETS = {
  "a01-general-arrangement": sheetA01,
  ...Object.fromEntries(P.sheets.map((sp) => [`${sp.id.toLowerCase().replace("-", "")}-${sp.slug}`, () => sheetProject(sp)])),
  "a05-revisions": sheetRevisions,
  "a06-issued-for": sheetIssued,
};
fs.mkdirSync("assets", { recursive: true });
for (const [file, make] of Object.entries(SHEETS)) {
  for (const theme of Object.keys(THEMES)) {
    const s = make();
    fs.writeFileSync(`assets/${file}-${theme}.svg`, svg(s.W, s.H, theme, s.title, s.desc, s.body));
  }
}
writeReadmeLog();
if (MISSING.size) console.warn(`missing glyphs (drawn as ?): ${[...MISSING].join(" ")}`);
console.log(`built ${Object.keys(SHEETS).length * 2} sheets; latest revision ${LATEST_REV}; drawn ${DRAWN}`);

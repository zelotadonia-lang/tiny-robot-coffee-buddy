// Tiny Robot Coffee Buddy — procedural 1024x1024 PNG, pure TypeScript, no deps.
// Draws one cute tiny robot hugging a big cup of coffee, warm cozy palette.
// Deterministic: same bytes on every run. Writes /output/entry.png.
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;
const img = new Uint8Array(W * H * 3);

// ---------- palette ----------
const INK = [74, 44, 26]; // dark cocoa outline
const CREAM = [255, 249, 239]; // robot body
const CREAM_D = [255, 232, 203]; // belly panel
const TERRA = [217, 108, 63]; // mug / accents
const TERRA_D = [186, 82, 42];
const MUSTARD = [242, 181, 68];
const COFFEE = [107, 58, 31];
const LATTE = [247, 217, 168];
const BLUSH = [245, 150, 130];
const LEAF = [122, 158, 110];

// ---------- canvas helpers ----------
function blend(x: number, y: number, c: number[], a: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const i = (y * W + x) * 3;
  if (a >= 1) {
    img[i] = c[0]; img[i + 1] = c[1]; img[i + 2] = c[2];
  } else {
    img[i] = Math.round(img[i] * (1 - a) + c[0] * a);
    img[i + 1] = Math.round(img[i + 1] * (1 - a) + c[1] * a);
    img[i + 2] = Math.round(img[i + 2] * (1 - a) + c[2] * a);
  }
}

// Fill every pixel in bbox whose 2x2 sub-samples fall inside `inside()`.
function raster(
  x0: number, y0: number, x1: number, y1: number,
  c: number[], alpha: number, inside: (sx: number, sy: number) => boolean,
): void {
  const xa = Math.max(0, Math.floor(x0));
  const xb = Math.min(W - 1, Math.ceil(x1));
  const ya = Math.max(0, Math.floor(y0));
  const yb = Math.min(H - 1, Math.ceil(y1));
  const offs = [0.25, 0.75];
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      let hits = 0;
      for (const oy of offs) for (const ox of offs) if (inside(x + ox, y + oy)) hits++;
      if (hits) blend(x, y, c, (alpha * hits) / 4);
    }
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: number[], a = 1): void {
  raster(cx - rx, cy - ry, cx + rx, cy + ry, c, a, (x, y) => {
    const dx = (x - cx) / rx, dy = (y - cy) / ry;
    return dx * dx + dy * dy <= 1;
  });
}
function circle(cx: number, cy: number, r: number, c: number[], a = 1): void {
  ellipse(cx, cy, r, r, c, a);
}
function ring(cx: number, cy: number, rx: number, ry: number, t: number, c: number[], a = 1): void {
  raster(cx - rx - t, cy - ry - t, cx + rx + t, cy + ry + t, c, a, (x, y) => {
    const dx = (x - cx) / rx, dy = (y - cy) / ry;
    const d2 = dx * dx + dy * dy;
    if (d2 > 1) return false;
    const ix = (x - cx) / (rx - t), iy = (y - cy) / (ry - t);
    return ix * ix + iy * iy >= 1;
  });
}
function roundRect(x: number, y: number, w: number, h: number, r: number, c: number[], a = 1): void {
  raster(x, y, x + w, y + h, c, a, (px, py) => {
    const cx = Math.min(Math.max(px, x + r), x + w - r);
    const cy = Math.min(Math.max(py, y + r), y + h - r);
    const dx = px - cx, dy = py - cy;
    return dx * dx + dy * dy <= r * r && px >= x && px <= x + w && py >= y && py <= y + h;
  });
}
// Rounded rect with a thick outline: draw outline shape, then inner fill.
function rrOutlined(x: number, y: number, w: number, h: number, r: number, t: number, fill: number[], out: number[]): void {
  roundRect(x - t, y - t, w + 2 * t, h + 2 * t, r + t, out);
  roundRect(x, y, w, h, r, fill);
}
function ellipseOutlined(cx: number, cy: number, rx: number, ry: number, t: number, fill: number[], out: number[]): void {
  ellipse(cx, cy, rx + t, ry + t, out);
  ellipse(cx, cy, rx, ry, fill);
}
function poly(pts: number[][], c: number[], a = 1): void {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  raster(x0, y0, x1, y1, c, a, (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}
function capsule(x0: number, y0: number, x1: number, y1: number, w: number, c: number[], a = 1): void {
  const r = w / 2;
  raster(Math.min(x0, x1) - r, Math.min(y0, y1) - r, Math.max(x0, x1) + r, Math.max(y0, y1) + r, c, a, (x, y) => {
    const dx = x1 - x0, dy = y1 - y0;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((x - x0) * dx + (y - y0) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = x0 + t * dx, py = y0 + t * dy;
    const ddx = x - px, ddy = y - py;
    return ddx * ddx + ddy * ddy <= r * r;
  });
}
// Arc stroke (angles in radians, 0 = east, positive clockwise since y grows down).
function arcStroke(cx: number, cy: number, r: number, a0: number, a1: number, t: number, c: number[], a = 1): void {
  raster(cx - r - t, cy - r - t, cx + r + t, cy + r + t, c, a, (x, y) => {
    const dx = x - cx, dy = y - cy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (Math.abs(d - r) > t / 2) return false;
    let ang = Math.atan2(dy, dx);
    if (ang < 0) ang += Math.PI * 2;
    return ang >= a0 && ang <= a1;
  });
}
function heart(cx: number, cy: number, s: number, c: number[], a = 1): void {
  circle(cx - s * 0.36, cy - s * 0.28, s * 0.42, c, a);
  circle(cx + s * 0.36, cy - s * 0.28, s * 0.42, c, a);
  poly([[cx - s * 0.72, cy - s * 0.05], [cx + s * 0.72, cy - s * 0.05], [cx, cy + s * 0.78]], c, a);
}
function sparkle(cx: number, cy: number, s: number, c: number[], a = 1): void {
  poly([[cx, cy - s], [cx + s * 0.28, cy - s * 0.28], [cx + s, cy], [cx + s * 0.28, cy + s * 0.28], [cx, cy + s], [cx - s * 0.28, cy + s * 0.28], [cx - s, cy], [cx - s * 0.28, cy - s * 0.28]], c, a);
}

// ---------- background: warm vertical gradient + glow ----------
for (let y = 0; y < H; y++) {
  const t = y / (H - 1);
  const r = Math.round(255 + (255 - 255) * t);
  const g = Math.round(237 + (214 - 237) * t);
  const b = Math.round(211 + (160 - 211) * t);
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    img[i] = r; img[i + 1] = g; img[i + 2] = b;
  }
}
// soft radial glow behind the robot
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx = (x - 512) / 520, dy = (y - 500) / 520;
    const d2 = dx * dx + dy * dy;
    if (d2 < 1) {
      const a = 0.55 * (1 - d2);
      const i = (y * W + x) * 3;
      img[i] = Math.round(img[i] * (1 - a) + 255 * a);
      img[i + 1] = Math.round(img[i + 1] * (1 - a) + 248 * a);
      img[i + 2] = Math.round(img[i + 2] * (1 - a) + 232 * a);
    }
  }
}

// floor shadow
ellipse(512, 912, 300, 42, [190, 120, 70], 0.35);

// floating decor: sparkles, hearts, coffee beans (sparse, off the main subject)
sparkle(150, 180, 26, MUSTARD);
sparkle(880, 150, 20, MUSTARD);
sparkle(905, 760, 24, TERRA);
sparkle(120, 700, 18, TERRA);
heart(168, 330, 30, TERRA, 0.9);
heart(862, 330, 26, BLUSH, 0.9);
// coffee beans
ellipse(150, 520, 26, 36, COFFEE, 0.9);
capsule(150, 492, 150, 548, 7, [60, 32, 16], 0.9);
ellipse(880, 540, 26, 36, COFFEE, 0.9);
capsule(880, 512, 880, 568, 7, [60, 32, 16], 0.9);

// ---------- robot ----------
// antenna
capsule(512, 214, 512, 148, 14, INK);
circle(512, 140, 12, MUSTARD);
heart(512, 96, 44, TERRA);
// ears
ellipseOutlined(300, 356, 26, 26, 9, MUSTARD, INK);
ellipseOutlined(724, 356, 26, 26, 9, MUSTARD, INK);
// body (behind mug)
rrOutlined(332, 470, 360, 392, 92, 10, CREAM, INK);
// belly panel + buttons
roundRect(396, 606, 232, 196, 48, CREAM_D);
circle(462, 690, 17, TERRA);
circle(512, 690, 17, MUSTARD);
circle(562, 690, 17, LEAF);
// feet
rrOutlined(384, 846, 104, 52, 22, 8, TERRA, INK);
rrOutlined(536, 846, 104, 52, 22, 8, TERRA, INK);
// head
rrOutlined(312, 208, 400, 292, 108, 10, CREAM, INK);
// face: big happy eyes
ellipseOutlined(420, 352, 40, 54, 0, [43, 26, 18], [43, 26, 18]);
ellipseOutlined(604, 352, 40, 54, 0, [43, 26, 18], [43, 26, 18]);
circle(434, 332, 13, [255, 255, 255]);
circle(618, 332, 13, [255, 255, 255]);
circle(408, 372, 6, [255, 255, 255], 0.9);
circle(592, 372, 6, [255, 255, 255], 0.9);
// eyebrows (happy arcs)
arcStroke(420, 306, 34, Math.PI * 1.15, Math.PI * 1.85, 10, INK);
arcStroke(604, 306, 34, Math.PI * 1.15, Math.PI * 1.85, 10, INK);
// blush cheeks
ellipse(366, 424, 30, 18, BLUSH, 0.85);
ellipse(658, 424, 30, 18, BLUSH, 0.85);
// smile
arcStroke(512, 392, 52, Math.PI * 0.15, Math.PI * 0.85, 11, INK);

// ---------- the coffee mug, hugged with both arms ----------
// arms first (behind mug, in front of body)
capsule(348, 636, 428, 716, 54, INK);
capsule(348, 636, 428, 716, 40, CREAM);
capsule(676, 636, 596, 716, 54, INK);
capsule(676, 636, 596, 716, 40, CREAM);
// mug handle (right side)
ring(636, 724, 46, 52, 24, TERRA);
ellipse(636, 724, 24, 30, CREAM); // handle hole shows the body behind
// mug body
rrOutlined(412, 622, 200, 196, 34, 10, TERRA, INK);
// mug band
roundRect(412, 742, 200, 34, 12, MUSTARD);
// coffee surface + latte heart
ellipse(512, 640, 82, 24, COFFEE);
heart(512, 640, 26, LATTE);
// hands gripping the mug
ellipseOutlined(424, 720, 24, 24, 7, CREAM, INK);
ellipseOutlined(600, 720, 24, 24, 7, CREAM, INK);
// steam: two curls + a tiny heart rising from the mug
arcStroke(470, 580, 26, Math.PI * 1.1, Math.PI * 1.9, 9, [255, 255, 255], 0.85);
arcStroke(470, 540, 26, Math.PI * 1.1, Math.PI * 1.9, 9, [255, 255, 255], 0.85);
arcStroke(560, 580, 26, Math.PI * 1.1, Math.PI * 1.9, 9, [255, 255, 255], 0.85);
heart(560, 516, 22, [255, 255, 255], 0.9);

// ---------- PNG encode (filter 0, zlib level 9) ----------
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}
const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0;
  raw.set(img.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // truecolor
ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

mkdirSync("/output", { recursive: true });
writeFileSync("/output/entry.png", png);

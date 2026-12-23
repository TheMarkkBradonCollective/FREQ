// Generates FREQ 1.4.7 app icons and installer art in the shared black / faded-green theme.
// Pure Node (no native deps): rasterizes the FREQ mark, writes multi-size ICO + PNG + NSIS BMPs.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT = path.resolve('desktop/build');
fs.mkdirSync(OUT, { recursive: true });
const C = { black: [11, 13, 11], bg: [8, 10, 8], green: [143, 174, 123], bright: [173, 200, 153], deep: [42, 55, 37], side: [14, 17, 14] };

function inRoundRect(x, y, cx, cy, hw, hh, r) {
  const dx = Math.abs(x - cx) - (hw - r), dy = Math.abs(y - cy) - (hh - r);
  if (dx > 0 && dy > 0) return Math.hypot(dx, dy) <= r;
  return Math.abs(x - cx) <= hw && Math.abs(y - cy) <= hh;
}
function inRing(x, y, cx, cy, r, w) {
  const d = Math.hypot(x - cx, y - cy);
  return Math.abs(d - r) <= w / 2;
}
const BARS = [[19, 28, 4, 10], [26, 22, 4, 22], [33, 17, 4, 30], [40, 24, 4, 16]];

/** Color of the mark at continuous design coordinates (0..64). */
function markColor(x, y) {
  // ring and bars sit on top of the black tile
  if (inRing(x, y, 32, 32, 21, 2.5)) return C.bright;
  for (const [bx, by, bw, bh] of BARS) {
    if (inRoundRect(x, y, bx + bw / 2, by + bh / 2, bw / 2, bh / 2, 2)) return C.bright;
  }
  return null;
}
/** Full icon sample at 0..size, with rounded tile background and a subtle border. */
function sampleIcon(px, py, size) {
  const x = (px / size) * 64, y = (py / size) * 64;
  if (!inRoundRect(x, y, 32, 32, 32, 32, 14)) {
    if (inRoundRect(x, y, 32, 32, 31.2, 31.2, 13.2)) return null;
    return null;
  }
  // border stroke
  const inner = inRoundRect(x, y, 32, 32, 30.5, 30.5, 13.2);
  if (!inner) return [...C.bright.map((v, i) => Math.round(v * 0.5 + C.black[i] * 0.5)), 255];
  const m = markColor(x, y);
  return m ? [...m, 255] : [...C.black, 255];
}

function encodePNG(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32 ? zlib.crc32(td) >>> 0 : crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
let CRC_TABLE = null;
function crc32(buf) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_TABLE[n] = c >>> 0; }
  }
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function renderIcon(size, ss = 4) {
  const buf = Buffer.alloc(size * size * 4);
  const n = ss * ss;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
        const px = sampleIcon(x + (sx + 0.5) / ss, y + (sy + 0.5) / ss, size);
        if (px) { r += px[0]; g += px[1]; b += px[2]; a += 255; }
      }
      const i = (y * size + x) * 4;
      if (a > 0) {
        buf[i] = Math.round(r / (a / 255)); buf[i + 1] = Math.round(g / (a / 255)); buf[i + 2] = Math.round(b / (a / 255));
        buf[i + 3] = Math.round(a / n);
      }
    }
  }
  return encodePNG(size, size, buf);
}

const sizes = [16, 24, 32, 48, 64, 128, 256];
const pngs = sizes.map((s) => renderIcon(s, s <= 32 ? 4 : 3));
// ICO container with PNG entries.
const header = Buffer.alloc(6); header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
const entries = []; let offset = 6 + 16 * sizes.length;
sizes.forEach((s, i) => {
  const e = Buffer.alloc(16);
  e[0] = s >= 256 ? 0 : s; e[1] = s >= 256 ? 0 : s; e[2] = 0; e[3] = 0;
  e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(pngs[i].length, 8); e.writeUInt32LE(offset, 12);
  offset += pngs[i].length; entries.push(e);
});
fs.writeFileSync(path.join(OUT, 'icon.ico'), Buffer.concat([header, ...entries, ...pngs]));
fs.writeFileSync(path.join(OUT, 'icon.png'), pngs[sizes.indexOf(256)]);
for (const s of [32, 48, 64, 128, 256]) fs.writeFileSync(path.join(OUT, `icon-${s}.png`), pngs[sizes.indexOf(s)]);
console.log('icons:', fs.readdirSync(OUT).join(', '));

// ---------- Installer bitmap art (24-bit BMP, bottom-up) ----------
function makeBmp(width, height, paint) {
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const data = Buffer.alloc(rowSize * height);
  const px = (x, y, [r, g, b]) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const row = height - 1 - y;
    const i = row * rowSize + x * 3;
    data[i] = b; data[i + 1] = g; data[i + 2] = r;
  };
  const buf = Buffer.alloc(54 + data.length);
  buf.write('BM', 0); buf.writeUInt32LE(54 + data.length, 2); buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14); buf.writeInt32LE(width, 18); buf.writeInt32LE(height, 22);
  buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28); buf.writeUInt32LE(data.length, 34);
  // paint(x, y, put) in top-down coordinates
  paint(px);
  buf.fill(data, 54);
  return buf;
}

function paintSidebar(w, h) {
  return makeBmp(w, h, (px) => {
    // background: near-black with a charcoal lower block
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      px(x, y, y > h * 0.62 ? C.bg : C.black);
    }
    // top accent line + bottom accent rules
    for (let x = 0; x < w; x++) { px(x, 0, C.green); px(x, 1, C.green); px(x, h - 2, C.deep); px(x, h - 1, C.deep); }
    // waveform bars (faded green) across the middle
    const bars = [0.16, 0.32, 0.52, 0.78, 0.56, 0.38, 0.26, 0.62, 0.88, 0.48, 0.3, 0.22, 0.4, 0.58, 0.34, 0.2, 0.14];
    const baseY = Math.round(h * 0.72), bw = Math.max(3, Math.round(w / 42)), gap = Math.max(2, Math.round(w / 55));
    let x0 = Math.round((w - bars.length * (bw + gap) + gap) / 2);
    bars.forEach((v, i) => {
      const bh = Math.round(v * h * 0.26);
      for (let y = baseY - bh; y < baseY + bh; y++) for (let x = x0 + i * (bw + gap); x < x0 + i * (bw + gap) + bw; x++) {
        if (y <= baseY) px(x, y, y < baseY - bh * 0.45 ? C.bright : C.green);
        else px(x, y, C.deep);
      }
    });
    // thin equaliser baseline
    for (let x = 10; x < w - 10; x++) px(x, baseY, C.deep);
    // square icon tile with the FREQ ring + bars near the top
    const S = Math.min(Math.round(w * 0.52), 92);
    const ox = Math.round((w - S) / 2), oy = Math.round(h * 0.14);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const c = sampleIcon((x + 0.5) * 64 / S, (y + 0.5) * 64 / S, 64);
      if (c && c[3] > 0) px(ox + x, oy + y, c.slice(0, 3));
    }
    // 5x7 pixel lettering helper
    const FONT = {
      F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
      R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
      E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
      Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
      S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
      T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
      U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
      D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
      I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
      O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
      W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
      N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
      H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
      A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
      ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
    };
    const text = (str, cx, y, scale, color) => {
      const cw = 5 * scale + scale;
      const total = str.length * cw - scale;
      let x = Math.round(cx - total / 2);
      for (const ch of str) {
        const g = FONT[ch] || FONT[' '];
        for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r][c] === '1') {
          for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) px(x + c * scale + sx, y + r * scale + sy, color);
        }
        x += cw;
      }
    };
    text('FREQ STUDIO', w / 2, Math.round(h * 0.08), 2, C.bright);
    text('OWN THE AIR', w / 2, Math.round(h * 0.83), 1, C.green);
    text('BLACK / FADED GREEN', w / 2, Math.round(h * 0.9), 1, [110, 119, 107]);
  });
}
fs.writeFileSync(path.join(OUT, 'installerSidebar.bmp'), paintSidebar(164, 314));
fs.writeFileSync(path.join(OUT, 'uninstallerSidebar.bmp'), paintSidebar(164, 314));
// NSIS header strip 150x57: black with mark left, bars right
fs.writeFileSync(path.join(OUT, 'installerHeader.bmp'), makeBmp(150, 57, (px) => {
  for (let y = 0; y < 57; y++) for (let x = 0; x < 150; x++) px(x, y, C.black);
  const S = 46, ox = 8, oy = 5;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const c = sampleIcon((x + 0.5) * 64 / S, (y + 0.5) * 64 / S, 64);
    if (c && c[3] > 0) px(ox + x, oy + y, c.slice(0, 3));
  }
  const bars = [8, 20, 34, 22, 12, 28, 16, 6];
  bars.forEach((bh, i) => {
    for (let y = 28 - bh / 2; y < 28 + bh / 2; y++) for (let x = 70 + i * 9; x < 76 + i * 9; x++) px(x, Math.round(y), C.green);
  });
  for (let x = 70; x < 144; x++) { px(x, 47, C.deep); px(x, 48, C.deep); }
}));
console.log('installer art written to desktop/build');

// ---------- Web / installed-app icons + Android media card cover ----------
// Same black / faded-green mark for the mobile site manifest, iOS home screen,
// lock-screen artwork and the APK notification card.
const webIconsDir = path.resolve('public/icons');
fs.mkdirSync(webIconsDir, { recursive: true });
const webSizes = [32, 96, 128, 180, 192, 256, 384, 512];
for (const size of webSizes) {
  const png = renderIcon(size, size <= 256 ? 3 : 2);
  const name = size === 180 ? 'apple-touch-icon.png' : `icon-${size}.png`;
  fs.writeFileSync(path.join(webIconsDir, name), png);
  if (size === 512) {
    const rawDir = path.resolve('android/app/src/main/res/raw');
    fs.mkdirSync(rawDir, { recursive: true });
    fs.writeFileSync(path.join(rawDir, 'freq_cover.png'), png);
  }
}
console.log('web icons:', fs.readdirSync(webIconsDir).join(', '));

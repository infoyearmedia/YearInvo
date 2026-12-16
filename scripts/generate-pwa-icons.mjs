// Generates PWA PNG icons at build time from the logo already in the repo
// (public/logo.svg embeds a PNG). Pure Node stdlib — no extra dependencies,
// so the icons always match the current logo and no binary files are stored.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { inflateSync, deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---------- PNG decode (8-bit, color types 0/2/3/4/6) ----------
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let off = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0;
  let palette = null, trns = null;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      if (data[12] !== 0) throw new Error('interlaced PNG not supported');
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8) throw new Error(`unsupported bit depth ${bitDepth}`);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`unsupported color type ${colorType}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const px = Buffer.alloc(width * height * 4);
  let pos = 0;
  let prevRow = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[pos++];
    const row = Buffer.from(raw.subarray(pos, pos + stride));
    pos += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? row[i - channels] : 0;
      const b = prevRow[i];
      const c = i >= channels ? prevRow[i - channels] : 0;
      let v = row[i];
      if (filter === 1) v = (v + a) & 0xff;
      else if (filter === 2) v = (v + b) & 0xff;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      }
      row[i] = v;
    }
    prevRow = row;
    for (let x = 0; x < width; x++) {
      const s = x * channels;
      const d = (y * width + x) * 4;
      if (colorType === 6) {
        px[d] = row[s]; px[d + 1] = row[s + 1]; px[d + 2] = row[s + 2]; px[d + 3] = row[s + 3];
      } else if (colorType === 2) {
        px[d] = row[s]; px[d + 1] = row[s + 1]; px[d + 2] = row[s + 2]; px[d + 3] = 255;
      } else if (colorType === 0) {
        px[d] = px[d + 1] = px[d + 2] = row[s]; px[d + 3] = 255;
      } else if (colorType === 4) {
        px[d] = px[d + 1] = px[d + 2] = row[s]; px[d + 3] = row[s + 1];
      } else if (colorType === 3) {
        const idx = row[s];
        px[d] = palette[idx * 3]; px[d + 1] = palette[idx * 3 + 1]; px[d + 2] = palette[idx * 3 + 2];
        px[d + 3] = trns && idx < trns.length ? trns[idx] : 255;
      }
    }
  }
  return { width, height, px };
}

// ---------- PNG encode (RGBA, filter none) ----------
const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function encodePng({ width, height, px }) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0;
    px.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- Bilinear resize ----------
function resize(img, size) {
  const { width: sw, height: sh, px: sp } = img;
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    const fy = ((y + 0.5) * sh) / size - 0.5;
    const y0 = Math.max(0, Math.floor(fy));
    const y1 = Math.min(sh - 1, y0 + 1);
    const wy = Math.min(1, Math.max(0, fy - y0));
    for (let x = 0; x < size; x++) {
      const fx = ((x + 0.5) * sw) / size - 0.5;
      const x0 = Math.max(0, Math.floor(fx));
      const x1 = Math.min(sw - 1, x0 + 1);
      const wx = Math.min(1, Math.max(0, fx - x0));
      const d = (y * size + x) * 4;
      for (let ch = 0; ch < 4; ch++) {
        const top = sp[(y0 * sw + x0) * 4 + ch] * (1 - wx) + sp[(y0 * sw + x1) * 4 + ch] * wx;
        const bot = sp[(y1 * sw + x0) * 4 + ch] * (1 - wx) + sp[(y1 * sw + x1) * 4 + ch] * wx;
        px[d + ch] = Math.round(top * (1 - wy) + bot * wy);
      }
    }
  }
  return { width: size, height: size, px };
}

// Logo centered on a solid background (maskable safe zone / apple touch).
function padded(img, size, scale) {
  const inner = Math.round(size * scale);
  const resized = resize(img, inner);
  const px = Buffer.alloc(size * size * 4);
  // Background = corner pixel color of the source logo (opaque).
  const bg = [img.px[0], img.px[1], img.px[2], 255];
  for (let i = 0; i < size * size; i++) {
    px[i * 4] = bg[0]; px[i * 4 + 1] = bg[1]; px[i * 4 + 2] = bg[2]; px[i * 4 + 3] = 255;
  }
  const off = Math.floor((size - inner) / 2);
  for (let y = 0; y < inner; y++) {
    for (let x = 0; x < inner; x++) {
      const s = (y * inner + x) * 4;
      const d = ((y + off) * size + (x + off)) * 4;
      const a = resized.px[s + 3] / 255;
      for (let ch = 0; ch < 3; ch++) {
        px[d + ch] = Math.round(resized.px[s + ch] * a + px[d + ch] * (1 - a));
      }
      px[d + 3] = 255;
    }
  }
  return { width: size, height: size, px };
}

function extractEmbeddedPng(svgPath) {
  const svg = readFileSync(svgPath, 'utf8');
  const m = svg.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/);
  if (!m) throw new Error(`no embedded PNG in ${svgPath}`);
  return decodePng(Buffer.from(m[1], 'base64'));
}

const logo = extractEmbeddedPng(join(root, 'public', 'logo.svg'));
const outDir = join(root, 'public', 'icons');
mkdirSync(outDir, { recursive: true });

const outputs = [
  ['icon-192.png', resize(logo, 192)],
  ['icon-512.png', resize(logo, 512)],
  ['maskable-512.png', padded(logo, 512, 0.78)],
  ['apple-touch-icon.png', padded(logo, 180, 0.92)],
];
for (const [name, img] of outputs) {
  writeFileSync(join(outDir, name), encodePng(img));
  console.log(`generated public/icons/${name} (${img.width}x${img.height})`);
}

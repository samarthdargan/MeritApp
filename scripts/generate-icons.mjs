import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZES = [16, 32, 48, 128];
const OUT_DIR = path.resolve(process.cwd(), 'public', 'icons');
fs.mkdirSync(OUT_DIR, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const radius = size * 0.22;

  const setPixel = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = (y * size + x) * 4;
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = a;
  };

  const inRoundedRect = (x, y, rx, ry, rw, rh, rad) => {
    const cx = Math.max(rx + rad, Math.min(x, rx + rw - rad));
    const cy = Math.max(ry + rad, Math.min(y, ry + rh - rad));
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= rad * rad;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = x + 0.5;
      const fy = y + 0.5;
      if (!inRoundedRect(fx, fy, 0, 0, size, size, radius)) {
        setPixel(x, y, 0, 0, 0, 0);
        continue;
      }

      // Deep muted teal outer badge (#0F766E)
      let r = 15, g = 118, b = 110;

      // Inner warm notebook page (#FAF8F5)
      const pad = size * 0.14;
      if (inRoundedRect(fx, fy, pad, pad, size - pad * 2, size - pad * 2, size * 0.1)) {
        r = 250; g = 248; b = 245;

        // Vertical margin rule on left (muted teal)
        const ruleX = size * 0.34;
        const ruleW = Math.max(1, size * 0.055);
        if (fx >= ruleX && fx <= ruleX + ruleW) {
          r = 15; g = 118; b = 110;
        }

        // Highlighted text lines on right side of the margin rule
        const lineStartX = size * 0.45;
        const lineEndX = size * 0.78;
        const lineH = Math.max(1.5, size * 0.075);

        // Line 1: Charcoal
        if (fx >= lineStartX && fx <= lineEndX && fy >= size * 0.30 && fy <= size * 0.30 + lineH) {
          r = 31; g = 36; b = 40;
        }
        // Line 2: Warm yellow highlight stripe (#FDE68A / #F59E0B tint)
        if (fx >= lineStartX - size * 0.02 && fx <= lineEndX + size * 0.01 && fy >= size * 0.45 && fy <= size * 0.45 + lineH * 1.45) {
          r = 251; g = 211; b = 109;
        }
        // Line 3: Charcoal shorter
        if (fx >= lineStartX && fx <= size * 0.68 && fy >= size * 0.65 && fy <= size * 0.65 + lineH) {
          r = 95; g = 102; b = 109;
        }
      }

      setPixel(x, y, r, g, b, 255);
    }
  }
  return encodePNG(size, size, buf);
}

for (const size of SIZES) {
  const png = drawIcon(size);
  fs.writeFileSync(path.join(OUT_DIR, `icon${size}.png`), png);
}
console.log(`Generated Margin icons: ${SIZES.join(', ')}px`);

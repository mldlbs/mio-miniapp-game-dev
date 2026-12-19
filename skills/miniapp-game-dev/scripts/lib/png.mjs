// Zero-dependency PNG codec (8-bit, non-interlaced; color types 0/2/3/4/6).
// Used by g6-fidelity.mjs to compare reference vs implementation screenshots.
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

/**
 * Decode a PNG buffer into RGBA.
 * @returns {{width:number,height:number,rgba:Buffer,channels:number}}
 */
export function decodePNG(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47 || buf.readUInt32BE(4) !== 0x0d0a1a0a) {
    throw new Error('not a PNG file');
  }
  let off = 8;
  let ihdr = null;
  let plte = null;
  let trns = null;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === 'IHDR') {
      ihdr = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        bitDepth: data[8],
        colorType: data[9],
        compression: data[10],
        filter: data[11],
        interlace: data[12],
      };
    } else if (type === 'PLTE') plte = Buffer.from(data);
    else if (type === 'tRNS') trns = Buffer.from(data);
    else if (type === 'IDAT') idat.push(Buffer.from(data));
    else if (type === 'IEND') break;
  }
  if (!ihdr) throw new Error('PNG missing IHDR');
  if (ihdr.bitDepth !== 8) throw new Error(`unsupported PNG bit depth ${ihdr.bitDepth} (only 8-bit)`);
  if (ihdr.interlace !== 0) throw new Error('interlaced PNG unsupported');
  const chMap = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const ch = chMap[ihdr.colorType];
  if (!ch) throw new Error(`unsupported PNG colorType ${ihdr.colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = ihdr.width * ch;
  const out = Buffer.alloc(stride * ihdr.height);
  let pos = 0;
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < ihdr.height; y++) {
    if (pos >= raw.length) throw new Error('PNG IDAT truncated');
    const ft = raw[pos++];
    const line = raw.subarray(pos, pos + stride);
    pos += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? cur[x - ch] : 0;
      const b = prev[x];
      const c = x >= ch ? prev[x - ch] : 0;
      let v = line[x];
      if (ft === 0) {
        // none
      } else if (ft === 1) {
        v = (v + a) & 255;
      } else if (ft === 2) {
        v = (v + b) & 255;
      } else if (ft === 3) {
        v = (v + ((a + b) >> 1)) & 255;
      } else if (ft === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        v = (v + pr) & 255;
      } else {
        throw new Error(`bad PNG filter type ${ft}`);
      }
      cur[x] = v;
    }
    prev = cur;
  }

  const px = ihdr.width * ihdr.height;
  const rgba = Buffer.alloc(px * 4);
  if (ihdr.colorType === 6) {
    out.copy(rgba);
  } else if (ihdr.colorType === 2) {
    for (let i = 0; i < px; i++) {
      rgba[i * 4] = out[i * 3];
      rgba[i * 4 + 1] = out[i * 3 + 1];
      rgba[i * 4 + 2] = out[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    }
  } else if (ihdr.colorType === 0) {
    for (let i = 0; i < px; i++) {
      const g = out[i];
      rgba[i * 4] = g;
      rgba[i * 4 + 1] = g;
      rgba[i * 4 + 2] = g;
      rgba[i * 4 + 3] = 255;
    }
  } else if (ihdr.colorType === 4) {
    for (let i = 0; i < px; i++) {
      const g = out[i * 2];
      rgba[i * 4] = g;
      rgba[i * 4 + 1] = g;
      rgba[i * 4 + 2] = g;
      rgba[i * 4 + 3] = out[i * 2 + 1];
    }
  } else if (ihdr.colorType === 3) {
    if (!plte) throw new Error('palette PNG missing PLTE');
    const n = plte.length / 3;
    for (let i = 0; i < px; i++) {
      const idx = out[i];
      if (idx >= n) throw new Error('palette index out of range');
      rgba[i * 4] = plte[idx * 3];
      rgba[i * 4 + 1] = plte[idx * 3 + 1];
      rgba[i * 4 + 2] = plte[idx * 3 + 2];
      rgba[i * 4 + 3] = trns && idx < trns.length ? trns[idx] : 255;
    }
  }
  return { width: ihdr.width, height: ihdr.height, rgba, channels: ch };
}

/**
 * Encode RGBA buffer into PNG (used by selftest fixtures).
 */
export function encodePNG(width, height, rgba) {
  const stride = width * 4;
  if (rgba.length !== stride * height) throw new Error('encodePNG: rgba length mismatch');
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

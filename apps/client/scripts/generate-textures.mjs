import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "../public/textures");
fs.mkdirSync(OUT_DIR, { recursive: true });

// --- Minimal deterministic PNG encoder (RGBA 8-bit) ---
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function writePng(filename, width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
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
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });

  const png = Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
  fs.writeFileSync(path.join(OUT_DIR, filename), png);
}

// --- Deterministic noise helpers (tileable) ---
function hash2(x, y, seed = 0) {
  let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileNoise(u, v, periodX, periodY, seed = 0) {
  const fx = u * periodX;
  const fy = v * periodY;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const ix0 = ((x0 % periodX) + periodX) % periodX;
  const ix1 = (ix0 + 1) % periodX;
  const iy0 = ((y0 % periodY) + periodY) % periodY;
  const iy1 = (iy0 + 1) % periodY;

  const a = hash2(ix0, iy0, seed);
  const b = hash2(ix1, iy0, seed);
  const c = hash2(ix0, iy1, seed);
  const d = hash2(ix1, iy1, seed);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

function fbmTile(u, v, basePeriod, octaves, seed = 0) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * tileNoise(u, v, p, p, seed + i * 19);
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function heightToNormal(heightField, width, height, strength = 2.0) {
  const out = Buffer.alloc(width * height * 4);
  const sample = (x, y) => {
    const wx = ((x % width) + width) % width;
    const wy = ((y % height) + height) % height;
    return heightField[wy * width + wx];
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      const idx = (y * width + x) * 4;
      out[idx] = clampByte((nx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = clampByte((ny * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = clampByte((nz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  return out;
}

// 1. Court Mat (BWF Pro Emerald-Teal PVC with micro-pebble grain)
function generateCourtMat() {
  const W = 512, H = 512;
  const albedo = Buffer.alloc(W * H * 4);
  const rough = Buffer.alloc(W * H * 4);
  const height = new Float32Array(W * H);

  for (let y = 0; y < H; y += 1) {
    const v = y / H;
    for (let x = 0; x < W; x += 1) {
      const u = x / W;
      const pebble = fbmTile(u, v, 32, 3, 11);
      const broad = fbmTile(u, v, 4, 2, 37);
      const fine = hash2(x, y, 5) * 0.08;
      const h = pebble * 0.72 + broad * 0.2 + fine;
      height[y * W + x] = h;

      // Subtle PVC roll seam every half tile
      const seamDist = Math.min(Math.abs(u - 0.5), u, 1 - u);
      const seam = seamDist < 0.004 ? 0.94 : 1.0;

      const idx = (y * W + x) * 4;
      const shade = (0.93 + (h - 0.5) * 0.14) * seam;
      // Rich BWF tournament emerald-teal (#137a65 base)
      albedo[idx] = clampByte(19 * shade);
      albedo[idx + 1] = clampByte(124 * shade);
      albedo[idx + 2] = clampByte(101 * shade);
      albedo[idx + 3] = 255;

      // Roughness ~ 0.42 - 0.58 for subtle realistic sheen under stadium lights
      const rVal = clampByte((0.46 + (0.5 - pebble) * 0.16 + (broad - 0.5) * 0.08) * 255);
      rough[idx] = rVal;
      rough[idx + 1] = rVal;
      rough[idx + 2] = rVal;
      rough[idx + 3] = 255;
    }
  }
  writePng("court_mat_albedo.png", W, H, albedo);
  writePng("court_mat_roughness.png", W, H, rough);
  writePng("court_mat_normal.png", W, H, heightToNormal(height, W, H, 1.35));
}

// 2. Arena Surround Floor (Deep Pro Slate-Navy Sports Flooring with panel seams)
function generateArenaFloor() {
  const W = 512, H = 512;
  const albedo = Buffer.alloc(W * H * 4);
  const rough = Buffer.alloc(W * H * 4);
  const height = new Float32Array(W * H);

  for (let y = 0; y < H; y += 1) {
    const v = y / H;
    for (let x = 0; x < W; x += 1) {
      const u = x / W;
      const plankRow = Math.floor(v * 8);
      const offsetU = (u + (plankRow % 2) * 0.5) % 1;
      const grain = fbmTile(offsetU, v * 0.25, 8, 3, 73);
      const streak = tileNoise(offsetU, v, 4, 64, 91);

      const seamV = Math.min((v * 8) % 1, 1 - ((v * 8) % 1));
      const seamU = Math.min((offsetU * 2) % 1, 1 - ((offsetU * 2) % 1));
      const isSeam = seamV < 0.025 || seamU < 0.008;
      const seamFactor = isSeam ? 0.72 : 1.0;

      const h = (grain * 0.5 + streak * 0.5) * (isSeam ? 0.35 : 1.0);
      height[y * W + x] = h;

      const idx = (y * W + x) * 4;
      const shade = (0.9 + (grain - 0.5) * 0.18 + (streak - 0.5) * 0.1) * seamFactor;
      // Deep slate-blue tournament surround (#1b2c3b)
      albedo[idx] = clampByte(26 * shade);
      albedo[idx + 1] = clampByte(44 * shade);
      albedo[idx + 2] = clampByte(59 * shade);
      albedo[idx + 3] = 255;

      const rVal = clampByte((isSeam ? 0.85 : (0.36 + (0.5 - grain) * 0.14)) * 255);
      rough[idx] = rVal;
      rough[idx + 1] = rVal;
      rough[idx + 2] = rVal;
      rough[idx + 3] = 255;
    }
  }
  writePng("arena_floor_albedo.png", W, H, albedo);
  writePng("arena_floor_roughness.png", W, H, rough);
  writePng("arena_floor_normal.png", W, H, heightToNormal(height, W, H, 1.8));
}

// 3. Badminton Net Mesh (Crisp woven square cord with alpha openings)
function generateNetMesh() {
  const W = 256, H = 256;
  const rgba = Buffer.alloc(W * H * 4);
  const cells = 8; // 8x8 mesh squares per tile

  for (let y = 0; y < H; y += 1) {
    const v = (y / H) * cells;
    const fy = Math.min(v % 1, 1 - (v % 1));
    for (let x = 0; x < W; x += 1) {
      const u = (x / W) * cells;
      const fx = Math.min(u % 1, 1 - (u % 1));
      const cordThickness = 0.085;
      const d = Math.min(fx, fy);
      const isKnot = fx < cordThickness * 1.3 && fy < cordThickness * 1.3;
      const alpha = d < cordThickness
        ? 1.0
        : Math.max(0, 1 - (d - cordThickness) / 0.035);

      const twist = 0.88 + 0.12 * Math.sin((u + v) * Math.PI * 6);
      const knotBoost = isKnot ? 1.08 : 1.0;
      const c = clampByte(58 * twist * knotBoost);
      const idx = (y * W + x) * 4;
      rgba[idx] = c;
      rgba[idx + 1] = clampByte(c * 1.04);
      rgba[idx + 2] = clampByte(c * 1.08);
      rgba[idx + 3] = clampByte(alpha * 238);
    }
  }
  writePng("net_mesh_albedo.png", W, H, rgba);
}

// 4. Racket Strings (High-tension badminton string bed grid with subtle stencil)
function generateRacketStrings() {
  const W = 256, H = 256;
  const rgba = Buffer.alloc(W * H * 4);
  const mains = 22;
  const crosses = 22;

  for (let y = 0; y < H; y += 1) {
    const v = y / H;
    const fy = Math.min((v * crosses) % 1, 1 - ((v * crosses) % 1));
    for (let x = 0; x < W; x += 1) {
      const u = x / W;
      const fx = Math.min((u * mains) % 1, 1 - ((u * mains) % 1));
      const thickness = 0.11;
      const d = Math.min(fx, fy);
      const alpha = d < thickness ? 1.0 : Math.max(0, 1 - (d - thickness) / 0.05);

      // Subtle geometric "S" / lightning stencil accent near center
      const cx = u - 0.5;
      const cy = v - 0.5;
      const inStencil = Math.abs(cx) < 0.14 && Math.abs(cy) < 0.18 &&
        (Math.abs(cy - cx * 1.1) < 0.045 || Math.abs(cy + 0.12) < 0.032 || Math.abs(cy - 0.12) < 0.032);

      const idx = (y * W + x) * 4;
      if (inStencil && alpha > 0.2) {
        rgba[idx] = 198;
        rgba[idx + 1] = 243;
        rgba[idx + 2] = 107;
      } else {
        rgba[idx] = 238;
        rgba[idx + 1] = 245;
        rgba[idx + 2] = 243;
      }
      rgba[idx + 3] = clampByte(alpha * 225);
    }
  }
  writePng("racket_strings_albedo.png", W, H, rgba);
}

// 5. Overgrip Tape (Diagonal wrapped PU grip with micro-perforations)
function generateGripTape() {
  const W = 256, H = 256;
  const albedo = Buffer.alloc(W * H * 4);
  const height = new Float32Array(W * H);

  for (let y = 0; y < H; y += 1) {
    const v = y / H;
    for (let x = 0; x < W; x += 1) {
      const u = x / W;
      const diag = (u * 2 + v * 6) % 1;
      const seam = Math.min(diag, 1 - diag);
      const bevel = Math.min(1, seam / 0.09);

      // Micro-perforation holes along center of grip strip
      const holeU = ((u * 16 + v * 48) % 1) - 0.5;
      const holeV = (diag - 0.5) * 3.5;
      const holeDist = Math.hypot(holeU, holeV);
      const isHole = holeDist < 0.18;

      const h = bevel * (isHole ? 0.25 : 0.85) + hash2(x, y, 17) * 0.05;
      height[y * W + x] = h;

      const shade = (0.7 + bevel * 0.3) * (isHole ? 0.55 : 1.0);
      const idx = (y * W + x) * 4;
      albedo[idx] = clampByte(34 * shade);
      albedo[idx + 1] = clampByte(39 * shade);
      albedo[idx + 2] = clampByte(46 * shade);
      albedo[idx + 3] = 255;
    }
  }
  writePng("grip_tape_albedo.png", W, H, albedo);
  writePng("grip_tape_normal.png", W, H, heightToNormal(height, W, H, 2.2));
}

// 6. Athletic Jersey Textures (Home: Deep Navy + Volt Lime, Away: Obsidian + Crimson Coral) + Fabric Normal
function generateJerseys() {
  const W = 512, H = 512;

  function buildJersey(filename, primary, accent, secondary) {
    const rgba = Buffer.alloc(W * H * 4);
    for (let y = 0; y < H; y += 1) {
      const v = y / H;
      for (let x = 0; x < W; x += 1) {
        const u = x / W;
        // Athletic knit micro-pattern
        const knit = 0.94 + 0.06 * Math.sin(x * 1.4) * Math.sin(y * 1.4);
        // Diagonal tournament speed chevrons across chest/sides
        const chevron = Math.abs(((u - 0.5) * 2.0)) * 0.35 + v;
        const isAccentBand = (chevron > 0.36 && chevron < 0.43) || (chevron > 0.46 && chevron < 0.49);
        const isShoulderPanel = v < 0.22;
        const isSideStripe = Math.abs(u - 0.25) < 0.03 || Math.abs(u - 0.75) < 0.03;

        let col = primary;
        if (isShoulderPanel) col = secondary;
        if (isAccentBand || isSideStripe) col = accent;

        const idx = (y * W + x) * 4;
        rgba[idx] = clampByte(col[0] * knit);
        rgba[idx + 1] = clampByte(col[1] * knit);
        rgba[idx + 2] = clampByte(col[2] * knit);
        rgba[idx + 3] = 255;
      }
    }
    writePng(filename, W, H, rgba);
  }

  // Home: Tournament Navy + Electric Volt Lime + Slate Teal shoulders
  buildJersey("jersey_home_albedo.png", [22, 42, 66], [198, 243, 107], [30, 68, 92]);
  // Away: Charcoal Obsidian + Vibrant Crimson/Coral + Deep Plum-Slate shoulders
  buildJersey("jersey_away_albedo.png", [36, 30, 44], [244, 88, 98], [62, 34, 52]);

  // Shared athletic fabric normal map
  const NW = 256, NH = 256;
  const height = new Float32Array(NW * NH);
  for (let y = 0; y < NH; y += 1) {
    for (let x = 0; x < NW; x += 1) {
      const weave = Math.sin((x / NW) * Math.PI * 64) * Math.cos((y / NH) * Math.PI * 64);
      height[y * NW + x] = 0.5 + weave * 0.25;
    }
  }
  writePng("fabric_normal.png", NW, NH, heightToNormal(height, NW, NH, 1.1));
}

// 7. Shuttlecock Cork Base + Feather Vane
function generateShuttleTextures() {
  // Cork with subtle PU leather grain and emerald-gold band
  const CW = 256, CH = 256;
  const cork = Buffer.alloc(CW * CH * 4);
  for (let y = 0; y < CH; y += 1) {
    const v = y / CH;
    for (let x = 0; x < CW; x += 1) {
      const u = x / CW;
      const grain = fbmTile(u, v, 16, 3, 211);
      const idx = (y * CW + x) * 4;
      if (v < 0.22 && v > 0.08) {
        // Pro tournament green/gold collar tape on top of cork
        const isGold = v < 0.11 || v > 0.19;
        cork[idx] = isGold ? 214 : 24;
        cork[idx + 1] = isGold ? 182 : 128;
        cork[idx + 2] = isGold ? 84 : 88;
      } else {
        const s = 0.92 + (grain - 0.5) * 0.16;
        cork[idx] = clampByte(242 * s);
        cork[idx + 1] = clampByte(236 * s);
        cork[idx + 2] = clampByte(224 * s);
      }
      cork[idx + 3] = 255;
    }
  }
  writePng("cork_albedo.png", CW, CH, cork);

  // Feather vane (UV: u=0..1 width, v=0 base -> 1 tip)
  const FW = 256, FH = 256;
  const feather = Buffer.alloc(FW * FH * 4);
  for (let y = 0; y < FH; y += 1) {
    const v = 1 - y / FH; // 0 at bottom (base), 1 at top (tip)
    for (let x = 0; x < FW; x += 1) {
      const u = x / FW;
      const cx = (u - 0.5) * 2; // -1..1
      // Contoured goose feather silhouette: narrow quill at bottom, rounded oval vane on upper 65%
      const isQuill = v < 0.34;
      const halfWidth = isQuill
        ? 0.08
        : Math.sin(Math.min(1, (v - 0.28) / 0.72) * Math.PI) * 0.82 + 0.06;
      const dist = Math.abs(cx) - halfWidth;
      const alpha = dist < 0 ? 1.0 : Math.max(0, 1 - dist / 0.08);

      // Central rachis + angled barb striations
      const rachis = Math.abs(cx) < 0.065 ? 0.94 : 1.0;
      const barbs = 0.95 + 0.05 * Math.sin((v * 52 - Math.abs(cx) * 14) * Math.PI);
      const shade = rachis * barbs;
      const idx = (y * FW + x) * 4;
      feather[idx] = clampByte(248 * shade);
      feather[idx + 1] = clampByte(249 * shade);
      feather[idx + 2] = clampByte(244 * shade);
      feather[idx + 3] = clampByte(alpha * 255);
    }
  }
  writePng("feather_albedo.png", FW, FH, feather);
}

generateCourtMat();
generateArenaFloor();
generateNetMesh();
generateRacketStrings();
generateGripTape();
generateJerseys();
generateShuttleTextures();
console.log(`Generated PBR textures in ${OUT_DIR}`);

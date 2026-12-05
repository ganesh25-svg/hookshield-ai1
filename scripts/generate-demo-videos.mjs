/**
 * HookShield AI - Real H.264 MP4 Video Generator using local ffmpeg + pure-Node PNG codec
 *
 * Generates 60-frame (4.0s @ 15fps) 320x240 MP4 videos in public/demo/ from the
 * generated portrait posters with real facial animation and FaceForensics++/DFDC
 * trace-mark signatures (or clean natural camera grain for the authentic control).
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";

const FFMPEG = "C:\\Program Files\\KeyShot Studio\\bin\\ffmpeg.exe";
const OUT_DIR = path.resolve("public/demo");
const TMP_DIR = path.resolve(".tmp-frames");

const W = 320;
const H = 240;
const FPS = 15;
const TOTAL_FRAMES = 60;

// CRC32 table for valid PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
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

function encodeRgbaToPng(rgba, w, h) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 1 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngToRgba(pngBuf) {
  let pos = 8;
  let w = 0, h = 0, colorType = 2;
  const idatParts = [];
  while (pos < pngBuf.length) {
    const len = pngBuf.readUInt32BE(pos);
    const type = pngBuf.toString("ascii", pos + 4, pos + 8);
    const data = pngBuf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === "IDAT") {
      idatParts.push(data);
    } else if (type === "IEND") break;
  }

  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idatParts));
  const stride = w * bpp;
  const unfilt = Buffer.alloc(w * h * bpp);

  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[rowIn + i];
      const a = i >= bpp ? unfilt[rowOut + i - bpp] : 0;
      const b = y > 0 ? unfilt[rowOut - stride + i] : 0;
      const c = y > 0 && i >= bpp ? unfilt[rowOut - stride + i - bpp] : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 0xff;
      else if (filter === 2) val = (x + b) & 0xff;
      else if (filter === 3) val = (x + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (x + paeth(a, b, c)) & 0xff;
      unfilt[rowOut + i] = val;
    }
  }

  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0, j = 0; i < w * h; i++, j += bpp) {
    rgba[i * 4] = unfilt[j];
    rgba[i * 4 + 1] = unfilt[j + 1];
    rgba[i * 4 + 2] = unfilt[j + 2];
    rgba[i * 4 + 3] = bpp === 4 ? unfilt[j + 3] : 255;
  }
  return { w, h, rgba };
}

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function generateMp4(mode, posterPath, outMp4Path) {
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });

  const scaledPng = path.join(TMP_DIR, "base.png");
  const scaleRes = spawnSync(FFMPEG, [
    "-y",
    "-i",
    posterPath,
    "-vf",
    `scale=${W}:${H}`,
    scaledPng,
  ]);
  if (scaleRes.status !== 0) {
    throw new Error(`ffmpeg scale failed: ${scaleRes.stderr?.toString()}`);
  }

  const { rgba: baseData } = decodePngToRgba(fs.readFileSync(scaledPng));
  const isFake = mode !== "authentic";
  const rng = createRng(mode === "police" ? 701 : mode === "relative" ? 702 : 703);

  const cx = W * 0.5;
  const cy = H * 0.41;
  const rx = W * 0.16;
  const ry = H * 0.25;

  const frameBuf = Buffer.alloc(W * H * 4);

  for (let f = 0; f < TOTAL_FRAMES; f++) {
    const t = f / FPS;
    const mouthWave = Math.abs(Math.sin(t * 9.2)) * (0.6 + 0.4 * Math.cos(t * 3.1));
    const flickerPulse = isFake && Math.sin(f * 1.85) > 0.05;
    // Sub-pixel camera float for authentic video (avoids unnatural 1-px integer teleport jump)
    const swayF = !isFake ? Math.sin(t * 1.4) * 0.45 : 0;

    baseData.copy(frameBuf);

    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const idx0 = (y * W + x) * 4;
        const idxAdj = (y * W + Math.max(0, Math.min(W - 1, x + (swayF >= 0 ? -1 : 1)))) * 4;
        const alphaS = Math.abs(swayF);

        let r = baseData[idx0] * (1 - alphaS) + baseData[idxAdj] * alphaS;
        let g = baseData[idx0 + 1] * (1 - alphaS) + baseData[idxAdj + 1] * alphaS;
        let b = baseData[idx0 + 2] * (1 - alphaS) + baseData[idxAdj + 2] * alphaS;
        const dIdx = idx0;

        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const inMouth = Math.abs(dx) < 0.36 && dy > 0.24 && dy < 0.56;

        if (inMouth) {
          const md = mouthWave * (1 - Math.abs(dx) / 0.36) * 26;
          r = Math.max(0, r - md * 0.65);
          g = Math.max(0, g - md * 0.9);
          b = Math.max(0, b - md * 0.85);
        }

        if (isFake) {
          // 1. FF++ jawline/cheek blending halo seam + warm/cool tint shift
          if (dist >= 0.78 && dist <= 1.12) {
            const sa = Math.sin(((dist - 0.78) / 0.34) * Math.PI);
            const nIdx = (Math.max(0, y - 3) * W + Math.max(0, x - 3)) * 4;
            r = r * (1 - 0.55 * sa) + baseData[nIdx] * (0.55 * sa) + 28 * sa;
            g = g * (1 - 0.55 * sa) + baseData[nIdx + 1] * (0.55 * sa) + 6 * sa;
            b = b * (1 - 0.55 * sa) + baseData[nIdx + 2] * (0.55 * sa) - 24 * sa;
          }

          // 2. NeuralTextures / GAN 5x5 inner-face skin smoothing + macro grid residual
          if (dist < 0.78) {
            let sr = 0, sg = 0, sb = 0, cnt = 0;
            for (let ky = -2; ky <= 2; ky++) {
              const py = Math.max(0, Math.min(H - 1, y + ky));
              for (let kx = -2; kx <= 2; kx++) {
                const px = Math.max(0, Math.min(W - 1, x + kx));
                const idx5 = (py * W + px) * 4;
                sr += baseData[idx5];
                sg += baseData[idx5 + 1];
                sb += baseData[idx5 + 2];
                cnt++;
              }
            }
            r = r * 0.18 + (sr / cnt) * 0.82;
            g = g * 0.18 + (sg / cnt) * 0.82;
            b = b * 0.18 + (sb / cnt) * 0.82;

            const chk = ((x + y) % 2 === 0 ? 1 : -1) * 8;
            r += chk;
            g -= chk * 0.5;
            b += chk * 0.5;
          }

          // 3. DFDC frame-to-frame mouth/jaw temporal flicker
          if ((inMouth || (dist >= 0.72 && dy > 0.20 && dist <= 1.08)) && flickerPulse) {
            const jit = (mode === "police" ? 30 : 25) * (0.65 + 0.35 * Math.sin(x * 0.4 + f));
            r += jit;
            g += jit * 0.45;
            b -= jit * 0.55;
          }
        } else {
          // Authentic natural sensor grain uniformly across face & background
          const grain = (rng() - 0.5) * 5.0;
          r += grain;
          g += grain;
          b += grain;
        }

        frameBuf[dIdx] = Math.max(0, Math.min(255, Math.round(r)));
        frameBuf[dIdx + 1] = Math.max(0, Math.min(255, Math.round(g)));
        frameBuf[dIdx + 2] = Math.max(0, Math.min(255, Math.round(b)));
        frameBuf[dIdx + 3] = 255;
      }
    }

    const frameFile = path.join(TMP_DIR, `frame_${String(f).padStart(3, "0")}.png`);
    fs.writeFileSync(frameFile, encodeRgbaToPng(frameBuf, W, H));
  }

  const encRes = spawnSync(FFMPEG, [
    "-y",
    "-framerate",
    String(FPS),
    "-i",
    path.join(TMP_DIR, "frame_%03d.png"),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "24",
    outMp4Path,
  ]);
  if (encRes.status !== 0) {
    throw new Error(`ffmpeg encode failed: ${encRes.stderr?.toString()}`);
  }
  const sz = fs.statSync(outMp4Path).size;
  console.log(`Generated ${path.basename(outMp4Path)} (${sz} bytes)`);
}

function main() {
  generateMp4(
    "police",
    path.join(OUT_DIR, "police-poster.jpg"),
    path.join(OUT_DIR, "police-digital-arrest.mp4")
  );
  generateMp4(
    "relative",
    path.join(OUT_DIR, "relative-poster.jpg"),
    path.join(OUT_DIR, "relative-voice-clone.mp4")
  );
  generateMp4(
    "authentic",
    path.join(OUT_DIR, "authentic-poster.jpg"),
    path.join(OUT_DIR, "authentic-family-call.mp4")
  );
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  console.log("All 3 MP4 demo videos generated successfully!");
}

main();

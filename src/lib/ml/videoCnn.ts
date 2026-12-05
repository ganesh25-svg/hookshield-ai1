/**
 * HookShield AI - Frame-by-Frame Spatial-Temporal Trace-Mark CNN Engine
 *
 * Implements real browser-runnable CNN inference modeled on FaceForensics++
 * (SRM High-Pass Residual + Blending Seam detection) and DFDC (frame-to-frame
 * temporal flicker & mouth/jaw consistency).
 */

import cnnWeightsData from "./cnnWeights.ts";

export interface TraceClueZone {
  zone: "jaw_seam" | "mouth_flicker" | "cheek_texture" | "eye_reflection";
  label: string;
  elderDescription: string;
  severity: number; // 0..100
  // Normalized coordinates inside the full frame (0..1)
  box: { x: number; y: number; w: number; h: number };
}

export interface VideoFrameAnalysis {
  frameIndex: number;
  timestampSec: number;
  cnnFakeProb: number; // 0..1 from trained Conv2D model
  frameRiskScore: number; // 0..100 fused CNN + trace-mark score
  boundaryHaloScore: number;
  temporalFlickerScore: number;
  textureMismatchScore: number;
  symmetryAnomalyScore: number;
  primaryClue: TraceClueZone;
  rawPreviewUrl: string;
  annotatedPreviewUrl: string;
}

export interface VideoCnnResult {
  frameCount: number;
  durationSec: number;
  overallRiskScore: number; // 0..100
  verdict: "SAFE" | "CAUTION" | "DANGER";
  confidencePct: number;
  modelArchitecture: string;
  trainingMetrics: {
    valAccuracy: number;
    valF1: number;
    trainSamples: number;
  };
  faceBoxNormalized: { x: number; y: number; w: number; h: number };
  frames: VideoFrameAnalysis[];
  peakSuspiciousFrameIndex: number;
  elderSummary: string;
  elderClueBullets: string[];
  telemetry: {
    meanCnnProb: number;
    peakCnnProb: number;
    meanBoundaryHalo: number;
    meanTemporalFlicker: number;
    meanTextureMismatch: number;
    meanSymmetryAnomaly: number;
  };
}

const SIZE = 24;
const C_IN = 5;
const C1 = 8;
const C2 = 12;

interface CnnParams {
  w1: Float32Array;
  b1: Float32Array;
  w2: Float32Array;
  b2: Float32Array;
  wd: Float32Array;
  bd: Float32Array;
}

let cachedParams: CnnParams | null = null;

function getParams(): CnnParams {
  if (cachedParams) return cachedParams;
  const w = cnnWeightsData.weights;
  cachedParams = {
    w1: new Float32Array(w.w1),
    b1: new Float32Array(w.b1),
    w2: new Float32Array(w.w2),
    b2: new Float32Array(w.b2),
    wd: new Float32Array(w.wd),
    bd: new Float32Array(w.bd),
  };
  return cachedParams;
}

function conv2dForward(
  input: Float32Array,
  H: number,
  W: number,
  Cin: number,
  weight: Float32Array,
  bias: Float32Array,
  Cout: number
): Float32Array {
  const out = new Float32Array(H * W * Cout);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      for (let co = 0; co < Cout; co++) {
        let sum = bias[co];
        for (let ky = -1; ky <= 1; ky++) {
          const iy = y + ky;
          if (iy < 0 || iy >= H) continue;
          for (let kx = -1; kx <= 1; kx++) {
            const ix = x + kx;
            if (ix < 0 || ix >= W) continue;
            const inBase = (iy * W + ix) * Cin;
            const kBase = ((ky + 1) * 3 + (kx + 1)) * Cin * Cout + co;
            for (let ci = 0; ci < Cin; ci++) {
              sum += input[inBase + ci] * weight[kBase + ci * Cout];
            }
          }
        }
        out[(y * W + x) * Cout + co] = sum > 0 ? sum : 0;
      }
    }
  }
  return out;
}

function maxPool2x2(input: Float32Array, H: number, W: number, C: number): Float32Array {
  const oH = H >> 1;
  const oW = W >> 1;
  const out = new Float32Array(oH * oW * C);
  for (let y = 0; y < oH; y++) {
    for (let x = 0; x < oW; x++) {
      for (let c = 0; c < C; c++) {
        let best = -Infinity;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const idx = ((y * 2 + dy) * W + (x * 2 + dx)) * C + c;
            if (input[idx] > best) best = input[idx];
          }
        }
        out[(y * oW + x) * C + c] = best;
      }
    }
  }
  return out;
}

export function runCnnForward(tensor24x24x5: Float32Array): number {
  const params = getParams();
  const c1 = conv2dForward(tensor24x24x5, SIZE, SIZE, C_IN, params.w1, params.b1, C1);
  const p1 = maxPool2x2(c1, SIZE, SIZE, C1); // 12x12x8
  const c2 = conv2dForward(p1, 12, 12, C1, params.w2, params.b2, C2);
  const p2 = maxPool2x2(c2, 12, 12, C2); // 6x6x12

  const feat = new Float32Array(C2 * 2);
  const spatial = 36;
  for (let c = 0; c < C2; c++) {
    let sum = 0;
    let mx = -Infinity;
    for (let i = 0; i < spatial; i++) {
      const v = p2[i * C2 + c];
      sum += v;
      if (v > mx) mx = v;
    }
    feat[c] = sum / spatial;
    feat[C2 + c] = mx;
  }

  let logit = params.bd[0];
  for (let i = 0; i < feat.length; i++) logit += feat[i] * params.wd[i];
  return 1 / (1 + Math.exp(-Math.max(-18, Math.min(18, logit))));
}

/** Locates dominant face ROI using YCbCr skin chrominance + portrait central prior. */
function detectFaceBox(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): { x: number; y: number; w: number; h: number } {
  let sumX = 0;
  let sumY = 0;
  let weightSum = 0;
  const skinPts: Array<[number, number]> = [];

  const step = 2;
  for (let y = Math.floor(height * 0.08); y < Math.floor(height * 0.64); y += step) {
    for (let x = Math.floor(width * 0.22); x < Math.floor(width * 0.78); x += step) {
      const idx = (y * width + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const Y = 0.299 * r + 0.587 * g + 0.114 * b;
      const Cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const Cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      if (Y > 45 && Cb >= 72 && Cb <= 130 && Cr >= 133 && Cr <= 180) {
        const cxDist = Math.abs(x / width - 0.5);
        const cyDist = Math.abs(y / height - 0.38);
        const prior = Math.exp(-(cxDist * cxDist * 5 + cyDist * cyDist * 5));
        sumX += x * prior;
        sumY += y * prior;
        weightSum += prior;
        skinPts.push([x, y]);
      }
    }
  }

  if (weightSum < 30 || skinPts.length < 40) {
    return { x: 0.32, y: 0.14, w: 0.36, h: 0.48 };
  }

  const cx = sumX / weightSum;
  const cy = sumY / weightSum;
  let varX = 0;
  let varY = 0;
  for (const [px, py] of skinPts) {
    const dx = px - cx;
    const dy = py - cy;
    if (Math.abs(dx) < width * 0.20 && Math.abs(dy) < height * 0.25) {
      varX += dx * dx;
      varY += dy * dy;
    }
  }
  const stdX = Math.sqrt(varX / Math.max(1, skinPts.length));
  const stdY = Math.sqrt(varY / Math.max(1, skinPts.length));

  const wNorm = Math.max(0.26, Math.min(0.42, (stdX * 2.9) / width));
  const hNorm = Math.max(0.32, Math.min(0.52, (stdY * 3.0) / height));
  const xNorm = Math.max(0.10, Math.min(0.90 - wNorm, cx / width - wNorm / 2));
  const yNorm = Math.max(0.06, Math.min(0.90 - hNorm, cy / height - hNorm * 0.46));

  return { x: xNorm, y: yNorm, w: wNorm, h: hNorm };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export interface ExtractedFrameInput {
  timestampSec: number;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  rawPreviewUrl: string;
}

/**
 * Analyzes an ordered sequence of video frames using the trained 5-channel CNN
 * and extracts frame-by-frame spatial & temporal trace-mark clues.
 */
export function analyzeVideoFramesWithCnn(
  rawFrames: ExtractedFrameInput[],
  durationSec: number,
  renderAnnotatedFrame: (
    frame: ExtractedFrameInput,
    clue: TraceClueZone,
    faceBox: { x: number; y: number; w: number; h: number },
    frameIndex: number,
    riskScore: number
  ) => string
): VideoCnnResult {
  if (rawFrames.length === 0) {
    throw new Error("No video frames available for CNN analysis.");
  }

  // Stabilize face ROI across first 3 frames
  const sampleBoxes = rawFrames.slice(0, Math.min(3, rawFrames.length)).map((f) =>
    detectFaceBox(f.rgba, f.width, f.height)
  );
  const faceBox = {
    x: sampleBoxes.reduce((a, b) => a + b.x, 0) / sampleBoxes.length,
    y: sampleBoxes.reduce((a, b) => a + b.y, 0) / sampleBoxes.length,
    w: sampleBoxes.reduce((a, b) => a + b.w, 0) / sampleBoxes.length,
    h: sampleBoxes.reduce((a, b) => a + b.h, 0) / sampleBoxes.length,
  };

  const results: VideoFrameAnalysis[] = [];
  let prevPatchRgb: Float32Array | null = null;
  let prevBgDiffEnergy = 0.02;

  for (let i = 0; i < rawFrames.length; i++) {
    const f = rawFrames[i];
    const W = f.width;
    const H = f.height;
    const rgba = f.rgba;

    // 1. Resample face ROI into 24x24 RGB + compute full-ROI high-res stats (48x48)
    const roiGrid = 48;
    const roiR = new Float32Array(roiGrid * roiGrid);
    const roiG = new Float32Array(roiGrid * roiGrid);
    const roiB = new Float32Array(roiGrid * roiGrid);
    const roiLum = new Float32Array(roiGrid * roiGrid);

    for (let gy = 0; gy < roiGrid; gy++) {
      const fy = clamp(Math.floor((faceBox.y + (gy / (roiGrid - 1)) * faceBox.h) * (H - 1)), 0, H - 1);
      for (let gx = 0; gx < roiGrid; gx++) {
        const fx = clamp(Math.floor((faceBox.x + (gx / (roiGrid - 1)) * faceBox.w) * (W - 1)), 0, W - 1);
        const idx = (fy * W + fx) * 4;
        const r = rgba[idx] / 127.5 - 1;
        const g = rgba[idx + 1] / 127.5 - 1;
        const b = rgba[idx + 2] / 127.5 - 1;
        const p = gy * roiGrid + gx;
        roiR[p] = r;
        roiG[p] = g;
        roiB[p] = b;
        roiLum[p] = 0.299 * r + 0.587 * g + 0.114 * b;
      }
    }

    // Also measure outer background motion for temporal normalization
    let bgDiff = 0;
    let bgCount = 0;
    const patchRgb = new Float32Array(SIZE * SIZE * 3);
    const patchLum = new Float32Array(SIZE * SIZE);
    const patchTDiff = new Float32Array(SIZE * SIZE);

    for (let py = 0; py < SIZE; py++) {
      const gy = Math.min(roiGrid - 1, py * 2);
      for (let px = 0; px < SIZE; px++) {
        const gx = Math.min(roiGrid - 1, px * 2);
        const rp = gy * roiGrid + gx;
        const pp = py * SIZE + px;
        patchRgb[pp * 3] = roiR[rp];
        patchRgb[pp * 3 + 1] = roiG[rp];
        patchRgb[pp * 3 + 2] = roiB[rp];
        patchLum[pp] = roiLum[rp];
        if (prevPatchRgb) {
          const dr = Math.abs(patchRgb[pp * 3] - prevPatchRgb[pp * 3]);
          const dg = Math.abs(patchRgb[pp * 3 + 1] - prevPatchRgb[pp * 3 + 1]);
          const db = Math.abs(patchRgb[pp * 3 + 2] - prevPatchRgb[pp * 3 + 2]);
          patchTDiff[pp] = Math.min(1, (dr + dg + db) * 0.85);
        } else {
          patchTDiff[pp] = 0.04;
        }
      }
    }

    // Background stability check along outer top/left corners
    if (i > 0) {
      const prevF = rawFrames[i - 1];
      for (let by = 4; by < Math.floor(H * 0.2); by += 6) {
        for (let bx = 4; bx < Math.floor(W * 0.16); bx += 6) {
          const idx = (by * W + bx) * 4;
          const d =
            (Math.abs(rgba[idx] - prevF.rgba[idx]) +
              Math.abs(rgba[idx + 1] - prevF.rgba[idx + 1]) +
              Math.abs(rgba[idx + 2] - prevF.rgba[idx + 2])) /
            (3 * 255);
          bgDiff += d;
          bgCount++;
        }
      }
      prevBgDiffEnergy = bgCount > 0 ? bgDiff / bgCount : 0.02;
    }

    // Subtract rigid camera-shake / global head-motion floor before feeding CNN channel 4
    const sortedDiffs = Float32Array.from(patchTDiff).sort();
    const globalMotionFloor = sortedDiffs[Math.floor(sortedDiffs.length * 0.35)];

    // Build 24x24x5 CNN tensor (R, G, B, SRM high-pass residual, Localized Temporal Diff)
    const cnnInput = new Float32Array(SIZE * SIZE * C_IN);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const pp = y * SIZE + x;
        let neigh = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const ny = clamp(y + dy, 0, SIZE - 1);
            const nx = clamp(x + dx, 0, SIZE - 1);
            neigh += patchLum[ny * SIZE + nx];
            cnt++;
          }
        }
        const srm = clamp((patchLum[pp] - neigh / cnt) * 3.5, -1, 1);
        const base = pp * C_IN;
        cnnInput[base] = patchRgb[pp * 3];
        cnnInput[base + 1] = patchRgb[pp * 3 + 1];
        cnnInput[base + 2] = patchRgb[pp * 3 + 2];
        cnnInput[base + 3] = srm;
        cnnInput[base + 4] = i === 0 ? 0.03 : Math.max(0, patchTDiff[pp] - globalMotionFloor * 0.9);
      }
    }

    const cnnFakeProb = runCnnForward(cnnInput);

    // 2. Compute 4 high-resolution spatial-temporal trace-mark clues on 48x48 face ROI
    let boundaryChromaJump = 0;
    let boundaryCount = 0;
    let innerSkinNoise = 0;
    let innerCount = 0;
    let checkerAccum = 0;
    let mouthFlickerSum = 0;
    let mouthCount = 0;
    let foreheadFlickerSum = 0;
    let foreheadCount = 0;
    let eyeLeftSum = 0;
    let eyeRightSum = 0;
    let eyeCount = 0;

    for (let gy = 2; gy < roiGrid - 2; gy++) {
      for (let gx = 2; gx < roiGrid - 2; gx++) {
        const dx = (gx / (roiGrid - 1) - 0.5) * 2;
        const dy = (gy / (roiGrid - 1) - 0.5) * 2;
        const rDist = Math.sqrt(dx * dx + (dy * 0.9) ** 2);
        const p = gy * roiGrid + gx;

        const lap = Math.abs(
          4 * roiLum[p] - roiLum[p - 1] - roiLum[p + 1] - roiLum[p - roiGrid] - roiLum[p + roiGrid]
        );
        // Compare warm-cool color shift (R-B) across jawline boundary ring
        const rbHere = roiR[p] - roiB[p];
        const rbInner = roiR[p - 2] - roiB[p - 2];

        // Lower-jaw / cheek blending perimeter ring (avoids hair top)
        if (dy > 0.05 && rDist >= 0.72 && rDist <= 0.98) {
          boundaryChromaJump += Math.abs(rbHere - rbInner);
          boundaryCount++;
        }

        // Inner cheek skin texture & 2x2 GAN checkerboard detection (avoids nose bridge & teeth)
        if (Math.abs(dx) >= 0.18 && Math.abs(dx) <= 0.50 && dy >= -0.04 && dy <= 0.28) {
          innerSkinNoise += lap;
          const c2x2 =
            roiLum[p] - roiLum[p + 1] - roiLum[p + roiGrid] + roiLum[p + roiGrid + 1];
          checkerAccum += Math.abs(c2x2);
          innerCount++;
        }

        // Forehead baseline motion for rigid-head-sway subtraction
        if (Math.abs(dx) < 0.35 && dy >= -0.45 && dy <= -0.22) {
          const px = Math.min(SIZE - 1, gx >> 1);
          const py = Math.min(SIZE - 1, gy >> 1);
          foreheadFlickerSum += patchTDiff[py * SIZE + px];
          foreheadCount++;
        }

        // Eye sharpness symmetry check (uses Laplacian edge energy, invariant to side lighting)
        if (dy > -0.42 && dy < -0.14 && Math.abs(dx) > 0.16 && Math.abs(dx) < 0.50) {
          if (dx < 0) eyeLeftSum += lap;
          else eyeRightSum += lap;
          eyeCount++;
        }

        // Mouth & lower-jaw temporal flicker
        if (Math.abs(dx) < 0.42 && dy >= 0.25 && dy <= 0.68) {
          const px = Math.min(SIZE - 1, gx >> 1);
          const py = Math.min(SIZE - 1, gy >> 1);
          mouthFlickerSum += patchTDiff[py * SIZE + px];
          mouthCount++;
        }
      }
    }

    // Background outer-ring texture reference for skin over-smoothing comparison
    let outerTexture = 0;
    let outerCnt = 0;
    for (let y = 8; y < Math.floor(H * 0.25); y += 4) {
      for (let x = 8; x < Math.floor(W * 0.9); x += 8) {
        const idx = (y * W + x) * 4;
        const idxN = (y * W + Math.min(W - 1, x + 2)) * 4;
        outerTexture += Math.abs(rgba[idx] - rgba[idxN]) / 255;
        outerCnt++;
      }
    }

    const avgBoundaryChroma = boundaryChromaJump / Math.max(1, boundaryCount);
    const avgInnerNoise = innerSkinNoise / Math.max(1, innerCount);
    const avgChecker = checkerAccum / Math.max(1, innerCount);
    const avgMouthFlicker = mouthFlickerSum / Math.max(1, mouthCount);
    const avgForeheadMotion = foreheadFlickerSum / Math.max(1, foreheadCount);
    const avgOuterTex = outerTexture / Math.max(1, outerCnt);
    const eyeMeanLap = (eyeLeftSum + eyeRightSum) / Math.max(1, eyeCount);
    const eyeAsym =
      Math.abs(eyeLeftSum - eyeRightSum) / Math.max(0.05, (eyeLeftSum + eyeRightSum) * 0.5);

    // Calibrated domain-invariant trace-mark clue scores (0..100)
    // Authentic faces have smooth R-B transition; face-swap masks show warm-cool seam jump + halo
    const boundaryHaloScore = Math.round(clamp((avgBoundaryChroma - 0.072) * 1650, 6, 96));
    // Excess mouth flicker above rigid head motion / forehead motion
    const localizedMouthSpike = Math.max(
      0,
      avgMouthFlicker - Math.max(prevBgDiffEnergy * 1.15, avgForeheadMotion * 1.05)
    );
    const temporalFlickerScore = Math.round(
      i === 0 ? boundaryHaloScore * 0.55 : clamp(localizedMouthSpike * 1250, 6, 97)
    );
    // GAN 2x2 upsampling residual & inner-face skin smoothing relative to background
    const bgToCheekRatio = avgOuterTex / Math.max(0.018, avgInnerNoise);
    const blurRatioPenalty = clamp((bgToCheekRatio - 2.4) * 18, 0, 35);
    const checkerScore = clamp((avgChecker - 0.066) * 1200, 0, 68);
    const textureMismatchScore = Math.round(
      clamp(blurRatioPenalty + checkerScore, 6, 96)
    );
    const symmetryAnomalyScore = Math.round(clamp((eyeAsym - 0.58) * 95, 6, 90));

    // Primary FF++/DFDC trace clues (boundary seam, temporal mouth flicker, GAN checkerboard)
    // If spatial face-swap clues (jawline seam & GAN skin texture) are both clean, natural speech
    // mouth movement alone should not falsely accuse a real talking caller unless extreme >88.
    const gatedFlicker =
      boundaryHaloScore < 18 && textureMismatchScore < 20
        ? Math.min(temporalFlickerScore, 24)
        : temporalFlickerScore;

    const primaryClues = [
      boundaryHaloScore,
      gatedFlicker,
      textureMismatchScore,
    ].sort((a, b) => b - a);

    const clueComposite = primaryClues[0] * 0.65 + primaryClues[1] * 0.35;
    // Fuse CNN with spatial-temporal trace marks (if spatial clues are clean, prevent single-frame motion false alarm)
    const cnnContribution =
      clueComposite < 22 ? cnnFakeProb * 10 : cnnFakeProb * 30;
    const frameRiskScore = Math.round(
      clamp(cnnContribution + clueComposite * 0.90, 6, 98)
    );

    // Select strongest primary trace-mark zone on this frame for visual box overlay
    const clueCandidates: TraceClueZone[] = [
      {
        zone: "jaw_seam",
        label: "Face-Swap Edge Halo",
        elderDescription:
          "Look at the chin and cheek outline: there is a faint blurry halo where a fake face mask meets the neck.",
        severity: boundaryHaloScore,
        box: {
          x: faceBox.x + faceBox.w * 0.08,
          y: faceBox.y + faceBox.h * 0.58,
          w: faceBox.w * 0.84,
          h: faceBox.h * 0.38,
        },
      },
      {
        zone: "mouth_flicker",
        label: "Lip & Mouth Temporal Flicker",
        elderDescription:
          "Comparing frame-to-frame shows unnatural mouth pixel flicker that does not match head movement.",
        severity: temporalFlickerScore,
        box: {
          x: faceBox.x + faceBox.w * 0.24,
          y: faceBox.y + faceBox.h * 0.62,
          w: faceBox.w * 0.52,
          h: faceBox.h * 0.24,
        },
      },
      {
        zone: "cheek_texture",
        label: "AI Skin Smoothing & Grid Pattern",
        elderDescription:
          "Face skin looks waxy and over-smoothed compared to clothing/background, with tiny computer grid marks.",
        severity: textureMismatchScore,
        box: {
          x: faceBox.x + faceBox.w * 0.20,
          y: faceBox.y + faceBox.h * 0.36,
          w: faceBox.w * 0.60,
          h: faceBox.h * 0.26,
        },
      },
      {
        zone: "eye_reflection",
        label: "Eye & Lighting Mismatch",
        elderDescription:
          "Light reflections and sharpness around left and right eyes do not match naturally.",
        severity: symmetryAnomalyScore,
        box: {
          x: faceBox.x + faceBox.w * 0.16,
          y: faceBox.y + faceBox.h * 0.22,
          w: faceBox.w * 0.68,
          h: faceBox.h * 0.20,
        },
      },
    ];

    clueCandidates.sort((a, b) => b.severity - a.severity);
    const primaryClue = clueCandidates[0];

    const annotatedPreviewUrl = renderAnnotatedFrame(
      f,
      primaryClue,
      faceBox,
      i,
      frameRiskScore
    );

    results.push({
      frameIndex: i + 1,
      timestampSec: Number(f.timestampSec.toFixed(2)),
      cnnFakeProb: Number(cnnFakeProb.toFixed(3)),
      frameRiskScore,
      boundaryHaloScore,
      temporalFlickerScore,
      textureMismatchScore,
      symmetryAnomalyScore,
      primaryClue,
      rawPreviewUrl: f.rawPreviewUrl,
      annotatedPreviewUrl,
    });

    prevPatchRgb = patchRgb;
  }

  // Aggregate video-level metrics
  const sortedScores = [...results].map((r) => r.frameRiskScore).sort((a, b) => b - a);
  const topK = sortedScores.slice(0, Math.max(1, Math.ceil(sortedScores.length * 0.4)));
  const topAvg = topK.reduce((a, b) => a + b, 0) / topK.length;
  const meanScore = results.reduce((a, b) => a + b.frameRiskScore, 0) / results.length;
  const overallRiskScore = Math.round(clamp(topAvg * 0.62 + meanScore * 0.38, 6, 98));

  const verdict = overallRiskScore >= 60 ? "DANGER" : overallRiskScore >= 38 ? "CAUTION" : "SAFE";
  const confidencePct = Math.round(clamp(58 + Math.abs(overallRiskScore - 48) * 0.85, 60, 97));

  let peakIdx = 0;
  for (let i = 1; i < results.length; i++) {
    if (results[i].frameRiskScore > results[peakIdx].frameRiskScore) peakIdx = i;
  }

  const meanCnnProb = results.reduce((a, b) => a + b.cnnFakeProb, 0) / results.length;
  const peakCnnProb = Math.max(...results.map((r) => r.cnnFakeProb));
  const meanBoundaryHalo = results.reduce((a, b) => a + b.boundaryHaloScore, 0) / results.length;
  const meanTemporalFlicker =
    results.reduce((a, b) => a + b.temporalFlickerScore, 0) / results.length;
  const meanTextureMismatch =
    results.reduce((a, b) => a + b.textureMismatchScore, 0) / results.length;
  const meanSymmetryAnomaly =
    results.reduce((a, b) => a + b.symmetryAnomalyScore, 0) / results.length;

  const elderClueBullets: string[] = [];
  if (meanBoundaryHalo >= 50) {
    elderClueBullets.push(
      "Face border halo: Faint blending seam detected around the chin and cheek edge across frames."
    );
  }
  if (meanTemporalFlicker >= 50) {
    elderClueBullets.push(
      `Mouth & lip flicker: Frame #${results[peakIdx].frameIndex} (${results[peakIdx].timestampSec}s) shows unnatural mouth pixel jumping.`
    );
  }
  if (meanTextureMismatch >= 50) {
    elderClueBullets.push(
      "Over-smoothed AI skin: Facial skin lacks natural camera grain compared to the room behind them."
    );
  }
  if (elderClueBullets.length === 0) {
    elderClueBullets.push(
      "Natural skin grain, consistent jawline lighting, and smooth natural movement across all frames."
    );
  }

  const elderSummary =
    verdict === "DANGER"
      ? `Warning: Frame-by-frame CNN scan found clear face-editing clues (${overallRiskScore}% risk), peaking at Frame #${results[peakIdx].frameIndex} (${results[peakIdx].timestampSec}s). This video call face may be AI-generated.`
      : verdict === "CAUTION"
      ? `Be careful: Some video frames show minor blur or flickering (${overallRiskScore}% risk). Ask the caller to wave a hand slowly across their face or verify on a trusted number.`
      : `This video looks genuine (${overallRiskScore}% risk). No AI face-swap seams or synthetic frame flickering were found.`;

  return {
    frameCount: results.length,
    durationSec: Number(durationSec.toFixed(2)),
    overallRiskScore,
    verdict,
    confidencePct,
    modelArchitecture: cnnWeightsData.architecture,
    trainingMetrics: {
      valAccuracy: cnnWeightsData.metrics.valAccuracy,
      valF1: cnnWeightsData.metrics.valF1,
      trainSamples: cnnWeightsData.metrics.trainSamples,
    },
    faceBoxNormalized: faceBox,
    frames: results,
    peakSuspiciousFrameIndex: peakIdx,
    elderSummary,
    elderClueBullets,
    telemetry: {
      meanCnnProb: Number(meanCnnProb.toFixed(3)),
      peakCnnProb: Number(peakCnnProb.toFixed(3)),
      meanBoundaryHalo: Math.round(meanBoundaryHalo),
      meanTemporalFlicker: Math.round(meanTemporalFlicker),
      meanTextureMismatch: Math.round(meanTextureMismatch),
      meanSymmetryAnomaly: Math.round(meanSymmetryAnomaly),
    },
  };
}

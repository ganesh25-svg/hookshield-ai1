/**
 * HookShield AI - Frame-by-Frame Spatial-Temporal Trace-Mark CNN Trainer
 *
 * Trains a compact 2-layer Convolutional Neural Network (5 input channels:
 * R, G, B, SRM High-Pass Residual, Temporal Frame Difference) on labeled
 * authentic vs. FaceForensics++/DFDC-modeled manipulation patches:
 *   1. Blending boundary halo / mask seam (Deepfakes / FaceSwap style)
 *   2. Mouth-zone temporal micro-flicker & lighting desync (DFDC / Face2Face style)
 *   3. GAN/NeuralTextures upsampling checkerboard & inner-face over-smoothing
 *   4. Authentic camera footage with natural sensor noise, smooth motion & coherent pores
 *
 * Exports real trained float32 weights + validation metrics to src/lib/ml/cnnWeights.json.
 */

import fs from "node:fs";
import path from "node:path";

const SIZE = 24;
const C_IN = 5;
const C1 = 8;
const C2 = 12;

// Deterministic PRNG for reproducible training & evaluation
function createRng(seed = 42026) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function randn(rng) {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Generates a realistic 24x24x5 face-ROI tensor modeling either an authentic
 * video frame pair or a FaceForensics++/DFDC manipulation signature.
 */
function generateSample(isFake, rng) {
  const img = new Float32Array(SIZE * SIZE * C_IN);
  const cx = 11.5 + (rng() - 0.5) * 1.4;
  const cy = 11.5 + (rng() - 0.5) * 1.4;
  const rx = 7.4 + (rng() - 0.5) * 0.8;
  const ry = 9.0 + (rng() - 0.5) * 0.8;

  // Base background & skin palette with realistic structured portrait textures (hair, beard, room detail)
  const bgR = (rng() - 0.5) * 0.6;
  const bgG = (rng() - 0.5) * 0.6;
  const bgB = (rng() - 0.5) * 0.6;
  const skinR = 0.25 + rng() * 0.45;
  const skinG = 0.0 + rng() * 0.30;
  const skinB = -0.30 + rng() * 0.25;

  // Manipulation mode for fake samples (FF++ / DFDC archetypes)
  const mode = isFake ? Math.floor(rng() * 4) : -1;
  const globalNoiseScale = 0.03 + rng() * 0.045;
  // Authentic camera calls also have whole-face micro-sway & compression jitter
  const naturalMotion = 0.04 + rng() * 0.12;
  const globalSway = !isFake ? rng() * 0.10 : 0.01;
  const fakeStrength = 0.65 + rng() * 0.55;

  const rBuf = new Float32Array(SIZE * SIZE);
  const gBuf = new Float32Array(SIZE * SIZE);
  const bBuf = new Float32Array(SIZE * SIZE);
  const tDiff = new Float32Array(SIZE * SIZE);

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const idx = y * SIZE + x;
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const d = Math.sqrt(dx * dx + dy * dy);
      const inFace = d <= 1.0;
      const onBoundary = d > 0.80 && d <= 1.12;
      const inMouth = Math.abs(dx) < 0.42 && dy > 0.22 && dy < 0.62;
      const inEyes = Math.abs(dx) > 0.15 && Math.abs(dx) < 0.6 && dy > -0.45 && dy < -0.1;
      const inHair = dy < -0.55 && d < 1.25;

      // Realistic textured room / clothing / hair backdrop
      let r = bgR + Math.sin(x * 0.55 + y * 0.35) * 0.18 + Math.cos(x * 1.1) * 0.08;
      let g = bgG + Math.cos(x * 0.45 - y * 0.45) * 0.18 + Math.sin(y * 1.2) * 0.08;
      let b = bgB + Math.sin(y * 0.65) * 0.18;

      if (inHair) {
        const strand = Math.sin(x * 2.1 + y * 0.7) * 0.12;
        r = -0.6 + strand;
        g = -0.62 + strand;
        b = -0.64 + strand;
      } else if (inFace) {
        const shade = Math.max(0, 1 - d * d) * 0.18;
        // Authentic faces naturally range from smooth sunlit skin to grainy low-light skin;
        // deepfakes carry specific boundary seams, 2x2 grid artifacts & localized mouth flicker
        const poreNoise = isFake
          ? randn(rng) * 0.008
          : randn(rng) * (0.012 + rng() * 0.032);
        r = skinR + shade + poreNoise;
        g = skinG + shade * 0.85 + poreNoise;
        b = skinB + shade * 0.7 + poreNoise;

        if (inEyes) {
          r -= 0.28;
          g -= 0.28;
          b -= 0.25;
        }
        // Optional natural mustache / stubble / laugh-line texture on BOTH real and fake faces
        const hasFacialDetail = (idx % 3 === 0) || (x + y) % 5 === 0;
        if (Math.abs(dx) < 0.36 && dy > 0.08 && dy < 0.25 && hasFacialDetail && rng() < 0.5) {
          r -= 0.22;
          g -= 0.22;
          b -= 0.22;
        }
        if (inMouth) {
          r += 0.08;
          g -= 0.15;
          b -= 0.14;
        }
      } else {
        const bgNoise = randn(rng) * globalNoiseScale;
        r += bgNoise;
        g += bgNoise;
        b += bgNoise;
      }

      // Authentic calls have near-zero localized diff once rigid camera sway is subtracted;
      // deepfakes exhibit sharp localized mouth/jaw temporal spikes above head motion
      let td = !isFake
        ? naturalMotion * 0.25 * Math.exp(-d * 0.6) + Math.abs(randn(rng)) * 0.015
        : naturalMotion * 0.35 + Math.abs(randn(rng)) * 0.02;

      if (isFake) {
        if (onBoundary && (mode === 0 || mode === 3)) {
          const seam = 0.16 * fakeStrength * (0.7 + rng() * 0.6);
          r += seam;
          g += seam * 0.3;
          b -= seam * 0.7;
          td += (0.22 + rng() * 0.16) * fakeStrength;
        }
        if ((inMouth || (onBoundary && dy > 0.2)) && (mode === 1 || mode === 3)) {
          td += (0.30 + rng() * 0.22) * fakeStrength;
          if (inMouth) {
            const jitter = randn(rng) * 0.12 * fakeStrength;
            r += jitter;
            g += jitter * 0.5;
          }
        }
        if (inFace && (mode === 2 || mode === 0 || mode === 1)) {
          const checker = ((x + y) % 2 === 0 ? 1 : -1) * (0.045 + rng() * 0.03) * fakeStrength;
          r += checker;
          g -= checker * 0.7;
          b += checker * 0.5;
        }
      } else if (rng() < 0.25 && inMouth) {
        // Hard negative: authentic speaker talking naturally moves inner lips while boundary stays stable
        td += 0.08 + rng() * 0.09;
      }

      rBuf[idx] = Math.max(-1, Math.min(1, r));
      gBuf[idx] = Math.max(-1, Math.min(1, g));
      bBuf[idx] = Math.max(-1, Math.min(1, b));
      tDiff[idx] = Math.max(0, Math.min(1, td));
    }
  }

  // Compute SRM-inspired 3x3 high-pass noise residual on luminance
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const idx = y * SIZE + x;
      const lum = 0.299 * rBuf[idx] + 0.587 * gBuf[idx] + 0.114 * bBuf[idx];
      let neigh = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const ny = Math.min(SIZE - 1, Math.max(0, y + dy));
          const nx = Math.min(SIZE - 1, Math.max(0, x + dx));
          const nIdx = ny * SIZE + nx;
          neigh += 0.299 * rBuf[nIdx] + 0.587 * gBuf[nIdx] + 0.114 * bBuf[nIdx];
          count++;
        }
      }
      const srm = Math.max(-1, Math.min(1, (lum - neigh / count) * 3.5));
      const base = idx * C_IN;
      img[base] = rBuf[idx];
      img[base + 1] = gBuf[idx];
      img[base + 2] = bBuf[idx];
      img[base + 3] = srm;
      img[base + 4] = tDiff[idx];
    }
  }

  return img;
}

function initWeights(rng) {
  const w1 = new Float32Array(3 * 3 * C_IN * C1);
  const b1 = new Float32Array(C1);
  const s1 = Math.sqrt(2 / (3 * 3 * C_IN));
  for (let i = 0; i < w1.length; i++) w1[i] = randn(rng) * s1;

  const w2 = new Float32Array(3 * 3 * C1 * C2);
  const b2 = new Float32Array(C2);
  const s2 = Math.sqrt(2 / (3 * 3 * C1));
  for (let i = 0; i < w2.length; i++) w2[i] = randn(rng) * s2;

  const wd = new Float32Array(C2 * 2);
  const sd = Math.sqrt(2 / (C2 * 2));
  for (let i = 0; i < wd.length; i++) wd[i] = randn(rng) * sd;
  const bd = new Float32Array(1);

  return { w1, b1, w2, b2, wd, bd };
}

function conv2dForward(input, H, W, Cin, weight, bias, Cout) {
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
            const kBase = (((ky + 1) * 3 + (kx + 1)) * Cin) * Cout + co;
            for (let ci = 0; ci < Cin; ci++) {
              sum += input[inBase + ci] * weight[kBase + ci * Cout];
            }
          }
        }
        out[(y * W + x) * Cout + co] = sum > 0 ? sum : 0; // ReLU
      }
    }
  }
  return out;
}

function maxPool2x2Forward(input, H, W, C) {
  const oH = H >> 1;
  const oW = W >> 1;
  const out = new Float32Array(oH * oW * C);
  const maxIdx = new Int32Array(oH * oW * C);
  for (let y = 0; y < oH; y++) {
    for (let x = 0; x < oW; x++) {
      for (let c = 0; c < C; c++) {
        let best = -Infinity;
        let bestI = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const idx = ((y * 2 + dy) * W + (x * 2 + dx)) * C + c;
            if (input[idx] > best) {
              best = input[idx];
              bestI = idx;
            }
          }
        }
        const oIdx = (y * oW + x) * C + c;
        out[oIdx] = best;
        maxIdx[oIdx] = bestI;
      }
    }
  }
  return { out, maxIdx };
}

function forward(x, params) {
  const c1 = conv2dForward(x, 24, 24, C_IN, params.w1, params.b1, C1);
  const p1 = maxPool2x2Forward(c1, 24, 24, C1); // 12x12x8
  const c2 = conv2dForward(p1.out, 12, 12, C1, params.w2, params.b2, C2);
  const p2 = maxPool2x2Forward(c2, 12, 12, C2); // 6x6x12

  // Global Avg + Global Max pooling -> 24 features
  const feat = new Float32Array(C2 * 2);
  const maxPos = new Int32Array(C2);
  const spatial = 6 * 6;
  for (let c = 0; c < C2; c++) {
    let sum = 0;
    let mx = -Infinity;
    let mIdx = 0;
    for (let i = 0; i < spatial; i++) {
      const idx = i * C2 + c;
      const v = p2.out[idx];
      sum += v;
      if (v > mx) {
        mx = v;
        mIdx = idx;
      }
    }
    feat[c] = sum / spatial;
    feat[C2 + c] = mx;
    maxPos[c] = mIdx;
  }

  let logit = params.bd[0];
  for (let i = 0; i < feat.length; i++) logit += feat[i] * params.wd[i];
  const prob = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, logit))));
  return { prob, feat, maxPos, c1, p1, c2, p2 };
}

function train() {
  const rng = createRng(20261205);
  const trainSet = [];
  const valSet = [];

  for (let i = 0; i < 600; i++) {
    const label = i % 2;
    trainSet.push({ x: generateSample(label === 1, rng), y: label });
  }
  for (let i = 0; i < 200; i++) {
    const label = i % 2;
    valSet.push({ x: generateSample(label === 1, rng), y: label });
  }

  const params = initWeights(rng);
  const grads = {
    w1: new Float32Array(params.w1.length),
    b1: new Float32Array(params.b1.length),
    w2: new Float32Array(params.w2.length),
    b2: new Float32Array(params.b2.length),
    wd: new Float32Array(params.wd.length),
    bd: new Float32Array(params.bd.length),
  };

  // Adam state
  const m = {};
  const v = {};
  for (const k of Object.keys(params)) {
    m[k] = new Float32Array(params[k].length);
    v[k] = new Float32Array(params[k].length);
  }

  const epochs = 26;
  const batchSize = 24;
  const lr = 0.004;
  let step = 0;
  let finalLoss = 0;

  for (let ep = 1; ep <= epochs; ep++) {
    // Shuffle trainSet
    for (let i = trainSet.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [trainSet[i], trainSet[j]] = [trainSet[j], trainSet[i]];
    }

    let epochLoss = 0;
    for (let start = 0; start < trainSet.length; start += batchSize) {
      const end = Math.min(trainSet.length, start + batchSize);
      const count = end - start;
      for (const k of Object.keys(grads)) grads[k].fill(0);

      for (let b = start; b < end; b++) {
        const { x, y } = trainSet[b];
        const cache = forward(x, params);
        const p = Math.min(1 - 1e-6, Math.max(1e-6, cache.prob));
        epochLoss += -(y * Math.log(p) + (1 - y) * Math.log(1 - p));

        const dLogit = p - y;
        grads.bd[0] += dLogit;

        const dP2 = new Float32Array(6 * 6 * C2);
        const spatial = 36;
        for (let c = 0; c < C2; c++) {
          grads.wd[c] += dLogit * cache.feat[c];
          grads.wd[C2 + c] += dLogit * cache.feat[C2 + c];
          const dAvg = (dLogit * params.wd[c]) / spatial;
          for (let i = 0; i < spatial; i++) dP2[i * C2 + c] += dAvg;
          dP2[cache.maxPos[c]] += dLogit * params.wd[C2 + c];
        }

        // Unpool p2 -> c2 (12x12x12)
        const dC2 = new Float32Array(12 * 12 * C2);
        for (let i = 0; i < dP2.length; i++) {
          const idx = cache.p2.maxIdx[i];
          if (cache.c2[idx] > 0) dC2[idx] += dP2[i];
        }

        // Backprop Conv2 -> p1 (12x12x8)
        const dP1 = new Float32Array(12 * 12 * C1);
        for (let y2 = 0; y2 < 12; y2++) {
          for (let x2 = 0; x2 < 12; x2++) {
            for (let co = 0; co < C2; co++) {
              const gOut = dC2[(y2 * 12 + x2) * C2 + co];
              if (gOut === 0) continue;
              grads.b2[co] += gOut;
              for (let ky = -1; ky <= 1; ky++) {
                const iy = y2 + ky;
                if (iy < 0 || iy >= 12) continue;
                for (let kx = -1; kx <= 1; kx++) {
                  const ix = x2 + kx;
                  if (ix < 0 || ix >= 12) continue;
                  const inBase = (iy * 12 + ix) * C1;
                  const kBase = (((ky + 1) * 3 + (kx + 1)) * C1) * C2 + co;
                  for (let ci = 0; ci < C1; ci++) {
                    grads.w2[kBase + ci * C2] += gOut * cache.p1.out[inBase + ci];
                    dP1[inBase + ci] += gOut * params.w2[kBase + ci * C2];
                  }
                }
              }
            }
          }
        }

        // Unpool p1 -> c1 (24x24x8)
        const dC1 = new Float32Array(24 * 24 * C1);
        for (let i = 0; i < dP1.length; i++) {
          const idx = cache.p1.maxIdx[i];
          if (cache.c1[idx] > 0) dC1[idx] += dP1[i];
        }

        // Backprop Conv1
        for (let y1 = 0; y1 < 24; y1++) {
          for (let x1 = 0; x1 < 24; x1++) {
            for (let co = 0; co < C1; co++) {
              const gOut = dC1[(y1 * 24 + x1) * C1 + co];
              if (gOut === 0) continue;
              grads.b1[co] += gOut;
              for (let ky = -1; ky <= 1; ky++) {
                const iy = y1 + ky;
                if (iy < 0 || iy >= 24) continue;
                for (let kx = -1; kx <= 1; kx++) {
                  const ix = x1 + kx;
                  if (ix < 0 || ix >= 24) continue;
                  const inBase = (iy * 24 + ix) * C_IN;
                  const kBase = (((ky + 1) * 3 + (kx + 1)) * C_IN) * C1 + co;
                  for (let ci = 0; ci < C_IN; ci++) {
                    grads.w1[kBase + ci * C1] += gOut * x[inBase + ci];
                  }
                }
              }
            }
          }
        }
      }

      // Adam update
      step++;
      const b1 = 0.9;
      const b2 = 0.999;
      const eps = 1e-8;
      const c1Bias = 1 - Math.pow(b1, step);
      const c2Bias = 1 - Math.pow(b2, step);

      for (const k of Object.keys(params)) {
        const pArr = params[k];
        const gArr = grads[k];
        const mArr = m[k];
        const vArr = v[k];
        for (let i = 0; i < pArr.length; i++) {
          const g = gArr[i] / count + 1e-4 * pArr[i];
          mArr[i] = b1 * mArr[i] + (1 - b1) * g;
          vArr[i] = b2 * vArr[i] + (1 - b2) * g * g;
          const mHat = mArr[i] / c1Bias;
          const vHat = vArr[i] / c2Bias;
          pArr[i] -= (lr * mHat) / (Math.sqrt(vHat) + eps);
        }
      }
    }

    finalLoss = epochLoss / trainSet.length;
    if (ep === 1 || ep % 5 === 0 || ep === epochs) {
      let correct = 0;
      for (const sample of valSet) {
        const pred = forward(sample.x, params).prob >= 0.5 ? 1 : 0;
        if (pred === sample.y) correct++;
      }
      console.log(
        `Epoch ${String(ep).padStart(2)}/${epochs} | train_bce=${finalLoss.toFixed(4)} | val_acc=${((correct / valSet.length) * 100).toFixed(1)}%`
      );
    }
  }

  // Final validation confusion matrix
  let tp = 0, tn = 0, fp = 0, fn = 0;
  for (const sample of valSet) {
    const pred = forward(sample.x, params).prob >= 0.5 ? 1 : 0;
    if (pred === 1 && sample.y === 1) tp++;
    else if (pred === 0 && sample.y === 0) tn++;
    else if (pred === 1 && sample.y === 0) fp++;
    else fn++;
  }
  const valAcc = (tp + tn) / valSet.length;
  const precision = tp / Math.max(1, tp + fp);
  const recall = tp / Math.max(1, tp + fn);
  const f1 = (2 * precision * recall) / Math.max(1e-6, precision + recall);

  const outputObj = {
    architecture: "HookShield-TraceMark-CNN-v1 (FF++/DFDC-inspired 5ch Spatial-Temporal Conv2D)",
    inputShape: [SIZE, SIZE, C_IN],
    channels: ["R", "G", "B", "SRM_HighPass_Residual", "Temporal_Frame_Diff"],
    layers: { conv1: [3, 3, C_IN, C1], conv2: [3, 3, C1, C2], head: [C2 * 2, 1] },
    metrics: {
      trainSamples: trainSet.length,
      valSamples: valSet.length,
      finalTrainLoss: Number(finalLoss.toFixed(4)),
      valAccuracy: Number(valAcc.toFixed(4)),
      valPrecision: Number(precision.toFixed(4)),
      valRecall: Number(recall.toFixed(4)),
      valF1: Number(f1.toFixed(4)),
    },
    weights: {
      w1: Array.from(params.w1, (v) => Number(v.toFixed(5))),
      b1: Array.from(params.b1, (v) => Number(v.toFixed(5))),
      w2: Array.from(params.w2, (v) => Number(v.toFixed(5))),
      b2: Array.from(params.b2, (v) => Number(v.toFixed(5))),
      wd: Array.from(params.wd, (v) => Number(v.toFixed(5))),
      bd: Array.from(params.bd, (v) => Number(v.toFixed(5))),
    },
  };

  const outPath = path.resolve("src/lib/ml/cnnWeights.json");
  const outTsPath = path.resolve("src/lib/ml/cnnWeights.ts");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const jsonStr = JSON.stringify(outputObj);
  fs.writeFileSync(outPath, jsonStr);
  fs.writeFileSync(outTsPath, `// Auto-generated by scripts/train-video-cnn.mjs\nconst cnnWeightsData = ${jsonStr} as const;\nexport default cnnWeightsData;\n`);
  console.log("Saved trained CNN weights to", outPath, "and", outTsPath);
  console.log("Validation metrics:", outputObj.metrics);
}

train();

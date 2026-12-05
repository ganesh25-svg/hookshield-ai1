import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";

import { analyzeAudioSamples } from "../src/lib/ml/audioForensics.ts";
import { analyzeScamHookText } from "../src/lib/ml/hookAnalyzer.ts";
import { analyzeVideoFramesWithCnn } from "../src/lib/ml/videoCnn.ts";
import { buildComplaintPackage } from "../src/lib/complaint/complaintAssistant.ts";
import { DEMO_SCENARIOS } from "../src/lib/demo/scenarios.ts";

const FFMPEG = "C:\\Program Files\\KeyShot Studio\\bin\\ffmpeg.exe";

function readWavMono(filePath: string) {
  const buf = fs.readFileSync(filePath);
  const sampleRate = buf.readUInt32LE(24);
  const dataOffset = 44;
  const sampleCount = Math.floor((buf.length - dataOffset) / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = buf.readInt16LE(dataOffset + i * 2) / 32768;
  }
  return { float32, sampleRate };
}

function paeth(a: number, b: number, c: number) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngToRgba(pngBuf: Buffer) {
  let pos = 8;
  let w = 0, h = 0, colorType = 2;
  const idatParts: Buffer[] = [];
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
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, j = 0; i < w * h; i++, j += bpp) {
    rgba[i * 4] = unfilt[j];
    rgba[i * 4 + 1] = unfilt[j + 1];
    rgba[i * 4 + 2] = unfilt[j + 2];
    rgba[i * 4 + 3] = bpp === 4 ? unfilt[j + 3] : 255;
  }
  return { width: w, height: h, rgba };
}

function extractFramesFromMp4(mp4Path: string) {
  const tmpDir = path.resolve(".tmp-test-frames");
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });
  const res = spawnSync(FFMPEG, [
    "-y",
    "-i",
    mp4Path,
    "-vf",
    "scale=320:240",
    path.join(tmpDir, "f_%03d.png"),
  ]);
  if (res.status !== 0) {
    throw new Error(`ffmpeg decode mp4 failed: ${res.stderr?.toString()}`);
  }
  const files = fs.readdirSync(tmpDir).filter((f) => f.endsWith(".png")).sort();
  const pick = Array.from({ length: 10 }, (_, k) =>
    Math.min(files.length - 1, Math.floor(((k + 0.5) / 10) * files.length))
  );
  const frames = pick.map((idx) => {
    const decoded = decodePngToRgba(fs.readFileSync(path.join(tmpDir, files[idx])));
    return {
      timestampSec: idx / 24,
      width: decoded.width,
      height: decoded.height,
      rgba: decoded.rgba,
      rawPreviewUrl: "data:image/jpeg;base64,test",
    };
  });
  fs.rmSync(tmpDir, { recursive: true, force: true });
  return frames;
}

console.log("=== HOOKSHIELD AI E2E SIGNAL VERIFICATION ===");
for (const sc of DEMO_SCENARIOS) {
  console.log(`\nScenario: ${sc.id} (Expected: ${sc.expectedVerdict})`);
  const hook = analyzeScamHookText(sc.transcriptOrMessage, sc.callerPhone);
  console.log(`  Hook Analyzer: ${hook.verdict} (${hook.riskScore}%) | Category=${hook.scamCategory} | Signals=${hook.signals.length}`);

  let audScore = null;
  if (sc.audioPath) {
    const wavPath = path.resolve("public", sc.audioPath.replace(/^\//, ""));
    const { float32, sampleRate } = readWavMono(wavPath);
    const aud = analyzeAudioSamples(float32, sampleRate);
    audScore = aud;
    console.log(
      `  Audio DSP:     ${aud.verdict} (${aud.overallRiskScore}%) | ` +
        aud.dimensions.map((d) => `${d.key}=${d.riskScore}%`).join(", ") +
        `\n    Telemetry: F0=${aud.telemetry.meanF0Hz}Hz std=${aud.telemetry.f0StdHz}Hz jitter=${aud.telemetry.jitterPct}% sil=${aud.telemetry.digitalSilenceRatio} hi=${aud.telemetry.highBandRatio} flux=${aud.telemetry.fluxTransitionScore}`
    );
  }

  let vidScore = null;
  if (sc.videoPath) {
    const mp4Path = path.resolve("public", sc.videoPath.replace(/^\//, ""));
    const frames = extractFramesFromMp4(mp4Path);
    const vid = analyzeVideoFramesWithCnn(frames, 4.0, (f) => f.rawPreviewUrl);
    vidScore = vid;
    console.log(
      `  Video CNN:     ${vid.verdict} (${vid.overallRiskScore}%) | meanCnnProb=${vid.telemetry.meanCnnProb} | peakCnn=${vid.telemetry.peakCnnProb} | halo=${vid.telemetry.meanBoundaryHalo}, flicker=${vid.telemetry.meanTemporalFlicker}, texture=${vid.telemetry.meanTextureMismatch}, sym=${vid.telemetry.meanSymmetryAnomaly} | faceBox=${JSON.stringify(vid.faceBoxNormalized)}\n    Per-frame CNN: [${vid.frames.map((f) => `${f.cnnFakeProb}(h=${f.boundaryHaloScore},fl=${f.temporalFlickerScore},tx=${f.textureMismatchScore})`).join(", ")}]`
    );
  }

  const pkg = buildComplaintPackage({
    scamCategory: hook.scamCategory,
    overallRiskScore: Math.max(hook.riskScore, audScore?.overallRiskScore ?? 0, vidScore?.overallRiskScore ?? 0),
    verdict: sc.expectedVerdict,
    callerPhone: sc.callerPhone,
    incidentDateTime: "5 Dec 2026, 12:30 PM",
    channel: sc.channel,
    suspiciousUrls: hook.extractedUrls,
    upiIds: hook.extractedUpiIds,
    transactionInfo: "",
    amountLostOrDemanded: sc.amountDemanded,
    moneyAlreadySent: false,
    elderThreatSummary: vidScore?.elderSummary || audScore?.elderSummary || hook.elderPlainWarning,
    forensicHighlights: hook.signals.map((s) => s.title),
    originalTextOrTranscript: sc.transcriptOrMessage,
  });
  console.log(`  Complaint Ref: ${pkg.caseReferenceId} | NarrativeLen=${pkg.complaintNarrative.length} chars`);
}

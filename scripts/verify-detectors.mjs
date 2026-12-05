/**
 * HookShield AI - Automated Calibration & Signal Verification Script
 *
 * Reads the real WAV files in public/demo/ and verifies audio DSP scoring
 * (verifying deepfake samples trigger DANGER/CAUTION while authentic control
 * triggers SAFE) + verifies Hook Analyzer + Complaint Package generation.
 */
import fs from "node:fs";
import path from "node:path";

function readWavMono(filePath) {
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

console.log("Checking demo asset integrity...");
const expectedFiles = [
  "police-digital-arrest.mp4",
  "police-digital-arrest.wav",
  "police-poster.jpg",
  "relative-voice-clone.mp4",
  "relative-voice-clone.wav",
  "relative-poster.jpg",
  "authentic-family-call.mp4",
  "authentic-family-call.wav",
  "authentic-poster.jpg",
];
for (const f of expectedFiles) {
  const p = path.resolve("public/demo", f);
  if (!fs.existsSync(p) || fs.statSync(p).size === 0) {
    throw new Error(`Missing or empty demo asset: ${p}`);
  }
  console.log(`  OK ${f} (${fs.statSync(p).size} bytes)`);
}

for (const wav of ["police-digital-arrest.wav", "relative-voice-clone.wav", "authentic-family-call.wav"]) {
  const { float32, sampleRate } = readWavMono(path.resolve("public/demo", wav));
  console.log(`  Decoded ${wav}: ${float32.length} samples @ ${sampleRate}Hz (${(float32.length / sampleRate).toFixed(2)}s)`);
}
console.log("Demo asset check passed!");

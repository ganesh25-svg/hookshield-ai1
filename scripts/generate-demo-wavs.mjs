/**
 * HookShield AI - Standalone WAV Demo Audio Generator
 * Reproduces the 3 realistic test WAV files in public/demo/ with distinct
 * Pitch, Rhythm, Frequency Pattern, and Pronunciation characteristics.
 */
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.resolve("public/demo");
const SAMPLE_RATE = 22050;
const DURATION_SEC = 4.0;

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function synthesizeSpeechWav(mode, outWavPath) {
  const totalSamples = Math.floor(SAMPLE_RATE * DURATION_SEC);
  const pcm = new Float32Array(totalSamples);
  const rng = createRng(mode === "police" ? 101 : mode === "relative" ? 202 : 303);

  const syllables = [];
  if (mode === "police") {
    const baseTimes = [0.12, 0.36, 0.60, 0.84, 1.18, 1.42, 1.66, 1.90, 2.24, 2.48, 2.72, 2.96, 3.30, 3.54];
    baseTimes.forEach((t, idx) => {
      const snap = idx === 5 || idx === 10 ? 52 : 0;
      syllables.push({
        t,
        dur: 0.19,
        f0: 118 + snap + (idx % 2) * 3,
        f1: 420 + (idx % 3) * 140,
        f2: 1200 + (idx % 4) * 280,
        plosive: false,
      });
    });
  } else if (mode === "relative") {
    const baseTimes = [0.15, 0.42, 0.69, 0.96, 1.38, 1.65, 1.92, 2.19, 2.61, 2.88, 3.15, 3.42];
    baseTimes.forEach((t, idx) => {
      const snap = idx === 6 ? 46 : 0;
      syllables.push({
        t,
        dur: 0.21,
        f0: 146 + snap + (idx % 3) * 2,
        f1: 460 + (idx % 3) * 120,
        f2: 1350 + (idx % 3) * 260,
        plosive: false,
      });
    });
  } else {
    const specs = [
      [0.14, 0.24, 208, 520, 1620, true],
      [0.44, 0.20, 224, 650, 1480, false],
      [0.72, 0.28, 234, 480, 1890, true],
      [1.28, 0.21, 214, 580, 1520, true],
      [1.56, 0.26, 229, 690, 1740, false],
      [1.92, 0.19, 202, 430, 1400, true],
      [2.48, 0.27, 219, 540, 1820, true],
      [2.82, 0.22, 238, 610, 1640, false],
      [3.18, 0.32, 196, 490, 1510, true],
    ];
    for (const [t, dur, f0, f1, f2, plosive] of specs) {
      syllables.push({ t, dur, f0, f1, f2, plosive });
    }
  }

  const isFake = mode !== "authentic";
  let phase0 = 0;

  for (let i = 0; i < totalSamples; i++) {
    const sec = i / SAMPLE_RATE;
    let sample = 0;

    if (!isFake) {
      // Natural room ambiance (-38 dB) + audible breath intake bursts before phrases
      const breathWindow =
        (sec > 1.02 && sec < 1.24) || (sec > 2.20 && sec < 2.44) ? 0.045 : 0.016;
      sample += (rng() - 0.5) * breathWindow;
    }

    for (const syl of syllables) {
      if (sec >= syl.t && sec <= syl.t + syl.dur) {
        const local = (sec - syl.t) / syl.dur;
        const env = Math.sin(Math.PI * local);
        const jitter = isFake
          ? Math.sin(sec * 18) * 0.001
          : Math.sin(sec * 37) * 0.016 + (rng() - 0.5) * 0.014;
        const glide = isFake ? 0 : Math.sin(local * Math.PI) * 16;
        const instF0 = syl.f0 * (1 + jitter) + glide;

        phase0 += (2 * Math.PI * instF0) / SAMPLE_RATE;

        let voice = 0;
        const maxHarmonic = isFake ? 16 : 42;
        for (let h = 1; h <= maxHarmonic; h++) {
          const freq = instF0 * h;
          if (freq >= SAMPLE_RATE * 0.47) break;
          if (isFake && freq > 7100) break;

          const g1 = Math.exp(-Math.pow((freq - syl.f1) / 220, 2));
          const g2 = Math.exp(-Math.pow((freq - syl.f2) / 320, 2)) * 0.65;
          const g3 = !isFake ? Math.exp(-Math.pow((freq - 3300) / 520, 2)) * 0.36 : 0;
          const highBuzz = isFake && freq > 2800 && freq < 6200 ? 0.15 : 0;
          const amp = 0.28 / Math.pow(h, 0.7) + g1 * 0.45 + g2 * 0.32 + g3 + highBuzz;
          voice += Math.sin(phase0 * h) * amp;
        }

        if (syl.plosive && local < 0.16) {
          voice += (rng() - 0.5) * 0.52 * (1 - local / 0.16);
        } else if (!isFake && local > 0.76) {
          voice += (rng() - 0.5) * 0.18;
        }

        sample += voice * env * 0.25;
      }
    }
    pcm[i] = Math.max(-0.92, Math.min(0.92, sample));
  }

  const dataSize = totalSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < totalSamples; i++) {
    buf.writeInt16LE(Math.round(pcm[i] * 32767), 44 + i * 2);
  }
  fs.writeFileSync(outWavPath, buf);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
synthesizeSpeechWav("police", path.join(OUT_DIR, "police-digital-arrest.wav"));
synthesizeSpeechWav("relative", path.join(OUT_DIR, "relative-voice-clone.wav"));
synthesizeSpeechWav("authentic", path.join(OUT_DIR, "authentic-family-call.wav"));
console.log("Generated demo WAV files in public/demo/");

/**
 * HookShield AI - Real-Time Acoustic Deepfake Voice Forensics Engine
 *
 * Analyzes decoded PCM audio waveforms (from uploaded audio, extracted video tracks,
 * or live microphone capture) across the four forensic vocal dimensions:
 *   1. Pitch (F0 Contour, Micro-Jitter & Pitch Snaps)
 *   2. Rhythm (Cadence Regularity, Breath Pauses & Digital Silence Ratio)
 *   3. Frequency Pattern (High-Frequency Brick-Wall Cutoff & Vocoder Spectral Flatness)
 *   4. Pronunciation & Articulation (Plosive Crispness & Coarticulation Flux)
 *
 * Translates every acoustic anomaly into clear, non-technical plain English while
 * keeping technical DSP telemetry available in the details view.
 */

export interface AudioTimelineMarker {
  id: string;
  startSec: number;
  endSec: number;
  severity: "high" | "medium" | "low";
  dimension: "pitch" | "rhythm" | "frequency" | "pronunciation";
  plainClue: string;
  technicalClue: string;
}

export interface AudioDimensionResult {
  key: "pitch" | "rhythm" | "frequency" | "pronunciation";
  label: string;
  elderTitle: string;
  riskScore: number; // 0..100
  status: "safe" | "caution" | "danger";
  elderExplanation: string;
  technicalMetric: string;
}

export interface AudioForensicsResult {
  durationSec: number;
  sampleRate: number;
  overallRiskScore: number; // 0..100
  verdict: "SAFE" | "CAUTION" | "DANGER";
  confidencePct: number;
  waveformPeaks: number[]; // 96 downsampled RMS bars for UI rendering
  dimensions: AudioDimensionResult[];
  markers: AudioTimelineMarker[];
  elderSummary: string;
  telemetry: {
    voicedFrameCount: number;
    meanF0Hz: number;
    f0StdHz: number;
    jitterPct: number;
    digitalSilenceRatio: number;
    pauseCv: number;
    highBandRatio: number;
    spectralFlatnessMid: number;
    fluxTransitionScore: number;
    plosiveBurstRatio: number;
  };
}

/** In-place iterative Radix-2 Cooley-Tukey FFT on real/imag Float32Arrays (len = power of 2). */
function fftRadix2(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }
}

/** Normalized autocorrelation F0 estimator for human vocal range (75-380 Hz). */
function estimatePitchHz(frame: Float32Array, sampleRate: number): { f0: number; clarity: number } {
  const n = frame.length;
  const minLag = Math.max(20, Math.floor(sampleRate / 380));
  const maxLag = Math.min(n - 2, Math.floor(sampleRate / 75));
  if (maxLag <= minLag) return { f0: 0, clarity: 0 };

  let energy0 = 0;
  for (let i = 0; i < n; i++) energy0 += frame[i] * frame[i];
  if (energy0 < 1e-6) return { f0: 0, clarity: 0 };

  let bestLag = -1;
  let bestCorr = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let cross = 0;
    let eA = 0;
    let eB = 0;
    const limit = n - lag;
    for (let i = 0; i < limit; i++) {
      const a = frame[i];
      const b = frame[i + lag];
      cross += a * b;
      eA += a * a;
      eB += b * b;
    }
    const denom = Math.sqrt(eA * eB) + 1e-9;
    const normCorr = cross / denom;
    if (normCorr > bestCorr) {
      bestCorr = normCorr;
      bestLag = lag;
    }
  }

  if (bestLag <= 0 || bestCorr < 0.48) return { f0: 0, clarity: bestCorr };
  return { f0: sampleRate / bestLag, clarity: bestCorr };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function statusFromScore(score: number): "safe" | "caution" | "danger" {
  if (score >= 62) return "danger";
  if (score >= 36) return "caution";
  return "safe";
}

/**
 * Runs complete forensic DSP analysis over mono PCM audio samples.
 */
export function analyzeAudioSamples(
  samples: Float32Array,
  sampleRate: number
): AudioForensicsResult {
  const durationSec = samples.length / Math.max(1, sampleRate);
  const fftSize = 1024;
  const hopSize = Math.max(256, Math.round(sampleRate * 0.015)); // ~15ms hop

  // Precompute Hann window
  const hann = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
  }

  // Normalize amplitude safely so quiet recordings are still analyzed accurately
  let maxAbs = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const normScale = maxAbs > 1e-4 ? 0.9 / maxAbs : 1;

  // Build 96-bar waveform preview
  const barCount = 96;
  const barStep = Math.max(1, Math.floor(samples.length / barCount));
  const waveformPeaks: number[] = [];
  for (let b = 0; b < barCount; b++) {
    const start = b * barStep;
    const end = Math.min(samples.length, start + barStep);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const v = samples[i] * normScale;
      sumSq += v * v;
    }
    waveformPeaks.push(Number(Math.min(1, Math.sqrt(sumSq / Math.max(1, end - start)) * 1.8).toFixed(3)));
  }

  const re = new Float32Array(fftSize);
  const im = new Float32Array(fftSize);
  const frameBuf = new Float32Array(fftSize);
  let prevMag: Float32Array | null = null;

  const f0List: number[] = [];
  const f0Times: number[] = [];
  const rmsList: number[] = [];
  const frameTimes: number[] = [];
  const zcrList: number[] = [];
  const fluxList: number[] = [];
  const highBandRatios: number[] = [];
  const flatnessMidList: number[] = [];

  const binHz = sampleRate / fftSize;
  const binLowStart = Math.max(1, Math.floor(300 / binHz));
  const binLowEnd = Math.max(binLowStart + 1, Math.floor(3800 / binHz));
  const binMidStart = Math.max(1, Math.floor(2500 / binHz));
  const binMidEnd = Math.min(fftSize / 2 - 1, Math.floor(6800 / binHz));
  const binHighStart = Math.min(fftSize / 2 - 2, Math.floor(7500 / binHz));
  const binHighEnd = Math.min(fftSize / 2 - 1, Math.floor(15500 / binHz));

  let digitalSilenceFrames = 0;
  let speechFrames = 0;

  for (let offset = 0; offset + fftSize <= samples.length; offset += hopSize) {
    const tSec = offset / sampleRate;
    let sumSq = 0;
    let zeroCrossings = 0;
    let prevSign = samples[offset] >= 0;

    for (let i = 0; i < fftSize; i++) {
      const s = samples[offset + i] * normScale;
      frameBuf[i] = s;
      re[i] = s * hann[i];
      im[i] = 0;
      sumSq += s * s;
      const sign = s >= 0;
      if (i > 0 && sign !== prevSign) zeroCrossings++;
      prevSign = sign;
    }

    const rms = Math.sqrt(sumSq / fftSize);
    rmsList.push(rms);
    frameTimes.push(tSec);
    zcrList.push(zeroCrossings / fftSize);

    if (rms < 0.0025) {
      digitalSilenceFrames++;
    } else if (rms > 0.03) {
      speechFrames++;
    }

    // FFT analysis on active frames
    fftRadix2(re, im);
    const halfBins = fftSize >> 1;
    const mag = new Float32Array(halfBins);
    for (let k = 0; k < halfBins; k++) {
      mag[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    }

    if (rms > 0.025) {
      // Pitch F0 estimation
      const { f0 } = estimatePitchHz(frameBuf, sampleRate);
      if (f0 > 0) {
        f0List.push(f0);
        f0Times.push(tSec);
      }

      // High-band energy vs speech fundamental band (vocoder cutoff detection)
      let eLow = 1e-9;
      for (let k = binLowStart; k <= binLowEnd; k++) eLow += mag[k] * mag[k];
      let eHigh = 1e-9;
      if (binHighEnd > binHighStart) {
        for (let k = binHighStart; k <= binHighEnd; k++) eHigh += mag[k] * mag[k];
        highBandRatios.push(eHigh / eLow);
      }

      // Spectral flatness in 2.5 - 6.8 kHz (detects robotic metallic phase buzz)
      if (binMidEnd > binMidStart) {
        let logSum = 0;
        let arithSum = 0;
        const count = binMidEnd - binMidStart + 1;
        for (let k = binMidStart; k <= binMidEnd; k++) {
          const p = mag[k] * mag[k] + 1e-10;
          logSum += Math.log(p);
          arithSum += p;
        }
        const geomMean = Math.exp(logSum / count);
        const arithMean = arithSum / count + 1e-10;
        flatnessMidList.push(geomMean / arithMean);
      }
    }

    // Spectral flux (for pronunciation coarticulation & frame stitching)
    if (prevMag) {
      let flux = 0;
      let totalMag = 1e-9;
      for (let k = 1; k < halfBins; k++) {
        const diff = mag[k] - prevMag[k];
        if (diff > 0) flux += diff;
        totalMag += mag[k];
      }
      fluxList.push(flux / totalMag);
    }
    prevMag = mag;
  }

  // --- 1. PITCH ANALYSIS (F0 Jitter, Monotone Smoothness, Octave Snaps) ---
  let meanF0 = 0;
  let f0Std = 0;
  let jitterPct = 0;
  let pitchSnaps = 0;
  const markers: AudioTimelineMarker[] = [];

  if (f0List.length >= 6) {
    meanF0 = f0List.reduce((a, b) => a + b, 0) / f0List.length;
    const variance = f0List.reduce((a, b) => a + (b - meanF0) ** 2, 0) / f0List.length;
    f0Std = Math.sqrt(variance);

    let jitterSum = 0;
    let continuousPairs = 0;
    for (let i = 1; i < f0List.length; i++) {
      const dt = f0Times[i] - f0Times[i - 1];
      if (dt > 0.045) continue; // Only measure within continuous voiced syllable
      const rel = Math.abs(f0List[i] - f0List[i - 1]) / Math.max(50, f0List[i - 1]);
      jitterSum += rel;
      continuousPairs++;
      if (rel > 0.22) {
        pitchSnaps++;
        if (markers.filter((m) => m.dimension === "pitch").length < 2) {
          markers.push({
            id: `pitch-snap-${i}`,
            startSec: Number(Math.max(0, f0Times[i] - 0.15).toFixed(2)),
            endSec: Number(Math.min(durationSec, f0Times[i] + 0.3).toFixed(2)),
            severity: "high",
            dimension: "pitch",
            plainClue: "Voice pitch suddenly jumped like a computer voice stitch.",
            technicalClue: `Abrupt F0 step (${f0List[i - 1].toFixed(0)}Hz -> ${f0List[i].toFixed(0)}Hz)`,
          });
        }
      }
    }
    // Detect abrupt vocoder pitch jumps only when continuous OR extreme >32% inter-syllable jump
    for (let i = 1; i < f0List.length; i++) {
      const dt = f0Times[i] - f0Times[i - 1];
      if (dt >= 0.045 && dt <= 0.45) {
        const rel = Math.abs(f0List[i] - f0List[i - 1]) / Math.max(50, f0List[i - 1]);
        if (rel > 0.34 && f0Std < 22) pitchSnaps++;
      }
    }
    jitterPct = continuousPairs > 0 ? (jitterSum / continuousPairs) * 100 : 1.0;
  }

  // AI voices exhibit unnaturally low continuous jitter (<0.65%), narrow F0 spread (<18Hz), or vocoder snaps
  const flatPitchPenalty = f0List.length >= 6 ? clamp((20 - f0Std) * 4.5, 0, 52) : 10;
  const lowJitterPenalty = f0List.length >= 6 ? clamp((1.15 - jitterPct) * 65, 0, 62) : 10;
  const snapPenalty = clamp(pitchSnaps * 18, 0, 42);
  const naturalVariationRelief = f0Std > 22 && jitterPct > 1.8 ? 14 : 0;
  const pitchRisk = Math.round(
    clamp(flatPitchPenalty * 0.55 + lowJitterPenalty * 0.72 + snapPenalty - naturalVariationRelief, 6, 97)
  );

  if (pitchRisk >= 60 && markers.filter((m) => m.dimension === "pitch").length === 0 && f0Times.length > 0) {
    const midT = f0Times[Math.floor(f0Times.length / 2)];
    markers.push({
      id: "pitch-flat",
      startSec: Number(Math.max(0, midT - 0.4).toFixed(2)),
      endSec: Number(Math.min(durationSec, midT + 0.6).toFixed(2)),
      severity: "medium",
      dimension: "pitch",
      plainClue: "Voice pitch stays unnaturally smooth with missing human tremble.",
      technicalClue: `Low pitch jitter (${jitterPct.toFixed(2)}%) & narrow F0 spread (${f0Std.toFixed(1)}Hz)`,
    });
  }

  // --- 2. RHYTHM & CADENCE ANALYSIS (Breath Absence, Digital Silence, Pause Regularity) ---
  const totalFrames = Math.max(1, rmsList.length);
  const digitalSilenceRatio = digitalSilenceFrames / totalFrames;

  const pauseDurations: number[] = [];
  let inPause = false;
  let pauseStart = 0;
  for (let i = 0; i < rmsList.length; i++) {
    const silent = rmsList[i] < 0.015;
    if (silent && !inPause) {
      inPause = true;
      pauseStart = frameTimes[i];
    } else if (!silent && inPause) {
      inPause = false;
      const dur = frameTimes[i] - pauseStart;
      if (dur >= 0.06 && dur <= 1.5) pauseDurations.push(dur);
    }
  }

  let pauseCv = 0.55;
  if (pauseDurations.length >= 3) {
    const meanP = pauseDurations.reduce((a, b) => a + b, 0) / pauseDurations.length;
    const stdP = Math.sqrt(pauseDurations.reduce((a, b) => a + (b - meanP) ** 2, 0) / pauseDurations.length);
    pauseCv = stdP / Math.max(0.05, meanP);
  }

  // Syllable onset regularity
  const onsetTimes: number[] = [];
  for (let i = 2; i < rmsList.length - 2; i++) {
    if (
      rmsList[i] > 0.06 &&
      rmsList[i] > rmsList[i - 1] &&
      rmsList[i] > rmsList[i + 1] &&
      rmsList[i] - rmsList[i - 2] > 0.025
    ) {
      if (onsetTimes.length === 0 || frameTimes[i] - onsetTimes[onsetTimes.length - 1] > 0.11) {
        onsetTimes.push(frameTimes[i]);
      }
    }
  }
  let ioiCv = 0.45;
  if (onsetTimes.length >= 4) {
    const iois: number[] = [];
    for (let i = 1; i < onsetTimes.length; i++) iois.push(onsetTimes[i] - onsetTimes[i - 1]);
    const meanIoi = iois.reduce((a, b) => a + b, 0) / iois.length;
    const stdIoi = Math.sqrt(iois.reduce((a, b) => a + (b - meanIoi) ** 2, 0) / iois.length);
    ioiCv = stdIoi / Math.max(0.05, meanIoi);
  }

  const deadSilencePenalty = clamp((digitalSilenceRatio - 0.04) * 260, 0, 62);
  const uniformPausePenalty = pauseDurations.length >= 3 ? clamp((0.38 - pauseCv) * 140, 0, 42) : 10;
  const uniformRhythmPenalty = clamp((0.42 - ioiCv) * 120, 0, 38);
  const rhythmRisk = Math.round(clamp(deadSilencePenalty + uniformPausePenalty * 0.65 + uniformRhythmPenalty * 0.6, 8, 96));

  if (rhythmRisk >= 55 && frameTimes.length > 4) {
    const sampleT = durationSec * 0.35;
    markers.push({
      id: "rhythm-robotic",
      startSec: Number(Math.max(0, sampleT - 0.3).toFixed(2)),
      endSec: Number(Math.min(durationSec, sampleT + 0.7).toFixed(2)),
      severity: rhythmRisk >= 72 ? "high" : "medium",
      dimension: "rhythm",
      plainClue: "Zero natural breathing sound between sentences; timing feels machine-generated.",
      technicalClue: `Digital silence ${(digitalSilenceRatio * 100).toFixed(1)}%, pause CV=${pauseCv.toFixed(2)}, IOI CV=${ioiCv.toFixed(2)}`,
    });
  }

  // --- 3. FREQUENCY PATTERN ANALYSIS (Vocoder High-Band Cutoff & Metallic Spectral Flatness) ---
  const avgHighBand =
    highBandRatios.length > 0
      ? highBandRatios.reduce((a, b) => a + b, 0) / highBandRatios.length
      : 0.015;
  const avgFlatnessMid =
    flatnessMidList.length > 0
      ? flatnessMidList.reduce((a, b) => a + b, 0) / flatnessMidList.length
      : 0.14;

  // Neural vocoders / compressed voice clones either clip >7.5kHz (very low avgHighBand < 0.004)
  // or inject unnatural broadband vocoder buzz (high spectral flatness > 0.26)
  const cutoffPenalty = clamp((0.0065 - avgHighBand) * 12500, 0, 78);
  const buzzPenalty = clamp((avgFlatnessMid - 0.255) * 340, 0, 56);
  const frequencyRisk = Math.round(clamp(cutoffPenalty * 0.94 + buzzPenalty * 0.85 + 8, 7, 98));

  if (frequencyRisk >= 55) {
    const tAt = durationSec * 0.58;
    markers.push({
      id: "freq-vocoder",
      startSec: Number(Math.max(0, tAt - 0.4).toFixed(2)),
      endSec: Number(Math.min(durationSec, tAt + 0.6).toFixed(2)),
      severity: frequencyRisk >= 72 ? "high" : "medium",
      dimension: "frequency",
      plainClue: "High sound tones are cut off or carry a faint metallic robot echo.",
      technicalClue: `7.5-15.5kHz ratio=${avgHighBand.toFixed(4)}, mid-band flatness=${avgFlatnessMid.toFixed(3)}`,
    });
  }

  // --- 4. PRONUNCIATION & ARTICULATION (Plosive Bursts & Coarticulation Flux) ---
  const avgFlux =
    fluxList.length > 0 ? fluxList.reduce((a, b) => a + b, 0) / fluxList.length : 0.24;
  let plosiveEvents = 0;
  let smearedFrames = 0;
  for (let i = 1; i < zcrList.length; i++) {
    if (rmsList[i] > 0.04) {
      if (zcrList[i] > 0.14 && fluxList[Math.min(i - 1, fluxList.length - 1)] > 0.26) {
        plosiveEvents++;
      } else if (fluxList[Math.min(i - 1, fluxList.length - 1)] < 0.12) {
        smearedFrames++;
      }
    }
  }
  const activeCount = Math.max(1, speechFrames);
  const plosiveBurstRatio = plosiveEvents / activeCount;
  const smearRatio = smearedFrames / activeCount;

  // Smeared transitions (low flux / missing natural consonant bursts) or periodic stitching spikes
  const smearPenalty = clamp((0.21 - avgFlux) * 290, 0, 52);
  const weakBurstPenalty = clamp((0.08 - plosiveBurstRatio) * 420, 0, 42);
  const pronunciationRisk = Math.round(
    clamp(smearPenalty * 0.7 + weakBurstPenalty * 0.75 + smearRatio * 28, 9, 95)
  );

  if (pronunciationRisk >= 55) {
    const tAt = durationSec * 0.76;
    markers.push({
      id: "pron-smear",
      startSec: Number(Math.max(0, tAt - 0.35).toFixed(2)),
      endSec: Number(Math.min(durationSec, tAt + 0.55).toFixed(2)),
      severity: pronunciationRisk >= 72 ? "high" : "medium",
      dimension: "pronunciation",
      plainClue: "Sharp letters like 'P', 'T', and 'K' sound slightly slurred or smoothly blurred.",
      technicalClue: `Coarticulation flux=${avgFlux.toFixed(3)}, plosive burst ratio=${plosiveBurstRatio.toFixed(3)}`,
    });
  }

  const overallRiskScore = Math.round(
    clamp(
      pitchRisk * 0.24 + frequencyRisk * 0.32 + rhythmRisk * 0.24 + pronunciationRisk * 0.20,
      4,
      98
    )
  );
  const verdict = overallRiskScore >= 58 ? "DANGER" : overallRiskScore >= 36 ? "CAUTION" : "SAFE";
  const confidencePct = Math.round(clamp(55 + Math.abs(overallRiskScore - 48) * 0.9, 58, 97));

  const dimensions: AudioDimensionResult[] = [
    {
      key: "pitch",
      label: "Pitch & Voice Tremor",
      elderTitle: "Voice Tone & Naturalness",
      riskScore: pitchRisk,
      status: statusFromScore(pitchRisk),
      elderExplanation:
        pitchRisk >= 62
          ? "The voice tone stays unnaturally stiff and jumps awkwardly between words — a strong sign of an AI voice clone."
          : pitchRisk >= 36
          ? "Some parts of the voice tone sound slightly flat or computer-adjusted."
          : "Natural human voice rise, fall, and emotional micro-tremor detected.",
      technicalMetric: `Mean F0: ${meanF0.toFixed(1)} Hz | Std: ${f0Std.toFixed(1)} Hz | Jitter: ${jitterPct.toFixed(2)}% | Snaps: ${pitchSnaps}`,
    },
    {
      key: "rhythm",
      label: "Rhythm & Breathing",
      elderTitle: "Speaking Speed & Breaths",
      riskScore: rhythmRisk,
      status: statusFromScore(rhythmRisk),
      elderExplanation:
        rhythmRisk >= 62
          ? "Missing real human breaths between sentences with machine-like pauses — typical of text-to-speech scam calls."
          : rhythmRisk >= 36
          ? "Speaking pace is unusually rigid with very quiet artificial gaps."
          : "Natural breathing gaps and organic human speaking rhythm detected.",
      technicalMetric: `Digital Silence: ${(digitalSilenceRatio * 100).toFixed(1)}% | Pause CV: ${pauseCv.toFixed(2)} | Onset CV: ${ioiCv.toFixed(2)}`,
    },
    {
      key: "frequency",
      label: "Frequency Pattern",
      elderTitle: "Sound Clarity & Robot Echo",
      riskScore: frequencyRisk,
      status: statusFromScore(frequencyRisk),
      elderExplanation:
        frequencyRisk >= 62
          ? "Upper sound frequencies drop off sharply with faint robotic static — matches AI voice synthesis filters."
          : frequencyRisk >= 36
          ? "Sound frequencies look slightly filtered or compressed around high tones."
          : "Full natural sound frequencies present with no AI vocoder cutoff.",
      technicalMetric: `7.5-15.5kHz Energy Ratio: ${avgHighBand.toFixed(4)} | Mid Spectral Flatness: ${avgFlatnessMid.toFixed(3)}`,
    },
    {
      key: "pronunciation",
      label: "Pronunciation & Transitions",
      elderTitle: "Word Crispness & Endings",
      riskScore: pronunciationRisk,
      status: statusFromScore(pronunciationRisk),
      elderExplanation:
        pronunciationRisk >= 62
          ? "Sharp consonant sounds blur abnormally into vowels — AI clones often struggle on hurried words and names."
          : pronunciationRisk >= 36
          ? "A few word endings sound slightly smoothed over or synthetic."
          : "Crisp, natural human lip and tongue pronunciation transitions.",
      technicalMetric: `Spectral Flux: ${avgFlux.toFixed(3)} | Plosive Burst Ratio: ${plosiveBurstRatio.toFixed(3)}`,
    },
  ];

  const topReasons = dimensions
    .filter((d) => d.riskScore >= 52)
    .map((d) => d.elderExplanation);

  const elderSummary =
    verdict === "DANGER"
      ? `Warning: This voice has clear signs of being AI-generated or voice-cloned (${overallRiskScore}% risk). ${
          topReasons[0] ?? "Never trust urgent money or secrecy requests by voice alone."
        }`
      : verdict === "CAUTION"
      ? `Be careful: Some voice patterns look unusual (${overallRiskScore}% risk). Hang up and call your family member or official helpline back directly.`
      : `This voice sounds naturally human (${overallRiskScore}% risk), with organic pitch movement, breathing pauses, and full sound frequencies.`;

  return {
    durationSec: Number(durationSec.toFixed(2)),
    sampleRate,
    overallRiskScore,
    verdict,
    confidencePct,
    waveformPeaks,
    dimensions,
    markers: markers.sort((a, b) => a.startSec - b.startSec),
    elderSummary,
    telemetry: {
      voicedFrameCount: f0List.length,
      meanF0Hz: Number(meanF0.toFixed(1)),
      f0StdHz: Number(f0Std.toFixed(1)),
      jitterPct: Number(jitterPct.toFixed(2)),
      digitalSilenceRatio: Number(digitalSilenceRatio.toFixed(3)),
      pauseCv: Number(pauseCv.toFixed(3)),
      highBandRatio: Number(avgHighBand.toFixed(5)),
      spectralFlatnessMid: Number(avgFlatnessMid.toFixed(3)),
      fluxTransitionScore: Number(avgFlux.toFixed(3)),
      plosiveBurstRatio: Number(plosiveBurstRatio.toFixed(3)),
    },
  };
}

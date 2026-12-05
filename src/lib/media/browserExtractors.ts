/**
 * HookShield AI - Client-Side Browser Media & Frame Extraction Utilities
 *
 * Extracts evenly spaced video frames onto an offscreen HTML5 Canvas, renders
 * annotated Trace-Mark Clue overlays onto suspicious frames, and decodes audio
 * from standalone audio files OR video audio tracks via Web Audio API.
 */

import type { ExtractedFrameInput, TraceClueZone } from "../ml/videoCnn";
import { analyzeAudioSamples, type AudioForensicsResult } from "../ml/audioForensics";

export async function extractFramesFromVideoUrl(
  videoUrl: string,
  targetFrames = 10,
  onProgress?: (pct: number) => void
): Promise<{ frames: ExtractedFrameInput[]; durationSec: number }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = videoUrl;

    const cleanup = () => {
      video.removeAttribute("src");
      video.load();
    };

    video.onerror = () => {
      cleanup();
      reject(new Error("Could not decode video format in this browser. Try MP4 or WebM."));
    };

    video.onloadedmetadata = async () => {
      try {
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 4.0;
        const w = Math.min(360, video.videoWidth || 320);
        const h = Math.max(180, Math.round(((video.videoHeight || 240) / Math.max(1, video.videoWidth || 320)) * w));

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("Canvas 2D unavailable.");

        const frames: ExtractedFrameInput[] = [];
        const count = Math.max(4, Math.min(14, targetFrames));

        for (let i = 0; i < count; i++) {
          const ts = Math.min(duration - 0.04, (i / Math.max(1, count - 1)) * (duration - 0.08) + 0.04);
          await seekVideo(video, ts);
          ctx.drawImage(video, 0, 0, w, h);
          const imageData = ctx.getImageData(0, 0, w, h);
          const rawPreviewUrl = canvas.toDataURL("image/jpeg", 0.86);
          frames.push({
            timestampSec: ts,
            width: w,
            height: h,
            rgba: imageData.data,
            rawPreviewUrl,
          });
          onProgress?.(Math.round(((i + 1) / count) * 100));
        }

        cleanup();
        resolve({ frames, durationSec: duration });
      } catch (err) {
        cleanup();
        reject(err);
      }
    };
  });
}

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener("seeked", done);
      resolve();
    };
    video.addEventListener("seeked", done, { once: true });
    video.currentTime = Math.max(0, timeSec);
    setTimeout(done, 450); // safety timeout for edge codecs
  });
}

export async function extractFramesFromImageUrl(imageUrl: string): Promise<{
  frames: ExtractedFrameInput[];
  durationSec: number;
}> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const w = Math.min(360, img.naturalWidth || 320);
      const h = Math.max(180, Math.round(((img.naturalHeight || 240) / Math.max(1, img.naturalWidth || 320)) * w));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return reject(new Error("Canvas unavailable"));
      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const rawPreviewUrl = canvas.toDataURL("image/jpeg", 0.88);
      resolve({
        frames: [{ timestampSec: 0, width: w, height: h, rgba: imageData.data, rawPreviewUrl }],
        durationSec: 0,
      });
    };
    img.onerror = () => reject(new Error("Could not load image file."));
    img.src = imageUrl;
  });
}

/**
 * Draws a clear, elder-friendly trace-mark clue box and badge onto a video frame.
 */
export function renderAnnotatedTraceFrame(
  frame: ExtractedFrameInput,
  clue: TraceClueZone,
  faceBox: { x: number; y: number; w: number; h: number },
  frameIndex: number,
  riskScore: number
): string {
  const canvas = document.createElement("canvas");
  canvas.width = frame.width;
  canvas.height = frame.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return frame.rawPreviewUrl;

  const imgData = new ImageData(new Uint8ClampedArray(frame.rgba), frame.width, frame.height);
  ctx.putImageData(imgData, 0, 0);

  const isDanger = riskScore >= 60;
  const isCaution = riskScore >= 38 && riskScore < 60;
  const accent = isDanger ? "#ef4444" : isCaution ? "#f59e0b" : "#10b981";
  const fillGlow = isDanger
    ? "rgba(239, 68, 68, 0.20)"
    : isCaution
    ? "rgba(245, 158, 11, 0.18)"
    : "rgba(16, 185, 129, 0.14)";

  // Subtle face ROI outline
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(
    faceBox.x * frame.width,
    faceBox.y * frame.height,
    faceBox.w * frame.width,
    faceBox.h * frame.height
  );
  ctx.setLineDash([]);

  // Primary trace-mark clue zone highlight
  const bx = clue.box.x * frame.width;
  const by = clue.box.y * frame.height;
  const bw = clue.box.w * frame.width;
  const bh = clue.box.h * frame.height;

  ctx.fillStyle = fillGlow;
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(bx, by, bw, bh);

  // Top forensic label pill
  const labelText = isDanger
    ? `F${frameIndex + 1}: ${clue.label} (${riskScore}%)`
    : isCaution
    ? `F${frameIndex + 1}: Check ${clue.label} (${riskScore}%)`
    : `F${frameIndex + 1}: Natural Frame (${riskScore}% risk)`;

  ctx.font = "bold 11px system-ui, sans-serif";
  const textW = ctx.measureText(labelText).width;
  ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
  ctx.fillRect(8, 8, Math.min(frame.width - 16, textW + 16), 22);
  ctx.fillStyle = accent;
  ctx.fillRect(8, 8, 4, 22);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(labelText, 16, 23);

  return canvas.toDataURL("image/jpeg", 0.9);
}

/**
 * Decodes audio from any File/URL (WAV, MP3, WebM, MP4 video audio track) via Web Audio API
 * and runs the complete Pitch/Rhythm/Frequency/Pronunciation DSP engine.
 */
export async function analyzeAudioFromUrl(audioUrl: string): Promise<AudioForensicsResult> {
  const res = await fetch(audioUrl);
  if (!res.ok) throw new Error(`Failed to load audio (${res.status})`);
  const arrayBuffer = await res.arrayBuffer();

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    // Mix down to mono
    const len = decoded.length;
    const mono = new Float32Array(len);
    const channels = decoded.numberOfChannels;
    for (let c = 0; c < channels; c++) {
      const ch = decoded.getChannelData(c);
      for (let i = 0; i < len; i++) {
        mono[i] += ch[i] / channels;
      }
    }
    return analyzeAudioSamples(mono, decoded.sampleRate);
  } finally {
    await ctx.close().catch(() => {});
  }
}

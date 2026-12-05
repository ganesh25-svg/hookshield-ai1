"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Cpu, Eye, ScanFace } from "lucide-react";
import type { VideoCnnResult } from "@/lib/ml/videoCnn";

interface VideoFrameInspectorProps {
  result: VideoCnnResult;
}

export function VideoFrameInspector({ result }: VideoFrameInspectorProps) {
  const [selectedIdx, setSelectedIdx] = useState<number>(result.peakSuspiciousFrameIndex);
  const [showAnnotated, setShowAnnotated] = useState<boolean>(true);
  const [showTechDetails, setShowTechDetails] = useState<boolean>(false);

  const selectedFrame = result.frames[selectedIdx] ?? result.frames[0];
  const isDanger = result.verdict === "DANGER";
  const isCaution = result.verdict === "CAUTION";

  return (
    <section className="rounded-2xl border-2 border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
              isDanger
                ? "bg-red-100 text-red-700"
                : isCaution
                ? "bg-amber-100 text-amber-700"
                : "bg-emerald-100 text-emerald-700"
            }`}
          >
            <ScanFace className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Video Face Check (Frame-by-Frame Trace Clues)
            </h3>
            <p className="text-sm text-slate-600">{result.elderSummary}</p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-sm font-bold ${
            isDanger
              ? "bg-red-100 text-red-800 border border-red-300"
              : isCaution
              ? "bg-amber-100 text-amber-800 border border-amber-300"
              : "bg-emerald-100 text-emerald-800 border border-emerald-300"
          }`}
        >
          {isDanger || isCaution ? (
            <AlertTriangle className="h-4 w-4" />
          ) : (
            <CheckCircle2 className="h-4 w-4" />
          )}
          {result.verdict} • {result.overallRiskScore}% Video Risk
        </span>
      </div>

      {/* Main Inspector: Highlighted Frame + Plain English Clues */}
      <div className="mt-4 grid gap-5 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-6">
          <div className="overflow-hidden rounded-xl border border-slate-300 bg-slate-950">
            <img
              src={showAnnotated ? selectedFrame.annotatedPreviewUrl : selectedFrame.rawPreviewUrl}
              alt={`Video frame ${selectedFrame.frameIndex} trace-mark analysis`}
              className="mx-auto max-h-72 w-full object-contain"
            />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700">
              Showing Frame #{selectedFrame.frameIndex} of {result.frameCount} (at{" "}
              {selectedFrame.timestampSec}s)
            </span>
            <button
              type="button"
              onClick={() => setShowAnnotated((s) => !s)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold text-slate-800 hover:bg-slate-100"
            >
              <Eye className="h-3.5 w-3.5" />
              {showAnnotated ? "Hide Clue Box" : "Show Clue Box"}
            </button>
          </div>
        </div>

        <div className="min-w-0 flex flex-col justify-between gap-4 lg:col-span-6">
          <div className="space-y-3">
            <div
              className={`rounded-xl border p-3.5 ${
                !isDanger && !isCaution && selectedFrame.frameRiskScore < 72
                  ? "border-emerald-200 bg-emerald-50"
                  : selectedFrame.frameRiskScore >= 60
                  ? "border-red-200 bg-red-50"
                  : selectedFrame.frameRiskScore >= 38
                  ? "border-amber-200 bg-amber-50"
                  : "border-emerald-200 bg-emerald-50"
              }`}
            >
              <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                {!isDanger && !isCaution && selectedFrame.frameRiskScore < 72
                  ? `Frame #${selectedFrame.frameIndex} Natural Face Check`
                  : `Clue Found in Frame #${selectedFrame.frameIndex}`}
              </div>
              <div className="mt-1 text-base font-bold text-slate-900">
                {!isDanger && !isCaution && selectedFrame.frameRiskScore < 72
                  ? selectedFrame.frameRiskScore < 45
                    ? `Looks Genuine (${selectedFrame.frameRiskScore}% variation)`
                    : `Minor Compression / Lighting Shift (${selectedFrame.frameRiskScore}%) — Overall Safe`
                  : `${selectedFrame.primaryClue.label} (${selectedFrame.frameRiskScore}% risk)`}
              </div>
              <p className="mt-1 text-sm text-slate-800">
                {!isDanger && !isCaution && selectedFrame.frameRiskScore < 72
                  ? "Natural camera framing and normal facial proportions match a real human call."
                  : selectedFrame.primaryClue.elderDescription}
              </p>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                What Our AI Checked Across All {result.frameCount} Frames
              </div>
              <ul className="space-y-1.5 text-sm text-slate-700">
                {result.elderClueBullets.map((b, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-600" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Four Human-Friendly Trace Indicators for Selected Frame */}
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <TraceMeter label="Face Border Halo" score={selectedFrame.boundaryHaloScore} />
            <TraceMeter label="Mouth Frame Flicker" score={selectedFrame.temporalFlickerScore} />
            <TraceMeter label="AI Skin Smoothing" score={selectedFrame.textureMismatchScore} />
            <TraceMeter label="Eye Light Mismatch" score={selectedFrame.symmetryAnomalyScore} />
          </div>
        </div>
      </div>

      {/* Clickable Frame-by-Frame Filmstrip */}
      <div className="mt-5">
        <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
          Frame-by-Frame Comparison Strip (Tap any frame to inspect trace marks)
        </div>
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
          {result.frames.map((frame, idx) => {
            const active = idx === selectedIdx;
            const high = frame.frameRiskScore >= 60;
            const med = frame.frameRiskScore >= 38 && frame.frameRiskScore < 60;
            return (
              <button
                key={frame.frameIndex}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`group overflow-hidden rounded-lg border-2 text-left transition ${
                  active
                    ? "border-blue-600 ring-2 ring-blue-300"
                    : high
                    ? "border-red-300 hover:border-red-500"
                    : med
                    ? "border-amber-300 hover:border-amber-500"
                    : "border-emerald-300 hover:border-emerald-500"
                }`}
              >
                <img
                  src={frame.annotatedPreviewUrl}
                  alt={`Frame ${frame.frameIndex}`}
                  className="h-12 w-full object-cover"
                />
                <div
                  className={`px-1 py-0.5 text-center text-[11px] font-bold ${
                    high
                      ? "bg-red-600 text-white"
                      : med
                      ? "bg-amber-500 text-slate-950"
                      : "bg-emerald-600 text-white"
                  }`}
                >
                  F{frame.frameIndex} • {frame.frameRiskScore}%
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Expandable Technical Model Details */}
      <div className="mt-4 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => setShowTechDetails((s) => !s)}
          className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 hover:text-slate-900"
        >
          <Cpu className="h-4 w-4 text-blue-700" />
          Technical CNN &amp; Frame Details
          {showTechDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showTechDetails && (
          <div className="mt-3 rounded-xl bg-slate-900 p-4 text-xs text-slate-200 space-y-2">
            <div className="font-mono text-amber-300">Model: {result.modelArchitecture}</div>
            <div className="grid gap-2 sm:grid-cols-3 font-mono">
              <div>Mean CNN Logit Prob: {(result.telemetry.meanCnnProb * 100).toFixed(1)}%</div>
              <div>Peak CNN Frame Prob: {(result.telemetry.peakCnnProb * 100).toFixed(1)}%</div>
              <div>
                Trained Val Acc: {(result.trainingMetrics.valAccuracy * 100).toFixed(1)}% (F1:{" "}
                {result.trainingMetrics.valF1.toFixed(2)})
              </div>
              <div>Mean Boundary Halo: {result.telemetry.meanBoundaryHalo}/100</div>
              <div>Mean Temporal Flicker: {result.telemetry.meanTemporalFlicker}/100</div>
              <div>Mean SRM/Texture Mismatch: {result.telemetry.meanTextureMismatch}/100</div>
            </div>
            <p className="text-slate-400">
              Pipeline extracts 24x24x5 face-ROI tensors [R, G, B, 3x3 SRM High-Pass Residual,
              Temporal Frame Diff |F_t - F_(t-1)|] and evaluates Conv2D (5→8→12) + Global Avg/Max
              Pooling alongside high-resolution 48x48 spatial-temporal boundary and mouth-jitter maps.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

function TraceMeter({ label, score }: { label: string; score: number }) {
  const barColor =
    score >= 60 ? "bg-red-600" : score >= 38 ? "bg-amber-500" : "bg-emerald-600";
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
      <div className="flex items-center justify-between font-semibold text-slate-700">
        <span>{label}</span>
        <span>{score}%</span>
      </div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${score}%` }} />
      </div>
    </div>
  );
}

"use client";

import React, { useState } from "react";
import { AudioWaveform, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Sliders } from "lucide-react";
import type { AudioForensicsResult } from "@/lib/ml/audioForensics";

interface AudioForensicsPanelProps {
  result: AudioForensicsResult;
}

export function AudioForensicsPanel({ result }: AudioForensicsPanelProps) {
  const [showTechDetails, setShowTechDetails] = useState(false);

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
            <AudioWaveform className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Voice Check (Pitch, Rhythm, Frequency &amp; Pronunciation)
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
          {result.verdict} • {result.overallRiskScore}% Voice Risk
        </span>
      </div>

      {/* Waveform Strip with Suspicious Marker Highlights */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-950 p-3.5">
        <div className="mb-2 flex items-center justify-between text-xs text-slate-300">
          <span className="font-semibold">
            Voice Sound Pattern ({result.durationSec.toFixed(1)}s • {result.sampleRate} Hz)
          </span>
          <span>
            {result.markers.length > 0
              ? `${result.markers.length} unusual sound clue(s) highlighted in red`
              : "Smooth natural voice curve"}
          </span>
        </div>

        <div className="relative flex h-16 items-center gap-[2px]">
          {result.waveformPeaks.map((amp, idx) => {
            const tPos = (idx / result.waveformPeaks.length) * result.durationSec;
            const hit = result.markers.find(
              (m) => tPos >= m.startSec && tPos <= m.endSec
            );
            const barClass = hit
              ? hit.severity === "high"
                ? "bg-red-500"
                : "bg-amber-400"
              : isDanger
              ? "bg-slate-400"
              : "bg-emerald-400";
            return (
              <div
                key={idx}
                className={`flex-1 rounded-full ${barClass}`}
                style={{ height: `${Math.max(8, Math.round(amp * 100))}%` }}
                title={`${tPos.toFixed(1)}s`}
              />
            );
          })}
        </div>

        {result.markers.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {result.markers.map((m) => (
              <div
                key={m.id}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                  m.severity === "high"
                    ? "bg-red-950/90 text-red-200 border border-red-700"
                    : "bg-amber-950/80 text-amber-200 border border-amber-700"
                }`}
              >
                <span className="font-bold">
                  {m.startSec}s–{m.endSec}s:
                </span>{" "}
                {m.plainClue}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4 Required Voice Dimensions in Plain English */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {result.dimensions.map((dim) => {
          const cardColors =
            dim.status === "danger"
              ? "border-red-200 bg-red-50/70"
              : dim.status === "caution"
              ? "border-amber-200 bg-amber-50/70"
              : "border-emerald-200 bg-emerald-50/60";
          const pillColors =
            dim.status === "danger"
              ? "bg-red-600 text-white"
              : dim.status === "caution"
              ? "bg-amber-500 text-slate-950"
              : "bg-emerald-600 text-white";
          return (
            <div key={dim.key} className={`rounded-xl border p-3.5 ${cardColors}`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {dim.label}
                  </div>
                  <div className="text-base font-bold text-slate-900">{dim.elderTitle}</div>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${pillColors}`}>
                  {dim.riskScore}% Risk
                </span>
              </div>
              <p className="mt-1.5 text-sm text-slate-800">{dim.elderExplanation}</p>
            </div>
          );
        })}
      </div>

      {/* Expandable DSP Telemetry */}
      <div className="mt-4 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => setShowTechDetails((s) => !s)}
          className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 hover:text-slate-900"
        >
          <Sliders className="h-4 w-4 text-blue-700" />
          Technical DSP Telemetry (F0 Pitch, Rhythm CV, FFT Frequency &amp; Flux)
          {showTechDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showTechDetails && (
          <div className="mt-3 rounded-xl bg-slate-900 p-4 text-xs text-slate-200 space-y-2">
            <div className="grid gap-2 sm:grid-cols-2 font-mono">
              {result.dimensions.map((d) => (
                <div key={d.key} className="rounded bg-slate-800/80 p-2">
                  <div className="font-bold text-amber-300">{d.label}</div>
                  <div>{d.technicalMetric}</div>
                </div>
              ))}
            </div>
            <div className="font-mono text-slate-400">
              Voiced frames analyzed: {result.telemetry.voicedFrameCount} | High-band energy ratio:{" "}
              {result.telemetry.highBandRatio} | Spectral flux: {result.telemetry.fluxTransitionScore}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

"use client";

import React from "react";
import { PhoneCall, ShieldAlert, Users, Volume2, VolumeX, Type } from "lucide-react";

interface ElderSafetyBannerProps {
  largeText: boolean;
  onToggleLargeText: () => void;
  isSpeaking: boolean;
  onStopSpeaking: () => void;
  onSpeakEmergencyGuide: () => void;
  hasDanger: boolean;
}

export function ElderSafetyBanner({
  largeText,
  onToggleLargeText,
  isSpeaking,
  onStopSpeaking,
  onSpeakEmergencyGuide,
  hasDanger,
}: ElderSafetyBannerProps) {
  const familySmsHref =
    "https://wa.me/?text=" +
    encodeURIComponent(
      "Hi, I just received a scary call or video call asking for money/verification. HookShield AI flagged it as a likely deepfake scam. Please call me back right now to check I am safe."
    );

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      {/* Top Panic-Breaker Strip */}
      <div
        className={`px-4 py-2.5 text-sm font-medium transition-colors ${
          hasDanger
            ? "bg-red-700 text-white"
            : "bg-slate-900 text-slate-100"
        }`}
      >
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 shrink-0 text-amber-300" />
            <span>
              {hasDanger
                ? "STAY CALM: Hang up the call now. Real Police, CBI, and Banks NEVER arrest people on video calls or ask for money."
                : "Golden Rule: Never pay, share OTPs, or stay on a secret call under panic. Check it here first."}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="tel:1930"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950 shadow-sm hover:bg-amber-300"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              Helpline 1930
            </a>
            <a
              href={familySmsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1 text-xs font-semibold text-white hover:bg-white/25"
            >
              <Users className="h-3.5 w-3.5" />
              Alert Family
            </a>
          </div>
        </div>
      </div>

      {/* Main Navigation & Accessibility Controls */}
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-700 text-white shadow-sm">
            <span className="text-xl font-black tracking-tight">HS</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-extrabold tracking-tight text-slate-900">
                HookShield AI
              </span>
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-800 border border-blue-200">
                Free Safety Tool
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Deepfake Video, Voice &amp; Scam Protection — Works on Any Phone or Computer
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={isSpeaking ? onStopSpeaking : onSpeakEmergencyGuide}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${
              isSpeaking
                ? "border-red-300 bg-red-50 text-red-800 hover:bg-red-100"
                : "border-blue-200 bg-blue-50 text-blue-900 hover:bg-blue-100"
            }`}
          >
            {isSpeaking ? (
              <>
                <VolumeX className="h-4 w-4" />
                Stop Voice
              </>
            ) : (
              <>
                <Volume2 className="h-4 w-4" />
                Read Help Aloud
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleLargeText}
            aria-pressed={largeText}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${
              largeText
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
            }`}
          >
            <Type className="h-4 w-4" />
            {largeText ? "Extra Large Text: ON" : "Make Text Bigger"}
          </button>
        </div>
      </div>
    </header>
  );
}

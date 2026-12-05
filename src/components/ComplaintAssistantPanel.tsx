"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  ClipboardCopy,
  Download,
  ExternalLink,
  FileText,
  PhoneCall,
  ShieldCheck,
  Sparkles,
  Volume2,
} from "lucide-react";
import {
  buildComplaintPackage,
  type EvidencePacketInput,
} from "@/lib/complaint/complaintAssistant";
import type { ScamCategory } from "@/lib/ml/hookAnalyzer";

interface ComplaintAssistantPanelProps {
  scamCategory: ScamCategory;
  overallRiskScore: number;
  verdict: "SAFE" | "CAUTION" | "DANGER";
  initialPhone: string;
  initialChannel: EvidencePacketInput["channel"];
  initialUrls: string[];
  initialUpiIds: string[];
  initialAmount: string;
  elderThreatSummary: string;
  forensicHighlights: string[];
  originalTextOrTranscript: string;
  capturedScreenshotDataUrl?: string;
  onSpeakText: (text: string) => void;
}

export function ComplaintAssistantPanel(props: ComplaintAssistantPanelProps) {
  const nowStr = useMemo(() => {
    const d = new Date();
    return d.toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  }, []);

  const [callerPhone, setCallerPhone] = useState(props.initialPhone);
  const [incidentDateTime, setIncidentDateTime] = useState(nowStr);
  const [channel, setChannel] = useState<EvidencePacketInput["channel"]>(props.initialChannel);
  const [moneyAlreadySent, setMoneyAlreadySent] = useState(false);
  const [amountLostOrDemanded, setAmountLostOrDemanded] = useState(props.initialAmount);
  const [transactionInfo, setTransactionInfo] = useState("");
  const [customUrls, setCustomUrls] = useState(props.initialUrls.join(", "));
  const [activeLevel, setActiveLevel] = useState<"level1" | "level2">("level1");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [completedSteps, setCompletedSteps] = useState<Record<number, boolean>>({});
  const [draftOverride, setDraftOverride] = useState<string | null>(null);

  // Sync defaults when user switches demo scenario
  React.useEffect(() => {
    setCallerPhone(props.initialPhone);
    setChannel(props.initialChannel);
    setAmountLostOrDemanded(props.initialAmount);
    setCustomUrls(props.initialUrls.join(", "));
    setDraftOverride(null);
    setCompletedSteps({});
  }, [props.initialPhone, props.initialChannel, props.initialAmount, props.initialUrls]);

  const complaintPkg = useMemo(() => {
    const urls = customUrls
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return buildComplaintPackage({
      scamCategory: props.scamCategory,
      overallRiskScore: props.overallRiskScore,
      verdict: props.verdict,
      callerPhone,
      incidentDateTime,
      channel,
      suspiciousUrls: urls,
      upiIds: props.initialUpiIds,
      transactionInfo,
      amountLostOrDemanded,
      moneyAlreadySent,
      elderThreatSummary: props.elderThreatSummary,
      forensicHighlights: props.forensicHighlights,
      originalTextOrTranscript: props.originalTextOrTranscript,
      capturedScreenshotDataUrl: props.capturedScreenshotDataUrl,
    });
  }, [
    props.scamCategory,
    props.overallRiskScore,
    props.verdict,
    props.initialUpiIds,
    props.elderThreatSummary,
    props.forensicHighlights,
    props.originalTextOrTranscript,
    props.capturedScreenshotDataUrl,
    callerPhone,
    incidentDateTime,
    channel,
    customUrls,
    transactionInfo,
    amountLostOrDemanded,
    moneyAlreadySent,
  ]);

  const finalNarrative = draftOverride ?? complaintPkg.complaintNarrative;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      // Fallback
    }
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const downloadSnapshotImage = () => {
    if (!props.capturedScreenshotDataUrl) return;
    const a = document.createElement("a");
    a.href = props.capturedScreenshotDataUrl;
    a.download = `${complaintPkg.caseReferenceId}-deepfake-frame-proof.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleLevel1OneClick = async () => {
    await copyText("level1-all", finalNarrative);
    downloadFile(
      `${complaintPkg.caseReferenceId}-evidence-packet.html`,
      complaintPkg.printableEvidenceHtml,
      "text/html"
    );
    window.open(complaintPkg.recommendedPortalUrl, "_blank", "noopener,noreferrer");
  };

  const guidedSteps = [
    {
      step: 1,
      title: "Click 'Open Official Portal' below",
      detail:
        "This opens cybercrime.gov.in in a safe new tab. Choose 'Report Other Cyber Crime' (or 'Report Financial Fraud' if money already left your account).",
    },
    {
      step: 2,
      title: "Sign in with your mobile number & OTP",
      detail:
        "Official government portals always check your OTP and CAPTCHA to stop fake spam reports. Never share this OTP with any caller — enter it only on cybercrime.gov.in.",
    },
    {
      step: 3,
      title: "Copy & Paste the AI-filled boxes below",
      detail:
        "Use the blue 'Copy' buttons below for Category, Suspect Phone, Date/Time, and Complaint Description so you do not have to type anything.",
    },
    {
      step: 4,
      title: "Attach your downloaded Evidence Packet",
      detail:
        "Upload the Evidence Packet file (or frame proof photo) we saved for you, review once, and click Submit.",
    },
  ];

  return (
    <section
      id="complaint-assistant"
      className="w-full overflow-x-hidden rounded-2xl border-2 border-blue-200 bg-white p-5 sm:p-6 shadow-md"
    >
      {/* Header matching the Illustrative Application Workflow */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-900">
            <Sparkles className="h-3.5 w-3.5" />
            ONE-CLICK COMPLAINT ASSISTANT
          </div>
          <h2 className="mt-2 text-2xl font-extrabold text-slate-900">
            Report This Scam Safely (2-Level Automation)
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            We already collected the proof and wrote the complaint in clean legal English. Choose
            Level 1 for instant filing or Level 2 for step-by-step guided help.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            props.onSpeakText(
              `One Click Complaint Assistant ready. Your complaint draft and evidence packet are prepared. For Level 1, press the big button to copy your report, save your proof file, and open the official cybercrime portal. For Level 2, follow the four simple steps with one-click copy buttons.`
            )
          }
          className="inline-flex items-center gap-2 rounded-xl border border-blue-300 bg-blue-50 px-3.5 py-2 text-sm font-bold text-blue-900 hover:bg-blue-100"
        >
          <Volume2 className="h-4 w-4" />
          Listen to Instructions
        </button>
      </div>

      {/* Level Switcher + Decision Explanation */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setActiveLevel("level1")}
          className={`rounded-xl border-2 p-4 text-left transition ${
            activeLevel === "level1"
              ? "border-blue-700 bg-blue-50 shadow-sm"
              : "border-slate-200 bg-slate-50 hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">
              IMMEDIATELY IMPLEMENTABLE
            </span>
            <span className="text-xs font-bold text-blue-900">Recommended Fast Track</span>
          </div>
          <div className="mt-1.5 text-base font-extrabold text-slate-900">
            Level 1: AI Generates Complaint &amp; Opens Portal
          </div>
          <p className="mt-1 text-xs text-slate-700">
            1 click copies your full complaint, saves your proof packet, and opens cybercrime.gov.in.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveLevel("level2")}
          className={`rounded-xl border-2 p-4 text-left transition ${
            activeLevel === "level2"
              ? "border-blue-700 bg-blue-50 shadow-sm"
              : "border-slate-200 bg-slate-50 hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="rounded bg-blue-700 px-2 py-0.5 text-[11px] font-bold text-white">
              GUIDED INTERACTIVE MODE
            </span>
            <span className="text-xs font-bold text-blue-900">Best for First-Time Users</span>
          </div>
          <div className="mt-1.5 text-base font-extrabold text-slate-900">
            Level 2: AI Pre-Fills Draft &amp; Guides Submission
          </div>
          <p className="mt-1 text-xs text-slate-700">
            Step-by-step mirror form with per-field Copy buttons + browser auto-fill helper (keeps your OTP safe).
          </p>
        </button>
      </div>

      {/* Threat Detected + Automatically Prepared Evidence Locker */}
      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        <div className="min-w-0 space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Automatically Prepared Evidence
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  props.verdict === "DANGER"
                    ? "bg-red-600 text-white"
                    : props.verdict === "CAUTION"
                    ? "bg-amber-500 text-slate-950"
                    : "bg-emerald-600 text-white"
                }`}
              >
                {props.verdict === "DANGER" ? "HIGH RISK" : props.verdict}
              </span>
            </div>

            <ul className="mt-3 space-y-2.5 text-sm">
              {complaintPkg.evidenceChecklist.map((item) => (
                <li key={item.label} className="flex items-start gap-2">
                  <ShieldCheck
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      item.ready ? "text-emerald-600" : "text-amber-500"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-800">{item.label}</div>
                    <div className="text-xs text-slate-600 break-words">{item.value}</div>
                  </div>
                </li>
              ))}
            </ul>

            {props.capturedScreenshotDataUrl && (
              <div className="mt-3 border-t border-slate-200 pt-3">
                <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>Auto-Captured Trace-Mark Proof</span>
                  <button
                    type="button"
                    onClick={downloadSnapshotImage}
                    className="text-blue-700 hover:underline"
                  >
                    Save Image
                  </button>
                </div>
                <img
                  src={props.capturedScreenshotDataUrl}
                  alt="Evidence snapshot"
                  className="mx-auto max-h-40 w-full max-w-sm rounded-lg border border-red-300 object-contain bg-slate-950"
                />
              </div>
            )}
          </div>

          {/* Quick Editable Details for Elder / Family Helper */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Quick Check / Edit Details (Optional)
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700">
                Scammer Phone Number / Caller ID
              </label>
              <input
                type="text"
                value={callerPhone}
                onChange={(e) => setCallerPhone(e.target.value)}
                placeholder="e.g. +91 98204 71832"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-700">Where it happened</label>
                <select
                  value={channel}
                  onChange={(e) =>
                    setChannel(e.target.value as EvidencePacketInput["channel"])
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-900"
                >
                  <option value="WhatsApp Video Call">WhatsApp Video Call</option>
                  <option value="Phone / Voice Call">Phone / Voice Call</option>
                  <option value="WhatsApp Message / SMS">WhatsApp Message / SMS</option>
                  <option value="Other Online Platform">Other Online Platform</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700">Date &amp; Time</label>
                <input
                  type="text"
                  value={incidentDateTime}
                  onChange={(e) => setIncidentDateTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700">
                Suspicious URLs (if any)
              </label>
              <input
                type="text"
                value={customUrls}
                onChange={(e) => setCustomUrls(e.target.value)}
                placeholder="e.g. https://sbi-kyc-verify-now.top"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div className="rounded-lg bg-amber-50 p-2.5 border border-amber-200">
              <div className="text-xs font-bold text-slate-800">Did you already send any money?</div>
              <div className="mt-1.5 flex gap-3 text-sm">
                <label className="inline-flex items-center gap-1.5 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="radio"
                    checked={!moneyAlreadySent}
                    onChange={() => setMoneyAlreadySent(false)}
                  />
                  No, stopped in time
                </label>
                <label className="inline-flex items-center gap-1.5 font-semibold text-red-800 cursor-pointer">
                  <input
                    type="radio"
                    checked={moneyAlreadySent}
                    onChange={() => setMoneyAlreadySent(true)}
                  />
                  Yes, money was sent
                </label>
              </div>
              {moneyAlreadySent ? (
                <input
                  type="text"
                  value={transactionInfo}
                  onChange={(e) => setTransactionInfo(e.target.value)}
                  placeholder="Enter amount, bank name, or UPI/UTR ID"
                  className="mt-2 w-full rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm"
                />
              ) : (
                <input
                  type="text"
                  value={amountLostOrDemanded}
                  onChange={(e) => setAmountLostOrDemanded(e.target.value)}
                  placeholder="Amount demanded (optional)"
                  className="mt-2 w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm"
                />
              )}
            </div>
          </div>
        </div>

        {/* Right Side: Draft for User Review + Level 1 or Level 2 Interactive Assistant */}
        <div className="min-w-0 space-y-4 lg:col-span-7">
          <div className="rounded-xl border-2 border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-blue-800">
                  AI-Generated Complaint • Draft for User Review
                </div>
                <div className="text-xs text-slate-500">
                  Case Ref: {complaintPkg.caseReferenceId} • Official Category:{" "}
                  <span className="font-semibold text-slate-700">{complaintPkg.portalCategory}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => copyText("narrative", finalNarrative)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                {copiedKey === "narrative" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copied!
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="h-3.5 w-3.5" />
                    Copy Draft
                  </>
                )}
              </button>
            </div>

            <textarea
              rows={5}
              value={finalNarrative}
              onChange={(e) => setDraftOverride(e.target.value)}
              className="mt-2.5 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {activeLevel === "level1" ? (
            <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50/70 p-4 space-y-3">
              <div className="text-base font-extrabold text-slate-900">
                Level 1: One-Click Evidence Export &amp; Official Portal Launch
              </div>
              <p className="text-sm text-slate-700">
                Press the green button below. It automatically copies your complaint draft,
                downloads your complete Evidence Packet (for uploading as proof), and opens the
                official Government of India Cyber Crime Portal.
              </p>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleLevel1OneClick}
                  className="inline-flex flex-1 min-w-[240px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3.5 text-base font-extrabold text-white shadow-sm hover:bg-emerald-800"
                >
                  <ExternalLink className="h-5 w-5" />
                  Copy Complaint, Save Proof &amp; Open cybercrime.gov.in
                </button>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      `${complaintPkg.caseReferenceId}-evidence-packet.html`,
                      complaintPkg.printableEvidenceHtml,
                      "text/html"
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
                >
                  <Download className="h-4 w-4" />
                  Save Printable Proof (PDF/HTML)
                </button>

                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      `${complaintPkg.caseReferenceId}-audit-log.json`,
                      complaintPkg.jsonBundle,
                      "application/json"
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
                >
                  <FileText className="h-4 w-4" />
                  Save Forensic JSON
                </button>

                <a
                  href={complaintPkg.chakshuPortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-900 hover:bg-blue-100"
                >
                  <ExternalLink className="h-4 w-4" />
                  Report Fraud Call on Sanchar Saathi (Chakshu)
                </a>

                {moneyAlreadySent && (
                  <a
                    href="tel:1930"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700"
                  >
                    <PhoneCall className="h-4 w-4" />
                    Call 1930 Now to Freeze Money
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border-2 border-blue-300 bg-blue-50/70 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-base font-extrabold text-slate-900">
                    Level 2: Pre-Filled Portal Mirror &amp; Guided Submission
                  </div>
                  <p className="text-xs text-slate-700">
                    Follow each numbered step below. Tap any blue Copy button so you never have to
                    type on the government form.
                  </p>
                </div>
                <a
                  href={complaintPkg.recommendedPortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800"
                >
                  <ExternalLink className="h-4 w-4" />
                  Open Official Portal
                </a>
              </div>

              {/* Pre-filled Field-by-Field Copy Mirror */}
              <div className="min-w-0 overflow-hidden rounded-xl border border-blue-200 bg-white p-3 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Pre-Filled Portal Fields (1-Click Copy Into Official Form)
                </div>

                {[
                  { id: "cat", label: "Portal Section / Category", value: `${complaintPkg.portalCategory} → ${complaintPkg.portalSubCategory}` },
                  { id: "dt", label: "Incident Date & Time", value: incidentDateTime },
                  { id: "phone", label: "Suspect Phone / Caller ID", value: callerPhone || "Not specified" },
                  { id: "desc", label: "Complaint Description (Additional Info)", value: finalNarrative },
                ].map((field) => (
                  <div
                    key={field.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold text-slate-500">{field.label}</div>
                      <div className="line-clamp-2 break-words text-xs font-semibold text-slate-900">
                        {field.value}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(field.id, field.value)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-blue-800"
                    >
                      {copiedKey === field.id ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Copied
                        </>
                      ) : (
                        <>
                          <ClipboardCopy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>

              {/* Guided 4-Step Interactive Checklist */}
              <div className="space-y-2">
                {guidedSteps.map((s) => {
                  const done = Boolean(completedSteps[s.step]);
                  return (
                    <label
                      key={s.step}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                        done
                          ? "border-emerald-300 bg-emerald-50"
                          : "border-slate-200 bg-white hover:border-blue-300"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={done}
                        onChange={() =>
                          setCompletedSteps((prev) => ({ ...prev, [s.step]: !prev[s.step] }))
                        }
                        className="mt-1 h-5 w-5 accent-emerald-700"
                      />
                      <div className="flex-1">
                        <div className="text-sm font-bold text-slate-900">
                          Step {s.step}: {s.title}
                        </div>
                        <div className="text-xs text-slate-600">{s.detail}</div>
                      </div>
                    </label>
                  );
                })}
              </div>

              {/* Optional Safe Browser Bookmarklet Helper */}
              <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    Desktop Helper: One-Click Form Auto-Fill Bookmarklet
                  </span>
                  <a
                    href={complaintPkg.autoFillBookmarkletCode}
                    onClick={(e) => {
                      e.preventDefault();
                      copyText("bm", complaintPkg.autoFillBookmarkletCode);
                    }}
                    className="rounded bg-slate-900 px-2.5 py-1 font-bold text-white hover:bg-slate-800"
                  >
                    {copiedKey === "bm"
                      ? "Copied Auto-Fill Script!"
                      : "Drag to Bookmarks or Click to Copy Script"}
                  </a>
                </div>
                <p className="mt-1 text-slate-600">
                  Safely fills description fields after you complete your own OTP &amp; CAPTCHA on
                  the official portal.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

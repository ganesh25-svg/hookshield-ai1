/**
 * HookShield AI - 2-Level Automated Cybercrime Complaint Assistant
 *
 * Level 1 (Immediately Implementable):
 *   AI prepares complete structured evidence, generates official complaint text,
 *   copies it to clipboard, exports a printable Evidence Packet HTML/PDF + JSON,
 *   and opens official reporting portals (cybercrime.gov.in & Sanchar Saathi Chakshu).
 *
 * Level 2 (Implementable with User Interaction):
 *   AI pre-fills an interactive official-portal mirror draft, guides the user
 *   step-by-step in calm plain English (with Read-Aloud voice support), offers
 *   one-click per-field Copy buttons, and provides a safe optional Bookmarklet
 *   auto-fill helper while preserving user OTP / CAPTCHA & legal consent control.
 */

import type { ScamCategory } from "../ml/hookAnalyzer";

export interface EvidencePacketInput {
  scamCategory: ScamCategory;
  overallRiskScore: number;
  verdict: "SAFE" | "CAUTION" | "DANGER";
  callerPhone: string;
  incidentDateTime: string;
  channel: "WhatsApp Video Call" | "Phone / Voice Call" | "WhatsApp Message / SMS" | "Other Online Platform";
  suspiciousUrls: string[];
  upiIds: string[];
  transactionInfo: string;
  amountLostOrDemanded: string;
  moneyAlreadySent: boolean;
  elderThreatSummary: string;
  forensicHighlights: string[];
  originalTextOrTranscript: string;
  capturedScreenshotDataUrl?: string;
}

export interface GeneratedComplaintPackage {
  caseReferenceId: string;
  portalCategory: string;
  portalSubCategory: string;
  complaintNarrative: string;
  evidenceChecklist: Array<{ label: string; value: string; ready: boolean }>;
  printableEvidenceHtml: string;
  jsonBundle: string;
  recommendedPortalUrl: string;
  chakshuPortalUrl: string;
  autoFillBookmarkletCode: string;
}

export function createCaseReferenceId(): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate()
  ).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
  return `HS-${stamp}`;
}

export function buildComplaintPackage(input: EvidencePacketInput): GeneratedComplaintPackage {
  const caseReferenceId = createCaseReferenceId();

  let impersonatedRole = "an unknown fraudster";
  let portalCategory = "Report Other Cyber Crime";
  let portalSubCategory = "Online Cyber Fraud / Impersonation";

  if (input.scamCategory === "Digital Arrest / Fake Police Video Call") {
    impersonatedRole = "a Police / CBI cybercrime officer threatening 'Digital Arrest'";
    portalSubCategory = "Impersonation / Fake Law Enforcement / Digital Arrest";
  } else if (input.scamCategory === "Cloned Relative Emergency Scam") {
    impersonatedRole = "my family member using an AI-cloned voice in a fake emergency";
    portalSubCategory = "AI Voice Cloning / Impersonation Scam";
  } else if (input.scamCategory === "Bank / KYC Account Freeze Scam") {
    impersonatedRole = "a bank representative threatening account freeze / KYC suspension";
    portalCategory = input.moneyAlreadySent ? "Report Financial Fraud" : "Report Other Cyber Crime";
    portalSubCategory = "Online Banking / KYC Phishing Fraud";
  } else if (input.scamCategory === "Courier / Customs Parcel Scam") {
    impersonatedRole = "a courier / customs official claiming an illegal parcel";
    portalSubCategory = "Courier / Customs Impersonation Fraud";
  }

  const phonePart = input.callerPhone.trim()
    ? `from phone/WhatsApp number ${input.callerPhone.trim()} `
    : "";
  const urlPart =
    input.suspiciousUrls.length > 0
      ? ` The sender also shared suspicious link(s): ${input.suspiciousUrls.join(", ")}.`
      : "";
  const upiPart =
    input.upiIds.length > 0
      ? ` Payment was demanded to UPI ID(s): ${input.upiIds.join(", ")}.`
      : "";
  const txPart = input.moneyAlreadySent
    ? ` Financial loss / transaction details: ${
        input.transactionInfo.trim() || input.amountLostOrDemanded || "Reported by victim"
      }.`
    : input.amountLostOrDemanded
    ? ` They demanded ${input.amountLostOrDemanded}, which I refused to transfer after AI scam verification.`
    : " I stopped the interaction before transferring money or sharing sensitive banking OTPs.";

  const complaintNarrative = [
    `I received a suspicious ${input.channel} communication ${phonePart}on ${input.incidentDateTime} from an individual impersonating ${impersonatedRole}.`,
    `The communication used urgency, intimidation, and secrecy pressure to coerce an immediate financial transfer.${urlPart}${upiPart}${txPart}`,
    `Automated forensic inspection (Ref: ${caseReferenceId}) flagged this interaction as ${input.verdict} (${input.overallRiskScore}% scam risk) due to: ${input.elderThreatSummary}`,
    `I suspect an attempted cyber fraud / AI deepfake impersonation. Relevant frame snapshots, forensic logs, message transcript, and sender details are attached for immediate investigation and number blocking.`,
  ].join(" ");

  const evidenceChecklist = [
    {
      label: "Media / Message Screenshot",
      value: input.capturedScreenshotDataUrl
        ? "Annotated trace-mark frame snapshot captured"
        : "Transcript & call metadata logged",
      ready: true,
    },
    {
      label: "Sender Phone Number / Caller ID",
      value: input.callerPhone.trim() || "Add caller phone number above before submitting",
      ready: Boolean(input.callerPhone.trim()),
    },
    {
      label: "Date & Time",
      value: input.incidentDateTime,
      ready: Boolean(input.incidentDateTime.trim()),
    },
    {
      label: "AI Threat Explanation",
      value: `${input.verdict} (${input.overallRiskScore}% risk) — ${input.forensicHighlights.slice(0, 2).join(" | ")}`,
      ready: true,
    },
    {
      label: "Suspicious URLs / UPI IDs",
      value:
        [...input.suspiciousUrls, ...input.upiIds].join(", ") || "None detected in communication",
      ready: true,
    },
    {
      label: "Transaction Information",
      value: input.moneyAlreadySent
        ? input.transactionInfo || input.amountLostOrDemanded || "Needs UTR / Bank details"
        : "Prevented in time — No money lost",
      ready: !input.moneyAlreadySent || Boolean(input.transactionInfo.trim()),
    },
  ];

  const escapedNarrative = complaintNarrative
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const escapedTranscript = (input.originalTextOrTranscript || "Audio/Video sample inspected.")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const printableEvidenceHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Cybercrime Evidence Packet - ${caseReferenceId}</title>
<style>
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0f172a; max-width: 820px; margin: 32px auto; padding: 0 20px; line-height: 1.55; }
  .header { border-bottom: 3px solid #b91c1c; padding-bottom: 14px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-end; }
  .badge { background: #fee2e2; color: #991b1b; padding: 6px 12px; border-radius: 6px; font-weight: 700; font-size: 14px; }
  .box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; margin-bottom: 18px; background: #f8fafc; }
  h2 { font-size: 16px; margin: 0 0 8px 0; color: #1e293b; text-transform: uppercase; letter-spacing: 0.04em; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  td { padding: 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  td:first-child { font-weight: 600; width: 230px; color: #334155; }
  img { max-width: 360px; border-radius: 8px; border: 2px solid #dc2626; margin-top: 8px; }
  .print-btn { background: #1d4ed8; color: white; border: 0; padding: 10px 18px; border-radius: 6px; font-weight: 600; cursor: pointer; }
  @media print { .print-btn { display: none; } }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1 style="margin:0;font-size:22px;">HookShield AI — Cyber Fraud Evidence Packet</h1>
      <div style="color:#475569;font-size:13px;">Case Ref: ${caseReferenceId} | Generated: ${new Date().toISOString()}</div>
    </div>
    <span class="badge">${input.verdict} (${input.overallRiskScore}% RISK)</span>
  </div>

  <p><button class="print-btn" onclick="window.print()">Save / Print as PDF for Portal Upload</button></p>

  <div class="box">
    <h2>1. Official Complaint Draft (Ready to Paste on cybercrime.gov.in)</h2>
    <p style="margin:0;background:white;padding:12px;border-radius:6px;border:1px solid #e2e8f0;">${escapedNarrative}</p>
  </div>

  <div class="box">
    <h2>2. Incident & Suspect Metadata</h2>
    <table>
      <tr><td>Suspected Scam Category</td><td>${input.scamCategory}</td></tr>
      <tr><td>Channel</td><td>${input.channel}</td></tr>
      <tr><td>Suspect Phone / Caller ID</td><td>${input.callerPhone || "Not specified"}</td></tr>
      <tr><td>Incident Date & Time</td><td>${input.incidentDateTime}</td></tr>
      <tr><td>Suspicious URLs</td><td>${input.suspiciousUrls.join(", ") || "None detected"}</td></tr>
      <tr><td>UPI IDs / Accounts</td><td>${input.upiIds.join(", ") || "None detected"}</td></tr>
      <tr><td>Transaction Details</td><td>${input.moneyAlreadySent ? input.transactionInfo || input.amountLostOrDemanded : "Stopped before financial loss"}</td></tr>
    </table>
  </div>

  <div class="box">
    <h2>3. AI Deepfake & Forensic Trace Analysis</h2>
    <p style="margin-top:0;">${input.elderThreatSummary}</p>
    <ul>
      ${input.forensicHighlights.map((h) => `<li>${h}</li>`).join("")}
    </ul>
    ${
      input.capturedScreenshotDataUrl
        ? `<div><strong>Captured Visual Evidence Snapshot:</strong><br/><img src="${input.capturedScreenshotDataUrl}" alt="Captured trace-mark evidence"/></div>`
        : ""
    }
  </div>

  <div class="box">
    <h2>4. Original Message / Transcript Log</h2>
    <pre style="white-space:pre-wrap;font-family:inherit;margin:0;">${escapedTranscript}</pre>
  </div>
</body>
</html>`;

  const jsonBundle = JSON.stringify(
    {
      caseReferenceId,
      generatedAt: new Date().toISOString(),
      portalRecommendation: {
        primaryPortal: "https://cybercrime.gov.in",
        telecomFraudPortal: "https://sancharsaathi.gov.in/sfc/",
        helpline: "1930",
        category: portalCategory,
        subCategory: portalSubCategory,
      },
      evidence: {
        verdict: input.verdict,
        overallRiskScore: input.overallRiskScore,
        scamCategory: input.scamCategory,
        channel: input.channel,
        callerPhone: input.callerPhone,
        incidentDateTime: input.incidentDateTime,
        suspiciousUrls: input.suspiciousUrls,
        upiIds: input.upiIds,
        moneyAlreadySent: input.moneyAlreadySent,
        transactionInfo: input.transactionInfo,
        forensicHighlights: input.forensicHighlights,
      },
      complaintNarrative,
    },
    null,
    2
  );

  // Safe user-initiated Bookmarklet that fills visible textareas/description fields on open complaint pages
  const safeDesc = JSON.stringify(complaintNarrative);
  const autoFillBookmarkletCode = `javascript:(function(){var t=${safeDesc};var areas=document.querySelectorAll('textarea');if(areas.length){areas[0].focus();areas[0].value=t;areas[0].dispatchEvent(new Event('input',{bubbles:true}));alert('HookShield AI filled the complaint description box! Please review, attach your downloaded Evidence Packet, complete OTP/CAPTCHA, and submit.');}else{navigator.clipboard&&navigator.clipboard.writeText(t);alert('Complaint text copied to clipboard! Click inside the description box and press Ctrl+V (Paste).');}})();`;

  return {
    caseReferenceId,
    portalCategory,
    portalSubCategory,
    complaintNarrative,
    evidenceChecklist,
    printableEvidenceHtml,
    jsonBundle,
    recommendedPortalUrl: "https://cybercrime.gov.in",
    chakshuPortalUrl: "https://sancharsaathi.gov.in/sfc/",
    autoFillBookmarkletCode,
  };
}

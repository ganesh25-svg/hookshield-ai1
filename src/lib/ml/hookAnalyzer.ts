/**
 * HookShield AI - Scam Pressure Tactic & Entity Analyzer
 *
 * Detects the psychological and operational hooks used to trap victims before money moves:
 *   1. Official-sounding impersonation (Police, CBI, Narcotics, RBI, Bank, Courier, Relative)
 *   2. Fear, legal threats & Digital Arrest pressure
 *   3. Artificial deadlines & urgency tactics
 *   4. Isolation & secrecy commands ("stay on video call", "do not tell family")
 *   5. Financial / credential / screen-share extraction demands
 *
 * Also automatically extracts sender phone numbers, suspicious URLs, UPI IDs, and
 * demanded amounts for immediate use in the 2-Level Complaint Assistant.
 */

export type ScamCategory =
  | "Digital Arrest / Fake Police Video Call"
  | "Cloned Relative Emergency Scam"
  | "Bank / KYC Account Freeze Scam"
  | "Courier / Customs Parcel Scam"
  | "Job / Investment / Lottery Hook"
  | "Suspicious Communication"
  | "Safe / Normal Conversation";

export interface HookSignal {
  id: string;
  category: "impersonation" | "threat" | "urgency" | "secrecy" | "financial";
  title: string;
  elderAdvice: string;
  matchedPhrases: string[];
  weight: number;
}

export interface HookAnalysisResult {
  riskScore: number; // 0..100
  verdict: "SAFE" | "CAUTION" | "DANGER";
  scamCategory: ScamCategory;
  signals: HookSignal[];
  extractedPhones: string[];
  extractedUrls: string[];
  extractedUpiIds: string[];
  extractedAmounts: string[];
  elderPlainWarning: string;
  realityCheckTip: string;
}

const HOOK_RULES: Array<{
  id: string;
  category: HookSignal["category"];
  title: string;
  elderAdvice: string;
  weight: number;
  patterns: RegExp[];
}> = [
  {
    id: "authority-impersonation",
    category: "impersonation",
    title: "Pretending to be Police, CBI, Bank, or Government",
    elderAdvice:
      "Real Police, CBI, Customs, and Bank officers NEVER conduct interrogations or ask for money on WhatsApp or video calls.",
    weight: 28,
    patterns: [
      /\b(police|inspector|cbi|ncb|narcotics|cyber\s*crime|customs|trai|rbi|enforcement\s*directorate|income\s*tax|magistrate|court)\b/gi,
      /\b(hdfc|sbi|icici|axis|kotak|bank\s*manager|fraud\s*department|kyc\s*officer|fedex|dhl|blue\s*dart)\b/gi,
      /\b(badge\s*number|fir\s*number|case\s*id|warrant|aadhaar\s*linked|pan\s*card\s*blocked)\b/gi,
    ],
  },
  {
    id: "fear-digital-arrest",
    category: "threat",
    title: "Fear, Legal Threats, or 'Digital Arrest'",
    elderAdvice:
      "There is NO such thing as 'Digital Arrest' under Indian law. Scammers invent arrest threats to make you panic and stop thinking clearly.",
    weight: 30,
    patterns: [
      /\b(digital\s*arrest|arrest\s*warrant|non[-\s]*bailable|money\s*laundering|illegal\s*parcel|drugs\s*found|jail|prosecution)\b/gi,
      /\b(account\s*(will\s*be\s*)?(blocked|frozen|suspended|closed)|sim\s*(card\s*)?(blocked|disconnected)|legal\s*action|police\s*van)\b/gi,
      /\b(accident|hospital|icu|kidnapped|detained|stranded|lost\s*my\s*phone)\b/gi,
    ],
  },
  {
    id: "urgency-deadline",
    category: "urgency",
    title: "Panic Countdown & Forced Rush",
    elderAdvice:
      "Being forced to pay 'within 30 minutes' or 'right now' is the #1 sign of a scam. Real authorities always give proper written notice.",
    weight: 22,
    patterns: [
      /\b(within\s*\d+\s*(min|minute|minutes|hour|hours)|immediately|right\s*now|urgent|last\s*warning|final\s*notice|deadline|before\s*midnight)\b/gi,
      /\b(hurry|don't\s*delay|no\s*time|act\s*fast|today\s*only|expires?\s*(soon|today))\b/gi,
    ],
  },
  {
    id: "secrecy-isolation",
    category: "secrecy",
    title: "Telling You to Hide It & Stay on the Call",
    elderAdvice:
      "Scammers force secrecy so your children or friends cannot warn you. Hang up right away and call someone you trust.",
    weight: 26,
    patterns: [
      /\b(stay\s*on\s*(the\s*)?(line|call|video)|do\s*not\s*disconnect|don't\s*hang\s*up|keep\s*(this\s*)?secret|confidential\s*investigation)\b/gi,
      /\b(do\s*not\s*tell|don't\s*tell\s*(anyone|your\s*(family|son|daughter|husband|wife|dad|mom))|lock\s*the\s*door|be\s*alone)\b/gi,
    ],
  },
  {
    id: "money-credential-ask",
    category: "financial",
    title: "Asking for Money, Verification Transfer, OTP, or Screen Share",
    elderAdvice:
      "Never transfer money for 'RBI verification' or 'refundable security deposit'. Never share OTPs or install screen-sharing apps.",
    weight: 30,
    patterns: [
      /\b(transfer|send\s*money|upi|neft|rtgs|imps|verification\s*(fund|amount|fee)|security\s*deposit|escrow|safe\s*account|fine|bail)\b/gi,
      /\b(otp|pin|cvv|password|anydesk|teamviewer|quicksupport|rustdesk|screen\s*share|click\s*(this|the)\s*link|update\s*kyc)\b/gi,
    ],
  },
];

export function analyzeScamHookText(rawText: string, senderHint = ""): HookAnalysisResult {
  const text = `${rawText} ${senderHint}`.trim();
  if (!text) {
    return {
      riskScore: 0,
      verdict: "SAFE",
      scamCategory: "Safe / Normal Conversation",
      signals: [],
      extractedPhones: [],
      extractedUrls: [],
      extractedUpiIds: [],
      extractedAmounts: [],
      elderPlainWarning: "Paste a suspicious message, transcript, or caller details to check for scam pressure tactics.",
      realityCheckTip: "Real officials never demand secret calls or instant transfers.",
    };
  }

  const signals: HookSignal[] = [];
  let totalWeight = 0;

  for (const rule of HOOK_RULES) {
    const matches = new Set<string>();
    for (const pattern of rule.patterns) {
      const found = text.match(pattern);
      if (found) {
        for (const m of found) matches.add(m.trim());
      }
    }
    if (matches.size > 0) {
      const bonus = Math.min(8, (matches.size - 1) * 3);
      totalWeight += rule.weight + bonus;
      signals.push({
        id: rule.id,
        category: rule.category,
        title: rule.title,
        elderAdvice: rule.elderAdvice,
        matchedPhrases: Array.from(matches).slice(0, 6),
        weight: rule.weight + bonus,
      });
    }
  }

  // Extract phone numbers, URLs, UPI IDs, and currency amounts
  const phoneMatches = text.match(/(?:\+?\d{1,3}[-\s]?)?(?:\d{5}[-\s]?\d{5}|\d{10})\b/g) || [];
  const extractedPhones = Array.from(new Set(phoneMatches.map((p) => p.trim())));

  const urlMatches =
    text.match(/(?:https?:\/\/|www\.)[^\s<>"']+|(?:\b[a-z0-9-]+\.(?:xyz|top|tk|ml|click|info|in|com|org)\/[^\s<>"']*)/gi) ||
    [];
  const extractedUrls = Array.from(new Set(urlMatches.map((u) => u.replace(/[.,;!?]+$/, ""))));

  const upiMatches = text.match(/\b[a-zA-Z0-9._-]{3,}@(?:okaxis|okicici|okhdfcbank|oksbi|ybl|paytm|ibl|axl|upi)\b/gi) || [];
  const extractedUpiIds = Array.from(new Set(upiMatches));

  const amountMatches =
    text.match(/(?:₹|rs\.?|inr|\$)\s?[\d,]+(?:\.\d{1,2})?|\b\d{1,3}(?:,\d{2,3})+(?:\s*(?:rupees|inr))?\b|\b\d+\s*(?:thousand|lakh|lakhs|crore)\b/gi) ||
    [];
  const extractedAmounts = Array.from(new Set(amountMatches.map((a) => a.trim())));

  // Suspicious URL boosts risk (shorteners, non-official bank lookalikes)
  let urlBoost = 0;
  for (const url of extractedUrls) {
    if (/(bit\.ly|tinyurl|kyc|verify|update|secure-?bank|\.xyz|\.top|\.click|\d+\.\d+\.\d+\.\d+)/i.test(url)) {
      urlBoost += 18;
    } else {
      urlBoost += 8;
    }
  }
  if (extractedUpiIds.length > 0) totalWeight += 10;

  const riskScore = Math.min(99, Math.round(totalWeight + Math.min(24, urlBoost)));
  const verdict = riskScore >= 52 ? "DANGER" : riskScore >= 24 ? "CAUTION" : "SAFE";

  // Classify scam hook category
  let scamCategory: ScamCategory = "Safe / Normal Conversation";
  const lower = text.toLowerCase();
  if (verdict !== "SAFE") {
    if (/(digital\s*arrest|police|cbi|narcotics|inspector|warrant)/.test(lower)) {
      scamCategory = "Digital Arrest / Fake Police Video Call";
    } else if (/(mom|dad|son|daughter|uncle|aunt|relative|accident|stranded|friend's\s*upi)/.test(lower)) {
      scamCategory = "Cloned Relative Emergency Scam";
    } else if (/(bank|kyc|hdfc|sbi|icici|account.*block|otp|rbi)/.test(lower)) {
      scamCategory = "Bank / KYC Account Freeze Scam";
    } else if (/(fedex|dhl|courier|parcel|customs)/.test(lower)) {
      scamCategory = "Courier / Customs Parcel Scam";
    } else if (/(job|investment|profit|lottery|crypto|task)/.test(lower)) {
      scamCategory = "Job / Investment / Lottery Hook";
    } else {
      scamCategory = "Suspicious Communication";
    }
  }

  const elderPlainWarning =
    verdict === "DANGER"
      ? `SCAM HOOK DETECTED (${scamCategory}): This message or call uses ${signals.length} classic fraud pressure tricks to make you panic and act without checking.`
      : verdict === "CAUTION"
      ? "Be careful: This message has suspicious pressure words or links. Verify independently before replying or clicking."
      : "No scam panic hooks, secrecy pressure, or payment threats were found in this text.";

  const realityCheckTip =
    scamCategory === "Digital Arrest / Fake Police Video Call"
      ? "Police & CBI NEVER conduct arrests or ask for verification money on video calls. Hang up immediately."
      : scamCategory === "Cloned Relative Emergency Scam"
      ? "Scammers clone voices from social media videos. Hang up and call your relative directly on their saved phone number."
      : scamCategory === "Bank / KYC Account Freeze Scam"
      ? "Banks NEVER send WhatsApp links asking for KYC updates, OTPs, or verification transfers."
      : "Pause for 2 minutes. Never click unknown links, share OTPs, or send money under rush.";

  return {
    riskScore,
    verdict,
    scamCategory,
    signals,
    extractedPhones,
    extractedUrls,
    extractedUpiIds,
    extractedAmounts,
    elderPlainWarning,
    realityCheckTip,
  };
}

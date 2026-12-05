export interface DemoScenario {
  id: string;
  badge: string;
  title: string;
  elderSubtitle: string;
  categoryLabel: string;
  mediaType: "video" | "audio" | "message";
  videoPath?: string;
  audioPath?: string;
  posterImagePath?: string;
  expectedVerdict: "DANGER" | "SAFE";
  callerPhone: string;
  channel: "WhatsApp Video Call" | "Phone / Voice Call" | "WhatsApp Message / SMS";
  amountDemanded: string;
  transcriptOrMessage: string;
  summaryNotes: string;
}

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "police-digital-arrest",
    badge: "DEMO 1 • VIDEO + VOICE",
    title: "Fake Police 'Digital Arrest' Video Call",
    elderSubtitle: "Man in police uniform threatens arrest unless you pay right now",
    categoryLabel: "Digital Arrest / Impersonation",
    mediaType: "video",
    videoPath: "/demo/police-digital-arrest.mp4",
    audioPath: "/demo/police-digital-arrest.wav",
    posterImagePath: "/demo/police-poster.jpg",
    expectedVerdict: "DANGER",
    callerPhone: "+91 98204 71832",
    channel: "WhatsApp Video Call",
    amountDemanded: "Rs. 50,000",
    transcriptOrMessage:
      "Attention! This is Inspector R. Kumar from Mumbai Cyber Crime Branch, Case ID CBI-4092. Your Aadhaar card is linked to a money laundering parcel. You are now under Digital Arrest. Stay on this video call, do not tell your family, and transfer Rs. 50,000 security verification deposit within 30 minutes to rbi.verify@okaxis or a non-bailable arrest warrant will be issued immediately.",
    summaryNotes:
      "Lip-synced spoken video call (en-IN) with injected deepfake blending halo, mouth-zone temporal flicker, GAN texture markers, and synthetic voice-clone artifacts.",
  },
  {
    id: "relative-voice-clone",
    badge: "DEMO 2 • CLONED VOICE + URGENCY",
    title: "AI-Cloned Relative Emergency Call",
    elderSubtitle: "Sounds like your son or grandson begging for urgent accident money",
    categoryLabel: "Cloned Voice of a Relative",
    mediaType: "video",
    videoPath: "/demo/relative-voice-clone.mp4",
    audioPath: "/demo/relative-voice-clone.wav",
    posterImagePath: "/demo/relative-poster.jpg",
    expectedVerdict: "DANGER",
    callerPhone: "+91 84319 55210",
    channel: "Phone / Voice Call",
    amountDemanded: "Rs. 25,000",
    transcriptOrMessage:
      "Mom please hurry! I had a small bike accident near the highway and my phone screen cracked so I am calling from a stranger's number. Please do not tell Dad or he will panic. Transfer Rs. 25,000 immediately to my friend's UPI rahul.help99@ybl within 15 minutes for hospital release!",
    summaryNotes:
      "Demonstrates urgent cloned-voice cadence anomalies and lip-movement temporal artifacts combined with secrecy hooks.",
  },
  {
    id: "bank-whatsapp-threat",
    badge: "DEMO 3 • WHATSAPP SCAM HOOK",
    title: "Fake Bank KYC Freeze WhatsApp Threat",
    elderSubtitle: "Scary WhatsApp message saying your bank account will be blocked today",
    categoryLabel: "KYC & Bank Scam Hook",
    mediaType: "message",
    expectedVerdict: "DANGER",
    callerPhone: "+91 70118 90344",
    channel: "WhatsApp Message / SMS",
    amountDemanded: "Account Freeze / KYC Phishing",
    transcriptOrMessage:
      "URGENT SBI SECURITY ALERT: Your bank account & debit card will be permanently BLOCKED within 2 hours due to incomplete PAN KYC. Click https://sbi-kyc-verify-now.top/login immediately and share the 6-digit OTP to avoid Rs. 15,000 penalty. Do not share this confidential notice. Helpline: +91 70118 90344.",
    summaryNotes:
      "Extracts sender phone number, phishing URL, urgency deadline, and threat language to prepare automated cybercrime filings.",
  },
  {
    id: "authentic-family-call",
    badge: "DEMO 4 • REAL HUMAN CONTROL",
    title: "Real Daughter Checking In (Genuine Call)",
    elderSubtitle: "Normal, unedited video & natural human voice to prove zero false alarms",
    categoryLabel: "Authentic Safe Communication",
    mediaType: "video",
    videoPath: "/demo/authentic-family-call.mp4",
    audioPath: "/demo/authentic-family-call.wav",
    posterImagePath: "/demo/authentic-poster.jpg",
    expectedVerdict: "SAFE",
    callerPhone: "Saved Contact: Priya (Daughter)",
    channel: "WhatsApp Video Call",
    amountDemanded: "None",
    transcriptOrMessage:
      "Hi Mom! Just calling to check if you had lunch and took your afternoon medicine. Take your time, I will drop by this evening around 6 PM with groceries. Love you!",
    summaryNotes:
      "Authentic spoken control video with natural face grain, coherent lighting, natural mouth movement, organic breath floor, and broadband speech spectrum.",
  },
];

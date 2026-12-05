# HookShield AI — Spot Deepfakes. Stop Scams Before Money Moves.

HookShield AI is a privacy-first, browser-based safety companion that helps anyone — especially elderly parents and everyday smartphone users — verify suspicious video calls, voice calls, and urgent WhatsApp/SMS messages in seconds before transferring money or sharing OTPs.

Everything runs **100% locally in your browser** on any phone, tablet, or computer so private calls and screenshots never leave your device.

---

## Key Features

### 1. Calm, Accessible, Minimal Interface
- **Panic-Breaker Safety Bar:** Immediate calm guidance (*"Real Police, CBI, and Banks NEVER arrest people on video calls or ask for money"*) with **1-Tap Helpline `1930`** and **Alert Family** WhatsApp shortcuts.
- **Plain-English Main Result First:** Clear red/amber/green safety answer upfront with **Read Answer Aloud** voice narration and **Bigger Text** mode. Detailed technical forensic breakdowns stay neatly organized under an interactive **More Information** drawer.
- **Works With Any Input:** Upload a video call (`.mp4`, `.webm`), call screenshot (`.jpg`, `.png`), or voice recording (`.wav`, `.mp3`), record live audio via microphone, snap another screen via camera, or paste any scary text message.

### 2. Frame-by-Frame Trace-Mark CNN Video Inspector
- **Pipeline (`src/lib/ml/videoCnn.ts`, `scripts/train-video-cnn.mjs`):**
  - Samples frames evenly across a call recording and localizes the face region.
  - Builds a **5-channel spatial-temporal tensor** (`24×24×5`: `R`, `G`, `B`, `SRM High-Pass Residual`, `Localized Temporal Diff`) and runs a trained 2-layer Conv2D CNN (`Conv2D 5→8→12 → Dense 24→1 → Sigmoid`).
  - Highlights visual **Trace-Mark Clues** on an interactive frame-by-frame strip: **Face-Border Blending Halo**, **Mouth & Lip Temporal Flicker**, **AI Skin Over-Smoothing**, and **Eye Light Mismatch**.

### 3. 4-Dimension Voice Deepfake Analyzer
- **Pipeline (`src/lib/ml/audioForensics.ts`):** Uses Web Audio PCM decoding, Radix-2 Cooley-Tukey FFT, autocorrelation `F0` tracking, and spectral flux to check:
  1. **Pitch & Voice Tremor** (`F0` stability, jitter & pitch jumps)
  2. **Rhythm & Breathing** (machine-uniform pauses & missing natural breath gaps)
  3. **Frequency Pattern** (sharp vocoder high-frequency cutoff & metallic buzz)
  4. **Pronunciation & Transitions** (consonant burst crispness vs. slurred coarticulation)

### 4. Urgent Scam Trick & Detail Extractor
- **Pipeline (`src/lib/ml/hookAnalyzer.ts`):** Detects impersonation (Police/CBI, Bank KYC, Relatives), fear/Digital Arrest pressure, countdown urgency, secrecy commands, and OTP/UPI requests while automatically extracting caller numbers, links, UPI IDs, and demanded amounts.

### 5. Two-Level Automated Cybercrime Complaint Assistant
- **Evidence Preparation (`src/lib/complaint/complaintAssistant.ts`):** Prepares annotated frame proof, caller details, timestamp, plain-English threat summary, suspicious links/UPIs, and an editable complaint draft.
- **Level 1 (One-Click Filing):** Copies the complaint draft, saves a print-ready HTML/PDF Evidence Packet + JSON audit bundle, and opens `cybercrime.gov.in` & Sanchar Saathi (`Chakshu`).
- **Level 2 (Interactive Guided Mode):** Pre-filled portal mirror with 1-click per-field **Copy** buttons, a 4-step checklist, and an optional form-fill helper keeping citizen OTP and CAPTCHA secure.

---

## Local Development

```bash
npm install
npm run dev   # Opens http://localhost:3000
```

## Built-In Demo Suite (`public/demo/`)
Test real lip-synced spoken demos right on the home screen:
1. **Fake Police "Digital Arrest" Video Call** (Deepfake Video + Cloned Voice + Threat Text)
2. **Cloned Relative Emergency Call** (Cloned Voice + Mouth Flicker + Urgency Trick)
3. **Fake Bank KYC WhatsApp Threat** (Phishing Link + Panic Deadline)
4. **Real Daughter Checking In** (Authentic spoken video & natural voice verifying safe classification)

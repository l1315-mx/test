# Family Table — Private Family Cookbook

A crisp, practical 3×5 note-card family recipe repository built with Next.js (App Router), TypeScript, Tailwind CSS, WebAuthn Passkeys, and Firestore.

## Features

- **Private Family Access with Passkeys:** Passwordless WebAuthn Passkeys (Touch ID, Face ID, Windows Hello, 1Password, iCloud Keychain, or hardware keys) paired with a shared family join code (rotate anytime in Settings) and multi-device passkey management.
- **Three Ways to Add Recipes:**
  - **Manual Form:** Fast text-per-line ingredients (supporting `## Section` headers), structured preparation steps, timing, yield, tags, collections, and dish photo upload.
  - **Handwritten Card / Cookbook Scan Transcription:** Upload one or more recipe card photos and transcribe side-by-side with zoom and rotation controls; original scans stay permanently attached.
  - **Recipe URL & HTML Import:** Server-side `schema.org/Recipe` JSON-LD, Microdata (`itemprop`), and semantic HTML extraction from a website URL, uploaded `.html`/`.htm` file, or pasted HTML source.
- **Built for Cooking:**
  - Live serving-size scaler (`½×`, `1×`, `2×`, or custom yield) with fraction formatting.
  - Interactive ingredient checkboxes and step progress tracking.
  - Inline clickable kitchen timers auto-detected from step durations (e.g., `20 minutes`) with a floating timer bar and audio chime.
  - Distraction-free **Cook Mode** with large adjustable typography, Screen Wake Lock, and slide-out ingredients drawer.
  - Clean 1-page print layout (`@media print`).
- **Search, Organization & Portability:**
  - Instant search across titles, ingredients, source attribution, and tags.
  - Filter by **"From" attribution**, **custom collections**, and **ingredients on hand**.
  - Chronological family **Cook Notes** with optional "made it!" photo attachments.
  - One-click **Markdown (`.md`)** and **JSON (`.json`)** cookbook export.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:8080`.

## Production Build & Start

```bash
npm run build
npm start
```
# Kitchen Shelf (`Expiry`)

A bright, mobile-portrait food expiry journal hosted on **GitHub Pages** — snap photos of groceries, let AI describe the product and read the expiry stamp, host your photos in your own **Google Drive**, and receive timely alerts before food goes to waste.

**Live URL (once deployed from `main`):** https://ilovesupermarts.github.io/Expiry/

---

## Features

- **Kitchen Recipe Box Mobile UI**: Bright paper-stationery design built exclusively for portrait phone use, with color-coded folder tabs (`All`, `Fridge`, `Shelf`, `Freezer`), tilted rubber-stamp expiry tags, and 1-tap `Eaten` / `Opened` actions.
- **Dual-Photo AI Scanning**: Snap both the **product front** and an optional **close-up of the expiry date stamp**. Uses **Google Gemini Vision** (or OpenAI Vision) directly from your browser with configurable regional date format (`DD/MM` vs `MM/DD`), plus a Demo AI mode so you can test the flow before adding an API key.
- **Google Drive Photo & Inventory Hosting**: Connects directly from your phone via Google Identity Services (`drive.file` scope) and saves photos + `inventory.json` inside a private `Expiry Pantry` folder in your own Google Drive, with local IndexedDB caching so it opens fast offline.
- **Smart Opened Tracking**: Marking a product as **Opened** prompts you to shorten its expiry date (e.g., `+5 days` once opened).
- **Reminders (In-App, Calendar & Automated Daily Email)**:
  - In-app urgent alerts & phone browser notifications
  - 1-tap **Google Calendar** & **`.ics`** phone calendar alerts
  - Free automated daily email digest using [`apps-script/ExpiryReminder.gs`](apps-script/ExpiryReminder.gs) (also copyable inside the app's **Alerts** tab)

---

## Quick Setup for Live Integrations

1. **AI Vision (Free Tier):**
   - Get a free API key at [Google AI Studio](https://aistudio.google.com/apikey).
   - Open **Settings** in the app and paste your Gemini API key (stored only in your phone's local storage).
2. **Google Drive Hosting:**
   - In [Google Cloud Console](https://console.cloud.google.com/), enable **Google Drive API** and create an **OAuth 2.0 Web Client ID**.
   - Add `https://ilovesupermarts.github.io` under **Authorized JavaScript origins**.
   - Paste the Client ID into **Settings → Google Drive Photo Hosting** and tap **Connect Google Drive**.
3. **Automated Daily Email Reminders (Free, Multi-User, Serverless):**
   - Sign into [script.google.com](https://script.google.com/) with your sender Gmail (e.g. `expiryfood@gmail.com`), create a new project, and paste [`apps-script/ExpiryReminder.gs`](apps-script/ExpiryReminder.gs) (or copy it from the app's **Alerts** tab).
   - Deploy it as a **Web app** (*Execute as: Me*, *Who has access: Anyone*), add a daily time-driven trigger for `sendExpiryDigest` (e.g. 8:00 AM), and paste the Web app URL into **Alerts → One-Time Sender Setup**.
   - Tap **Family Setup Link** to share with household members so each person simply enters their own email and receives alerts for only their own food.

---

## Local Development

```bash
npm install
npm run dev
```

## Build & Lint

```bash
npm run lint
npm run build
```

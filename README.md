# Expiry

Smart food expiry tracker hosted on GitHub Pages — snap photos of groceries, host them in your own Google Drive, extract product descriptions and expiry dates with AI vision, and get timely reminders before food goes to waste.

**Live site (once deployed from `main`):** https://ilovesupermarts.github.io/Expiry/

## Planned Architecture

- **Frontend Hosting:** Static Vite + React app auto-deployed to **GitHub Pages** via [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).
- **Photo & Data Storage:** Client-side **Google Drive API v3** (`drive.file` scope) storing product photos and `inventory.json` in your own Google Drive, backed by local browser storage for fast offline viewing.
- **AI Product & Date Detection:** Browser-to-API multimodal vision (e.g. Google Gemini Flash, BYOK) analyzing front + date-stamp close-up photos to generate a brief description and extract expiry dates.
- **Reminders:**
  - In-app urgency view + browser notifications / PWA home-screen install
  - Automated daily email digest via a free **Google Apps Script** reading `inventory.json` from Google Drive
  - One-tap calendar (`.ics` / Google Calendar) reminders

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
npm run preview
```

## GitHub Pages Deployment

Pushes to `main` automatically trigger `.github/workflows/deploy.yml` to build `dist/` and publish to GitHub Pages.

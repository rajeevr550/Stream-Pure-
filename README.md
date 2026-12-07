# StreamPure

Clean, ad-free video & music streaming web application built with React, TypeScript, Tailwind CSS, and Express.

## Features

- **Live Search & Autocomplete**: Fast YouTube search and query suggestions via server-side endpoints.
- **Responsive Theater & Mobile Player**: Custom HTML5 / YouTube embed player with quality presets, playback speed control, double-tap seek, and auto-landscape fullscreen.
- **Floating Draggable Mini-Player**: Snaps smoothly to any of the four screen corners (`top-left`, `top-right`, `bottom-left`, `bottom-right`) with background playback support.
- **MP3 & MP4 Downloads + Offline Vault**: Save streams offline in IndexedDB or convert direct/local media to MP3 (`128K`–`320K`) and MP4 (`360p`–`1080p`).
- **Personalized Home Feed**: Watch-interest ranking brings related channels and topics to the front of the Home feed.
- **Unified Settings & Controls**: Manage theme (Dark/Light), playback defaults, download presets, AdMob banner toggle, library history, and source export from one modal.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend**: Express (`server.ts`), `ffmpeg` (optional, for MP3/MP4 transcoding)

## Getting Started

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Copy `.env.example` to `.env` if needed:

   ```bash
   cp .env.example .env
   ```

3. **Run in development**

   ```bash
   npm run dev
   ```

   The app runs on `http://localhost:3000`.

4. **Build for production**

   ```bash
   npm run build
   npm start
   ```

## Build & Download Android APK (GitHub Actions)

This repository includes `.github/workflows/build-apk.yml` and `capacitor.config.json` to automatically compile an Android `.apk` whenever changes are pushed to `main`/`master` (or triggered manually via **Actions -> Build Android APK -> Run workflow**).

1. Push the full project (including the `.github/` folder) to your GitHub repository.
2. Open the **Actions** tab in GitHub and wait ~2–4 minutes for **Build StreamPure APK** to finish.
3. Download **`StreamPure-debug.apk`** directly from:
   - **Releases** (`StreamPure Android APK (Latest)`), or
   - **Actions -> Build Android APK -> Artifacts (`StreamPure-APK`)**.

*(Optional)* To connect the standalone APK to your deployed Express backend for live YouTube search & MP3/MP4 conversion, add a Repository Variable named `API_BASE_URL` under **Settings -> Secrets and variables -> Actions -> Variables** with your hosted server URL before running the workflow.


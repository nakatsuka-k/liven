# Liven

**One picture, one living avatar.** Drop in a standing illustration (or describe one in a sentence) and Liven splits it into
transparent layers, rigs hair sway, blinking, gaze and lip-sync, and lets you stream it with your webcam and microphone —
all in the browser, nothing to install.

**Try it: https://liven-app.pages.dev** · Desktop version (Japanese-first): [Mabataki](https://mabataki-bps.pages.dev)

- **Native transparent layers** — Nano Banana 3 draws each part (front hair, side locks, back hair, hairless face, body, arms, accessories) as a real RGBA PNG, so there is no green-screen fringe and hidden areas are painted in.
- **Rig** — head turn, blink, gaze (pupils move inside the eye), vowel lip-sync, per-lock hair physics, nod / jump / tilt, expressions.
- **Face tracking & voice** — MediaPipe runs on-device; video and audio never leave your machine.
- **From words** — "ことばから" draws a transparent standing character, then rigs it.
- **Stream** — a separate Stage window (green / transparent / paper / ink backdrop) for OBS window capture.
- **Export** — layered PSD, PNG of the current pose, motion recording.
- **Japanese / English** UI.

## Bring your own key

Liven uses your own Google Gemini API key (Settings → AI key). It is stored in this browser's `localStorage` and sent only to Google.
A full model takes about 2–3 minutes and a few tens of yen of API usage.

## Develop

```sh
npm install        # also copies MediaPipe wasm + the face model into public/mediapipe
npm run dev        # http://localhost:5173
npm run typecheck
npm run build
npm run deploy     # Cloudflare Pages (project: liven-app)
```

Only draw illustrations you made or have the right to use.

MIT License. See `THIRD_PARTY_NOTICES.md`.

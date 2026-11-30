# Visitor Photo Slideshow — Version 2

A local demo web app: mobile visitor upload, QR-code entry, consent-aware public photo wall, TV slideshow with live Socket.IO updates, and a lightweight organizer page.


## Requirements
- Node.js 18+ (recommended)
- npm
- Phone and laptop connected to the same Wi-Fi for QR upload testing

## Run locally
1. Extract this folder and open it in VS Code.
2. Copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`; CMD: `copy .env.example .env`).
3. Open a terminal in the project folder and run `npm install`.
4. Run `npm start`.
5. Open `http://localhost:3000` for uploads, `http://localhost:3000/tv.html` for the TV wall, and `http://localhost:3000/admin.html` for organizer settings.

The console prints a local Wi-Fi IP upload address. Phone and laptop must be on the same Wi-Fi; use that IP URL when scanning from a phone. If multiple network adapters are present, check the console URL and choose the active Wi-Fi IP.

## Demo flow
- Visitor upload: enter a name, choose up to 8 images (JPG/JPEG, PNG, WEBP; 5 MB each), accept display consent, upload.
- TV: photos rotate at the configured seconds; new uploads appear live.
- Organizer: change duration, hide/show or delete photos, and download QR.

## Security / limitations
- Organizer page is intentionally a local-demo panel and has no authentication. Do not expose this demo server to the internet.
- Public slideshow requires explicit checkbox consent. Photo files are stored locally; default expiry is 30 days.
- File validation uses MIME plus file signature checks. This demo does not re-encode image content; for public deployment add image decoding/re-encoding, rate limiting, authenticated admin, HTTPS, and hardened identity recovery.
- Returning visitor recognition uses a browser-stored visitor ID (same browser/device). Names are not used as unique identifiers, avoiding duplicate-name collisions. Switching devices does not automatically restore identity.
- QR code points to the first non-internal IPv4 address detected; verify it is the active Wi-Fi address when running on laptops with VPNs/virtual adapters.

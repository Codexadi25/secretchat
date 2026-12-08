# SecretChat — local-development MERN MVP

A private one-to-one chat starter using React/Vite, Express, MongoDB, Firebase Authentication,
Firebase Realtime Database, and browser Web Crypto AES-256-GCM.

## Security model (read this first)

- Message bodies are encrypted in the browser before they reach Firebase or Express.
- MongoDB stores encrypted message envelopes only. The server does not possess the chat secret.
- The 36-character chat code is a high-entropy shared secret (A–Z, 0–9), not a substitution cipher.
  A key is derived using PBKDF2-SHA-256 with a per-chat salt and 310,000 iterations.
- AES-GCM provides authenticated encryption. Never reuse a nonce with the same key.
- Admins cannot decrypt archived messages. “User-authorized recovery” is implemented as an
  explicit client-side encrypted export/import flow: a user who knows the chat code can export
  the archive and later import it. There is deliberately no server master key.
- One-time view is best-effort UI privacy, not DRM. Recipients can still screenshot, photograph,
  or copy content. RTDB delivery records are removed after the recipient opens them; MongoDB
  archive records remain encrypted.
- This MVP does not claim Signal Protocol-level forward secrecy, deniability, or audited security.
  For production, use a reviewed Signal Protocol implementation and commission a security review.

Camera, microphone and location are never accessed automatically. They are requested only after
the user presses the corresponding control. Browser permissions may be remembered by the browser;
the app still requires a user action for each capture/share/call.

## Requirements

- Node.js 20+
- MongoDB Community or Atlas connection
- Firebase project with Authentication (Google provider) and Realtime Database enabled

## Setup

### 1. Firebase

1. Create a Firebase project.
2. Enable Authentication → Google.
3. Create a Realtime Database.
4. Add your local origin (usually `http://localhost:5173`) to Authentication → Settings → Authorized domains.
5. Copy the web app config into `client/.env`.
6. Create a service account JSON for the server. Keep it private and never commit it.

Use the included `database.rules.json` as a starting point. The rules allow authenticated clients
to read/write only their own inbox node. The server uses the Admin SDK.

### 2. Server

```bash
cd server
cp .env.example .env
# Set MONGODB_URI, FIREBASE_DATABASE_URL, and GOOGLE_APPLICATION_CREDENTIALS
npm install
npm run dev
```

Place your Firebase service account JSON at `server/serviceAccountKey.json` or set
`GOOGLE_APPLICATION_CREDENTIALS` to its absolute path.

### 3. Client

```bash
cd client
cp .env.example .env
# Fill in VITE_FIREBASE_* and VITE_API_URL
npm install
npm run dev
```

Open http://localhost:5173 in two separate browser profiles and sign in with two Google accounts.
Create a room, securely share its 36-character code out-of-band, then join the same room on the
second account. Do not send the code through the chat it protects.

## Local endpoints

- `GET /api/health`
- `GET /api/profile/me`
- `PUT /api/profile/me`
- `POST /api/rooms` — create room
- `POST /api/rooms/join` — join existing room by room ID and shared code
- `GET /api/rooms` — list current user's rooms
- `POST /api/messages/archive` — persist encrypted envelope
- `GET /api/messages/:roomId/export` — download current user's encrypted archive
- `POST /api/messages/:roomId/import` — import an encrypted archive after client-side recovery

All API routes except health require a Firebase ID token.

## Environment variables

See `server/.env.example` and `client/.env.example`.

## Important implementation notes

- Firebase RTDB is the live transport. The sender archives the ciphertext through Express, then writes
  the encrypted envelope to the recipient's RTDB inbox.
- The receiver removes the RTDB item after opening it and locally decrypting it.
- MongoDB stores encrypted envelope, sender/recipient IDs, room ID, and timestamps. It never stores
  plaintext or the chat code.
- The room ID is not an encryption key. The shared code is the secret.
- Use HTTPS in production. Browser camera/microphone/location APIs require a secure context except localhost.
- Add rate limiting, abuse controls, backups, monitoring, and an audited key exchange before production.


## Building the Android APK (`SecretChatApp`)

1. Place `google-services.json` inside `SecretChatApp/` and ensure `SecretChatApp/.env` is configured.
2. **Cloud APK Build (EAS)**:
   ```powershell
   cd SecretChatApp
   npm install -g eas-cli
   eas login
   npx eas build -p android --profile preview
   ```
   EAS will output a direct download link for the `.apk` file.
3. **Local Android Build** (requires Android Studio & Android SDK):
   ```powershell
   cd SecretChatApp
   npx expo run:android
   ```

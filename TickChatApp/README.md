# TickChat Android — React Native / Expo

A fresh Android client for the supplied `Codexadi25/secretchat` MERN repository. The mobile app is named **TickChat** and uses the same Express API, Firebase project, Firebase Realtime Database paths, room IDs, shared room codes, and encrypted message envelope as the supplied web client.

> This is a development source project, not a prebuilt APK. Configure your Firebase and backend values before running it. The project has not been independently security-audited or tested on your physical device.

## 1. What is included

| Web client feature | TickChat mobile implementation |
|---|---|
| Google sign-in | Google OAuth via Expo Auth Session + Firebase credential |
| Create room / join room | Uses `POST /api/rooms` and `/api/rooms/join` |
| Search users and start direct chat | Uses `GET /api/profile/search` and `POST /api/rooms` |
| 36-character shared chat code | Displays/copies the exact code returned by the server |
| PBKDF2-SHA-256 (310,000 iterations) + AES-256-GCM | Uses `@noble/hashes` and `@noble/ciphers`, preserving web envelope format |
| Encrypted archive | Loads from `/api/messages/:roomId/export`; supports JSON import/export |
| Live delivery | Firebase RTDB `rooms/{roomId}/recent` via backend `/messages/deliver` |
| Online / typing / last seen | RTDB `presence/{roomId}/{uid}` |
| Sent / delivered / seen receipts | RTDB `receipts/{roomId}/{uid}/{messageId}` |
| Reactions and delete for all | RTDB `reactions` and `deletes` paths |
| Delete for me / reply | Local delete-for-me and encrypted reply metadata |
| Emoji input | Native emoji tray |
| Camera/gallery image messages | User-triggered picker; image data is inside the encrypted message envelope |
| GPS location sharing | User-triggered foreground location permission; coordinates are encrypted in the message |
| Voice notes and transcription | Expo AV recording; `/api/messages/transcribe` for Gemini transcription |
| 24-hour image/video stories | Camera/gallery, 60-second picker cap, caption, music search/preview, view and reactions |
| Profile and image posts | `/api/profile/me`, `/api/social/posts` |
| Tic-Tac-Toe | Local two-player game and local score |

### Differences / known limitations

1. **Authentication:** this build implements Google sign-in. The supplied web client also has phone OTP and email-link sign-in; those browser-specific flows have not been ported to the native app. Use Google for this build.
2. **One-time view:** the web source displays a one-time-view label but does not implement an ephemeral message lifecycle. The mobile app does not pretend this exists. Encrypted MongoDB archive records remain stored.
3. **Image compatibility:** mobile images are encrypted in the message payload. The current web client only renders `text` and `voiceNote`, so it will show the fallback `📷 Photo` text rather than rendering the image. The mobile client renders the image.
4. **Story/post storage:** the supplied backend stores `mediaUrl`/`imageUrl` directly in MongoDB. The app therefore sends a data URL. The Express server currently has a 5 MB JSON body limit; the app blocks larger media, so long/high-resolution videos may need a real object-storage upload endpoint.
5. **Voice transcription:** it depends on `GEMINI_API_KEY` being configured in the existing server. Without it, recording/playback still work but transcription will fail with a server error.
6. **Tic-Tac-Toe:** the web source game is local-only; the mobile game is local two-player on one device, not network multiplayer.
7. **Calls:** the current web client requests microphone access but does not implement WebRTC voice/video calls. The mobile app provides voice notes, not live calling.
8. **No admin recovery key:** archive export/import is ciphertext only. A user needs the shared room code to decrypt the archive on a client.

## 2. Requirements

- Node.js 20 LTS or newer
- Android Studio + Android SDK (for local native builds), or Expo EAS account (for cloud APK builds)
- Existing SecretChat backend running and reachable from the phone
- Firebase project used by the web client, with Google Authentication and Realtime Database enabled

## 3. Install

Open a terminal in this `TickChatApp` folder:

```bash
npm install
```

Copy `.env.example` to `.env` and fill in the real values:

```bash
# Windows PowerShell
Copy-Item .env.example .env

# macOS / Linux
cp .env.example .env
```

### Firebase values

Firebase Console → Project settings → General → Your apps → select the **Web app** and copy its `firebaseConfig` values into the `EXPO_PUBLIC_FIREBASE_*` variables.

- `EXPO_PUBLIC_FIREBASE_API_KEY` is the Firebase Web API key (`AIza...`). This fixes `auth/invalid-api-key` when correctly copied.
- Do not use the Firebase Admin service-account JSON as a client config.
- Never put a service-account private key in `.env` or the Android app.

### Google OAuth

In Google Cloud Console, create OAuth client IDs for:

- Android: package name `com.codexadi25.tickchat` and the SHA-1 fingerprint of the Android signing certificate you use.
- Web: a Web application OAuth client ID.

Enable Google as a Firebase Authentication provider. Put the client IDs in `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`.

For local debug builds, get the debug SHA-1 from the Android Gradle signing report after prebuild, or use `keytool` with your debug keystore. For EAS builds, register the EAS Android keystore SHA-1 in the Android OAuth client. If Google login reports `DEVELOPER_ERROR` or `redirect_uri_mismatch`, check package name, SHA-1, and OAuth client IDs.

### Backend URL

- Android emulator: `http://10.0.2.2:4000/api`
- Physical Android phone: `http://YOUR_COMPUTER_LAN_IP:4000/api` (for example `http://192.168.1.20:4000/api`)
- Do not use `localhost` from a physical phone; that points to the phone itself.
- Ensure the phone and computer are on the same network and Windows Firewall allows inbound access to port `4000`.
- Use HTTPS for production. `usesCleartextTraffic` is enabled in this development project to allow local HTTP testing.

## 4. Firebase Realtime Database rules

The supplied repository's `database.rules.json` only defines `inboxes`, while its current web client and this mobile client also read/write `rooms/{roomId}/recent`, `presence`, `receipts`, `reactions`, and `deletes`.

`database.rules.tickchat.json` is a **development compatibility example**. Review it and merge it into Firebase Console → Realtime Database → Rules before testing. It allows authenticated users to read encrypted recent-delivery records and broad authenticated access to reaction/deletion/receipt paths. The existing MongoDB API validates room membership for archive and delivery, but these RTDB rules do not independently prove membership. Do not treat these rules as production-grade authorization; production should mirror room membership into trusted RTDB claims/paths or route all mutations through the authenticated API.

## 5. Run on Android

```bash
npx expo start -c
```

For a physical phone, scan the QR code with Expo Go for basic UI iteration. Google OAuth and native permission/media behavior are best validated with a development/native build:

```bash
npx expo prebuild --platform android
npx expo run:android
```

Open the generated `android` folder in Android Studio if you want to inspect Gradle/native settings.

## 6. Build an APK

### EAS cloud APK

```bash
npx eas-cli login
npx eas-cli build:configure
npx eas-cli build --platform android --profile preview
```
OR
```
npm install -g eas-cli
eas login
eas build:configure
npm run build:apk   

```

The `preview` profile in `eas.json` produces an installable APK. EAS may ask you to create/link an Expo project and configure signing credentials.

### Local APK (Windows)

```powershell
npx expo prebuild --platform android
cd android
.\gradlew.bat assembleDebug
```

Debug APK output:

`android\app\build\outputs\apk\debug\app-debug.apk`

For a signed release APK, configure a release keystore and Gradle signing config before using `assembleRelease`.

## 7. Existing backend API contracts used

The mobile app intentionally uses the API routes found in the uploaded repository:

- `GET /api/profile/me`, `PUT /api/profile/me`, `GET /api/profile/search`
- `GET /api/rooms`, `POST /api/rooms`, `POST /api/rooms/join`, `PATCH /api/rooms/:roomId/handle`
- `POST /api/messages/archive`, `POST /api/messages/deliver`
- `GET /api/messages/:roomId/export`, `POST /api/messages/:roomId/import`
- `POST /api/messages/transcribe`
- `GET /api/social/stories`, `POST /api/social/stories`, `POST /api/social/stories/:id/view`, `POST /api/social/stories/:id/react`
- `GET /api/social/music`, `GET /api/social/posts`, `POST /api/social/posts`

The app uses the existing Firebase RTDB paths `rooms/{roomId}/recent`, `presence`, `receipts`, `reactions`, and `deletes`.

## 8. Important security note from the supplied server source

The uploaded backend's `Room` MongoDB model stores `securityCode` in plaintext, and `GET /api/rooms` returns that code to each room member. Therefore, although message bodies are encrypted before archiving/delivery, this exact backend is **not zero-knowledge against the server/database administrator**. The README statement that the server never possesses the chat secret is inconsistent with the actual `Room` model and `/rooms` route. A future security hardening pass should stop storing/returning the raw room code, design a secure key exchange/recovery mechanism, and review RTDB authorization.

## 9. Troubleshooting

- `auth/invalid-api-key`: copy the Web App `apiKey` exactly to `EXPO_PUBLIC_FIREBASE_API_KEY`; restart with `npx expo start -c`.
- `auth/operation-not-allowed`: enable Google in Firebase Authentication → Sign-in providers.
- `DEVELOPER_ERROR`: verify OAuth Android package name and signing SHA-1.
- Network request failed: use the computer's LAN IP from a real phone, check server is listening on `0.0.0.0`/reachable, and allow port 4000 through the firewall.
- RTDB permission denied: review/merge `database.rules.tickchat.json` with your current rules.
- `413` or `PayloadTooLargeError`: current server JSON limit is 5 MB; choose smaller images/voice notes/stories or implement object storage uploads.
- Room created but sending fails: a room must have two members; share its `@chatroom_id` and have the other person join.

## 10. Suggested testing sequence

1. Configure Firebase and backend URL, then sign in with Google.
2. Open Profile, save a display name and username.
3. On device A, create a room; share its `@chatroom_id` with device B.
4. On device B, join the room. Both clients should see the same 36-character code.
5. Send plain text both ways; verify archive restore by closing/reopening the room.
6. Test reactions, long-press message actions, replies, online status, typing and seen receipts.
7. Test image, voice note, transcription (if Gemini key configured), and location sharing after granting each permission when prompted.
8. Create a story, add a caption/music, view it from the other account, react and check the view count.
9. Export and import the encrypted archive.
10. Build and install the preview APK.

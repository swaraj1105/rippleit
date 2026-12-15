<div align="center">

```
 ██████╗ ██╗  ██╗ ██████╗ ███████╗████████╗██████╗ ██████╗  ██████╗ ██████╗
██╔════╝ ██║  ██║██╔═══██╗██╔════╝╚══██╔══╝██╔══██╗██╔══██╗██╔═══██╗██╔══██╗
██║  ███╗███████║██║   ██║███████╗   ██║   ██║  ██║██████╔╝██║   ██║██████╔╝
██║   ██║██╔══██║██║   ██║╚════██║   ██║   ██║  ██║██╔══██╗██║   ██║██╔═══╝
╚██████╔╝██║  ██║╚██████╔╝███████║   ██║   ██████╔╝██║  ██║╚██████╔╝██║
 ╚═════╝ ╚═╝  ╚═╝ ╚═════╝ ╚══════╝   ╚═╝   ╚═════╝ ╚═╝  ╚═╝ ╚═════╝ ╚═╝
```

### Send files straight from one device to another. No account. No sign-up.

![Next.js](https://img.shields.io/badge/Next.js-App_Router-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![WebRTC](https://img.shields.io/badge/WebRTC-P2P-333333?style=for-the-badge&logo=webrtc&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)

</div>

---

## What is GhostDrop?

GhostDrop is a small web app for sending files from one device to another, for example from your phone to your laptop.

- **No account.** There is no sign-up, email or password. Open the page and use it.
- **Direct transfer.** Files go straight from one browser to the other. They are not uploaded to a server or stored in the cloud.
- **Protected in transit.** The connection between the two devices is encrypted.
- **Simple pairing.** The sender gets a 6-digit code and a QR code. The receiver types the code or scans the QR.

GhostDrop also has a second tab, **Hide Secret Message**, for hiding a short text message inside a picture and reading it back later.

```
 [ SENDER ] ── 6-digit code / QR code ──► [ RECEIVER ]
     │                                         │
     │   connection set-up only (Firebase)     │
     └─────────────────────────────────────────┘
     │                                         │
     └═══ direct encrypted connection (WebRTC) ┘
                the file travels here
```

---

## How to use it

**Sending files**

1. Open the app and tap **Send Files**. You get a 6-digit code in a ring of ripples. **Copy code** copies it, and **Show QR** shows a QR code.
2. Give the code to the other person, or let them scan the QR code.
3. When they connect, drop or choose your files, then tap **Send N files**.

**Receiving files**

1. Open the app and tap **Receive Files**.
2. Type the 6-digit code from the sender, or tap **Scan their QR code**, then tap **Pick up files**.
3. When a file arrives it appears under **Picked up**. Tap **Save** next to it, or tap **Save all** (shown once two or more files have arrived) to save them one after another. Your browser may ask once to allow multiple downloads.

Both devices need to be online at the same time and keep the page open until the transfer is finished. The **About** button in the top bar shows these same steps inside the app.

---

## Features

### Share Files

- **Code or QR pairing.** The receiver can type the code, scan the QR with the camera, or choose a photo of the QR code.
- **Several files at once.** Add as many files as you like, then send them in one go.
- **Big files.** There is no fixed size limit. The sender paces itself so the connection is never flooded. On the receiving side, supported browsers save the incoming file to the device's own storage in small pieces instead of holding it all in memory. Other browsers fall back to memory, where very large files (over about 1 GB) are less reliable. Recent Chrome and Edge handle big files best.
- **Progress bars.** Both devices see a progress bar with the percentage and the size sent or received.
- **Screen stays awake.** While a file is moving, the page asks the device not to go to sleep, which would drop the connection. This works on browsers that support it.
- **Self-closing sessions.** A session ends when either person taps **Close Connection**, refreshes the page, or presses Back. The other device is told. If a device simply disappears, for example the browser is closed, the other one waits 60 seconds and then closes the session. Switching to another app for a while does not end it.
- **Nothing is kept.** Received files live only on the receiving device until they are saved. When the session closes, GhostDrop removes the temporary copies it made on that device.

### Hide Secret Message

- **Hide a Message.** Pick a picture (upload your own or create one with AI), type a message, and download a PNG with the message hidden inside it.
- **Reveal a Message.** Choose a picture made this way to read the hidden message.
- **Keep it a PNG.** Saving as JPEG, or sending the picture through an app that recompresses images, destroys the hidden message.
- **It is not encryption.** The message is scrambled with a fixed key that is in the source code, then hidden in the picture. That keeps it out of casual sight, but anyone who knows to look and has this code can read it.

### AI pictures with automatic backup

When you create a picture with AI, a server route (`/api/generate-image`) asks Pollinations.ai first. If that fails, it tries Hugging Face (only if `HF_API_KEY` is set). If every provider is down, the app makes a plain random-noise picture on the device so the tab keeps working.

---

## Routes

| Route | What it is |
| --- | --- |
| `/` | Landing page |
| `/dashboard/ghost` | The app, with the **Share Files** and **Hide Secret Message** tabs |
| `/dashboard/ghost?action=broadcast` | Opens the app and starts a send session immediately |
| `/dashboard/ghost?action=receive` | Opens the app on the "Got a code?" screen |
| `/dashboard/ghost?tab=hide` | Opens the app on the **Hide Secret Message** tab |
| `/api/generate-image` | `POST { prompt }` returns an image, with provider failover |
| `/api/turn-credentials` | `POST` returns TURN relay credentials from server-only environment variables |

---

## Tech stack

| Layer | Technology | Role |
| --- | --- | --- |
| Framework | Next.js 16 (App Router) | Pages and server routes |
| UI | React 19, Tailwind CSS 4, Framer Motion, Lucide icons | Interface and animation |
| Language | TypeScript | Type safety |
| Design | "Ripple" look: mint, teal and coral tokens in `app/globals.css`, Syne and Figtree fonts via `next/font` | Colours, type and the ripple animation (`components/Ripples.tsx`) |
| Transfer | WebRTC data channels | Direct browser-to-browser delivery |
| Connection set-up | Firebase Realtime Database | Exchanging the offer, answer and network candidates |
| Sign-in | Firebase Anonymous Authentication | Invisible, account-free session |
| Relay | TURN server (Metered by default) | Connects devices on different networks |
| QR codes | `react-qr-code`, `html5-qrcode` | Showing and scanning room codes |
| AI pictures | Pollinations.ai, Hugging Face | Cover image creation |
| Hosting | Vercel (with Vercel Analytics) | Deployment and page-view statistics |

---

## Getting started

### What you need

- **Node.js** 20.9 or later, and **npm**
- A **Firebase project** with *Anonymous Authentication* and *Realtime Database* turned on
- A **TURN server account**, such as [Metered](https://www.metered.ca/), for transfers between different networks (see below)
- *(Optional)* A **Hugging Face API key** for the picture backup

### Install and run

```bash
# 1. Get the code
git clone https://github.com/swaraj1105/ghost-drop.git
cd ghost-drop

# 2. Install dependencies
npm install

# 3. Create .env.local (see the variables below)

# 4. Start the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Firebase setup

1. Create a project in the [Firebase Console](https://console.firebase.google.com/).
2. Turn on **Authentication → Sign-in method → Anonymous**.
3. Create a **Realtime Database**, open its **Rules** tab, and publish these rules:

```json
{
  "rules": {
    // Nothing is readable or writable at the top level, so nobody can list or dump rooms
    ".read": false,
    ".write": false,

    "rooms": {
      "$roomId": {
        // Only signed-in users, and only for 6-digit room codes
        ".read": "auth != null && $roomId.matches(/^[0-9]{6}$/)",
        ".write": "auth != null && $roomId.matches(/^[0-9]{6}$/)",

        // Only the data GhostDrop actually uses, with a size limit
        "offer": {
          ".validate": "newData.hasChildren(['sdp','type']) && newData.child('sdp').isString() && newData.child('sdp').val().length < 50000"
        },
        "answer": {
          ".validate": "newData.hasChildren(['sdp','type']) && newData.child('sdp').isString() && newData.child('sdp').val().length < 50000"
        },
        "callerCandidates": { "$id": { ".validate": "newData.hasChild('candidate')" } },
        "calleeCandidates": { "$id": { ".validate": "newData.hasChild('candidate')" } },
        "$other": { ".validate": false }
      }
    }
  }
}
```

4. Register a web app in the project settings (**Project settings → General → Your apps → Web**). Firebase shows a config object with seven values. Put each one into an environment variable (see [Environment variables](#environment-variables) below). `lib/firebase.ts` reads them, so you never edit that file.

> Firebase web config values are public identifiers, not secrets. They are meant to be sent to the browser, which is why their names start with `NEXT_PUBLIC_`. The rules above are what protect your database. Do not use the default "any signed-in user can read and write everything" rules: Firebase will warn you that they are insecure.
>
> As an extra layer, open **Google Cloud Console → APIs & Services → Credentials**, click your Firebase browser key, and under **Application restrictions** choose **Websites**. Add your own domain (and `localhost` while developing) so the key only works from your site.

### TURN setup (needed across different networks)

Two devices on the same Wi-Fi can usually connect directly. Two devices on **different networks**, for example a phone on mobile data and a laptop on home Wi-Fi, often cannot, because mobile carriers and many routers block direct connections. They need a **TURN relay**, so treat this as required for transfers between networks.

1. Create a free account at [Metered](https://www.metered.ca/), open **TURN Server** in the dashboard, and click **Add Credential** to generate a **username** and **password**.
2. Add them as the **server-only** environment variables below (`TURN_USERNAME` and `TURN_PASSWORD`), locally in `.env.local` and on Vercel under **Settings → Environment Variables**, then **redeploy**.
3. When the page loads, the browser sends a `POST` request to `/api/turn-credentials`. The server reads `TURN_USERNAME` and `TURN_PASSWORD` from its environment variables and returns the relay configuration (cached in the browser for up to 30 minutes). Because the credentials stay on the server and are never prefixed with `NEXT_PUBLIC_`, they are not bundled into your public frontend JavaScript.
4. The relay hostnames are set in [`app/api/turn-credentials/route.ts`](app/api/turn-credentials/route.ts) (defaulting to `global.relay.metered.ca`, or configurable via `METERED_RELAY_HOST`). To use another provider, change them there.

Data sent through the relay stays encrypted between the two browsers. Metered's free plan includes 0.5 GB of relay traffic per month. Relay traffic is only used when a direct connection is not possible. Check your usage in the Metered dashboard.

If the credential request fails, GhostDrop falls back to STUN only: devices on the same network still connect, but devices on different networks probably will not.

To check that it works, open the browser console on one device and start a transfer. `ICE candidate found: relay` means the TURN server is working. A line like `ICE server problem: ... 701` means a server could not be reached, and `401` means the credentials are wrong.

> The route limits requests per IP (10 per minute) and only answers calls from the site's own pages. Because the credentials are still sent to the browser at runtime, set a usage cap or alert in the Metered dashboard and rotate the credential if usage ever looks unusual.

---

## Environment variables

Create a `.env.local` file in the project root (it is not in the repository, so you create it yourself):

```env
# Firebase web config: copy the seven values from Firebase → Project settings → Your apps
NEXT_PUBLIC_FIREBASE_API_KEY=your_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_DATABASE_URL=https://your-project-default-rtdb.firebaseio.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your-project
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
NEXT_PUBLIC_FIREBASE_APP_ID=your_app_id

# Hugging Face (picture backup provider)
HF_API_KEY=your_huggingface_api_key

# TURN relay (needed for transfers between different networks)
TURN_USERNAME=your_metered_turn_username
TURN_PASSWORD=your_metered_turn_password
```

| Variable | Where it is used | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Browser (public) | Firebase web config. Required: without all seven Firebase values the app cannot start. |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Browser (public) | Firebase web config. |
| `NEXT_PUBLIC_FIREBASE_DATABASE_URL` | Browser (public) | Firebase web config. Points at your Realtime Database. |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Browser (public) | Firebase web config. |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Browser (public) | Firebase web config. |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Browser (public) | Firebase web config. |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Browser (public) | Firebase web config. |
| `HF_API_KEY` | Server only | Authenticates the Hugging Face backup request. If unset, that step is skipped. |
| `TURN_USERNAME` | Server only | Your Metered TURN credential username. If missing, devices on different networks will probably fail to connect. |
| `TURN_PASSWORD` | Server only | Your Metered TURN credential password. Never expose it to the browser. |
| `METERED_RELAY_HOST` | Server only | Optional. Defaults to `global.relay.metered.ca`. On the free plan you may need `standard.relay.metered.ca`. |

**On Vercel:** add them under **Project → Settings → Environment Variables**, tick **Production** and **Preview** (and **Development** if you use `vercel dev`), then **redeploy**. Vercel only reads variables when it builds, so a change does nothing until the next deployment. This matters most for the `NEXT_PUBLIC_` values, which are written into the site's JavaScript at build time.

> **Never commit `.env.local`.** It is already in `.gitignore`, which also ignores every `.env*` file. Only the `NEXT_PUBLIC_FIREBASE_*` values are meant to reach the browser. `HF_API_KEY`, `TURN_USERNAME` and `TURN_PASSWORD` are secrets: keep them on the server and never start their names with `NEXT_PUBLIC_`.

---

## Privacy and security notes

Read these before trusting GhostDrop with anything sensitive.

- **Files are encrypted in transit and never stored on a server.** WebRTC data channels are encrypted between the two browsers. If a TURN relay is used, it only forwards the encrypted traffic.
- **The connection set-up is visible to Firebase.** The room code and the technical connection details, including network addresses, are held in Firebase while a room is open and deleted when it closes. Rooms left behind without a clean disconnect are cleared out lazily: a room nobody joined counts as abandoned after 1 hour and a joined one after 12 hours, and it is removed the next time its code is picked or someone tries to join it. There is no scheduled sweep.
- **Room codes are short, not secret.** They are 6 digits. The database rules stop people from listing rooms, but anyone who guesses a code while that room is open can try to join it. Share codes only with the person you are sending to.
- **Vercel Analytics is on.** The hosted site records anonymous page-view statistics through Vercel Analytics. Remove it from `app/layout.tsx` if you do not want that.
- **Hide Secret Message is obfuscation, not encryption.** See above.

---

## Roadmap

- [x] Direct device-to-device transfer with no cloud storage
- [x] Sessions that close themselves
- [x] Large file support with progress bars
- [x] Plain-language interface with an About guide
- [x] Locked-down database rules
- [ ] Per-room ownership rules, so only the two people in a room can use it
- [x] Clean-up of abandoned rooms (lazy, see Privacy and security notes)
- [x] Ripple redesign with accessible, mobile-friendly screens
- [ ] Resume a transfer after a short connection drop

---

## Contributing

Issues and pull requests are welcome. Fork the repo, create a branch, and open a pull request with a clear description of the change.

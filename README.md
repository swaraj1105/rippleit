<div align="center">

```
██████╗ ██╗██████╗ ██████╗ ██╗     ███████╗██╗████████╗
██╔══██╗██║██╔══██╗██╔══██╗██║     ██╔════╝██║╚══██╔══╝
██████╔╝██║██████╔╝██████╔╝██║     █████╗  ██║   ██║   
██╔══██╗██║██╔═══╝ ██╔═══╝ ██║     ██╔══╝  ██║   ██║   
██║  ██║██║██║     ██║     ███████╗███████╗██║   ██║   
╚═╝  ╚═╝╚═╝╚═╝     ╚═╝     ╚══════╝╚══════╝╚═╝   ╚═╝   
                                                       
```


### Share files with a whole room. Encrypted in your browser, each file deleted when its timer ends.

![Next.js](https://img.shields.io/badge/Next.js-App_Router-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)

</div>

---

## What is RippleIt?

RippleIt is a one-to-many file sharing app. Someone opens a room and shares its link. Everyone who joins can add files and download the files others added. Whoever adds a file picks how long it stays (5, 10 or 15 minutes), and it is deleted when that time is up. The room stays open for a day, or until its owner ends it.

**Features**

- No account or sign-up.
- Join a room by link or by code.
- Files are encrypted in the browser before upload, so the storage provider only holds scrambled data.
- Large files are uploaded in parts with retries, so a dropped connection does not restart the whole file.
- Free to run: Vercel Blob for files and Firebase Realtime Database for room state.

For a direct transfer between two devices with nothing stored, use [GhostDrop](https://github.com/swaraj1105/ghost-drop). RippleIt links to it from the dashboard.

---

## How it works

- Your browser makes a random key for the room. The key travels in the part of the link after `#`, and browsers never send that part to a server, so the server never sees it.
- Each file is encrypted in the browser in 1 MiB chunks (AES-256-GCM) before it is uploaded. Vercel Blob only ever stores scrambled bytes.
- Room state (which files exist and their timers) lives in Firebase Realtime Database. Every write goes through the server routes in `app/api`.
- A daily job (`vercel.json`) deletes files and rooms that have expired.

## Limits

RippleIt is built to run on free plans, so the limits come from them:

- A room lasts 24 hours and holds up to 100 files.
- One file can be up to 4 GB, but the free monthly download allowance (10 GB on Vercel Blob Hobby) usually caps it lower. Each upload is counted as 5 downloads, and uploads stop at 80% of the allowance, so by default a single file over about 1.6 GB is refused. You can change the 5 with `STASH_ASSUMED_RECEIVERS`.
- Vercel Blob Hobby also allows 2,000 operations a month, and every part of a large upload is one operation. Parts are 32 MB on computers and 8 MB on phones.
- The allowances are shared by everyone using your deployment, for the whole month.

## What has been tested

Unit tests cover the encryption, the room rules, the timers and the monthly meters (`npm test`). Not tested yet: uploads to a real Vercel Blob store at the largest sizes, and Safari and iOS.

---

## Run it locally

You need Node.js 20 or newer and a Firebase project with **Anonymous** sign-in and a **Realtime Database**.

```bash
git clone https://github.com/swaraj1105/rippleit.git
cd rippleit
npm install
npm run dev
```

Copy `.env.example` to `.env.local` and fill it in. The seven `NEXT_PUBLIC_FIREBASE_*` values come from Firebase (**Project settings → General → Your apps → Web**) and are public identifiers, not secrets. The rest are server-only secrets:

| Variable | Where to get it |
| --- | --- |
| `FIREBASE_SERVICE_ACCOUNT` | Firebase → Project settings → Service accounts → Generate new private key. Paste the whole JSON. |
| `BLOB_READ_WRITE_TOKEN` | Vercel → your project → Storage → the Blob store (a **Public** store, connected with the read-write token option). |
| `CRON_SECRET` | Any long random string. Vercel sends it to the daily cleanup job (`vercel.json`). |
| `STASH_ASSUMED_RECEIVERS` | Optional. Downloads assumed per upload when counting the monthly allowance. Default 5. |

Publish the rules in `database.rules.json` in the Firebase console (**Realtime Database → Rules**). Browsers can only read a room whose id they know. Every write goes through the server routes in `app/api`.

Never commit `.env.local` or the service account JSON. Run the tests with `npm test`.

---

## Contributing

Issues and pull requests are welcome. Fork the repo, create a branch, and open a pull request with a clear description of the change.

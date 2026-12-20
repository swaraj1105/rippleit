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

> **Status: in progress.** The landing page and dashboard shell are done. Rooms, uploads and the countdown are being built, so the dashboard shows a placeholder for now.

Planned:

- No account or sign-up.
- Join a room by link or by code.
- Files encrypted in the browser before upload, so the storage provider only holds scrambled data.
- Free to run: Vercel Blob for files and Firebase Realtime Database for room state.

For a direct transfer between two devices with nothing stored, use [GhostDrop](https://github.com/swaraj1105/ghost-drop). RippleIt links to it from the dashboard.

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

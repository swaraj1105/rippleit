<div align="center">

```
██████╗ ██╗██████╗ ██████╗ ██╗     ███████╗██╗████████╗
██╔══██╗██║██╔══██╗██╔══██╗██║     ██╔════╝██║╚══██╔══╝
██████╔╝██║██████╔╝██████╔╝██║     █████╗  ██║   ██║   
██╔══██╗██║██╔═══╝ ██╔═══╝ ██║     ██╔══╝  ██║   ██║   
██║  ██║██║██║     ██║     ███████╗███████╗██║   ██║   
╚═╝  ╚═╝╚═╝╚═╝     ╚═╝     ╚══════╝╚══════╝╚═╝   ╚═╝   
                                                       
```


### Share files with a whole room. Encrypted in your browser, deleted when the timer ends.

![Next.js](https://img.shields.io/badge/Next.js-App_Router-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)

</div>

---

## What is RippleIt?

RippleIt is a one-to-many file sharing app. Someone opens a room and shares its link. Everyone who joins can add files and download the files others added. When the timer ends (15 minutes at most), the files are deleted.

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

Create `.env.local` with the seven web-app values from Firebase (**Project settings → General → Your apps → Web**):

```env
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_DATABASE_URL=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
```

These values are public identifiers, not secrets. Database rules for rooms will be added with the room feature. Never commit `.env.local`.

---

## Contributing

Issues and pull requests are welcome. Fork the repo, create a branch, and open a pull request with a clear description of the change.

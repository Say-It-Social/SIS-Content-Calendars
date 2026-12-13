# Say It Social hub (new app)

The rebuilt content calendar hub: Vite, React and TypeScript on Firebase. It is served at `/app/`
next to the existing pages until switch-over, so the old pages keep working while each phase lands.

## Run it on your computer

```
cd app
npm install
npm run dev
```

Then open http://localhost:5173/app/. It reads and writes the live Firebase project.

## How it is deployed

Vercel runs `node app/scripts/assemble.mjs` (see `vercel.json`): it builds this app and copies the
old pages alongside it into `site/`. Every branch gets a Vercel preview link.

## Sign-in and access

Google sign-in is **switched off until the last phase**, as agreed on 13 Dec 2026. Until then the
app opens for anyone with the address, like today's hub, and people pick their name under
"Working as" so changes are recorded against it. The steps to switch it on are in `src/config.ts`.

Once it is on:
- Team members sign in with Google. Only people on the Team and access page get in.
- Roles: Admin (everything, including people and client links), Team member (create and edit work
  for every client) and Viewer (read only). Leads are visible to admins and people given leads access.
- On a fresh project with no setup record, the first person to sign in can become admin, once.

## Database rules

`firestore.rules` holds the target rules. They are **not deployed yet**: the old pages save without
signing in, so these rules go live at switch-over (Phase 4). Test them with the Firestore emulator
(needs Java):

```
cd rules-tests
npm install
npm test
```

## Client list

`src/data/seedClients.ts` is generated from the list in `index.html` by `node scripts/build-seed.mjs`.
An admin loads it into the `clients` collection from the Clients page after checking it.

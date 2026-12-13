# Say It Social hub (new app)

The rebuilt content calendar hub: Vite, React and TypeScript on Firebase. It is served at `/app/`
next to the existing pages until switch-over, so the old pages keep working while each phase lands.

## Run it on your computer

```
cd app
npm install
npm run dev
```

Then open http://localhost:5173/app/. Sign-in uses the live Firebase project, so `localhost` must be
in Firebase Authentication's authorised domains (it is by default).

## How it is deployed

Vercel runs `node app/scripts/assemble.mjs` (see `vercel.json`): it builds this app and copies the
old pages alongside it into `site/`. Every branch gets a Vercel preview link.

## Sign-in and access

- Team members sign in with Google. Only people on the Team and access page get in.
- Roles: Admin (everything, including people and client links), Team member (create and edit work
  for every client) and Viewer (read only). Leads are visible to admins and people given leads access.
- The first person to sign in on a fresh project sees "Become the first admin". That works once.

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

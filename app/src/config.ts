/**
 * Google sign-in stays off until switch-over (the last phase), as agreed on 13 Dec 2026.
 * While it is off the app opens for anyone with the address, like today's hub, and people
 * pick who they are so changes are still recorded against a name.
 * Vercel preview builds (test versions) always ask for sign-in; see vite.config.ts.
 * To turn sign-in on: enable Google in Firebase Authentication and add the site's domain there,
 * make sure at least one admin is on the Team and access list, create the config/setup record
 * (so nobody new can claim admin), set VITE_REQUIRE_SIGNIN=true in Vercel, and deploy firestore.rules.
 */
export const SIGN_IN_REQUIRED = import.meta.env.VITE_REQUIRE_SIGNIN === 'true';

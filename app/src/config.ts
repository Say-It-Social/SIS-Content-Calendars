/**
 * Google sign-in stays off until switch-over (the last phase), as agreed on 13 Dec 2026.
 * While it is off the app opens for anyone with the address, like today's hub, and people
 * pick who they are so changes are still recorded against a name.
 * Vercel test versions (preview addresses ending -say-it-socials-projects.vercel.app) always ask for sign-in.
 * To turn sign-in on: enable Google in Firebase Authentication and add the site's domain there,
 * make sure at least one admin is on the Team and access list, create the config/setup record
 * (so nobody new can claim admin), set VITE_REQUIRE_SIGNIN=true in Vercel, and deploy firestore.rules.
 */
/** True on a Vercel test version (preview address), never on the live addresses. */
export const IS_TEST_VERSION = typeof location !== 'undefined' && /-say-it-socials-projects\.vercel\.app$/.test(location.hostname);
/** On since switch-over (21 Dec 2026). Setting VITE_REQUIRE_SIGNIN=false in Vercel turns it off again. */
export const SIGN_IN_REQUIRED = import.meta.env.VITE_REQUIRE_SIGNIN !== 'false' || IS_TEST_VERSION;

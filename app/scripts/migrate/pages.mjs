// One entry per old calendar page. `legacy` is the campaign ID the old page saved statuses under;
// pages that never saved statuses have none, and their posts start as Planning.
export const PAGES = [
  { file: 'atharva-radiology/sep-2026.html', id: 'atharva-sep-2026', platforms: ['instagram', 'facebook'], legacy: true, client: 'atharva-radiology', title: 'September 2026 — Launch Calendar', type: 'launch', month: '2026-09' },
  { file: 'bsfc-bopal/july-2025.html', id: 'bsfc-bopal-july-2025', legacy: true, client: 'bsfc-bopal', title: 'July 2025 — Brand Building', type: 'monthly', month: '2025-07' },
  { file: 'bsfc-bopal/may-calendar.html', splitStories: true, id: 'bsfc-bopal-may-calendar', legacy: true, client: 'bsfc-bopal', title: 'May Vacation Calendar', type: 'monthly', month: '2025-05' },
  { file: 'bsfc-thaltej/july-2025.html', id: 'bsfc-thaltej-july-2025', legacy: true, client: 'bsfc-thaltej', title: 'July 2025 — Brand Building', type: 'monthly', month: '2025-07' },
  { file: 'bsfc-thaltej/may-vacation.html', splitStories: true, id: 'bsfc-thaltej-may-vacation', legacy: true, client: 'bsfc-thaltej', title: 'May Vacation Calendar', type: 'monthly', month: '2025-05' },
  { file: 'bsfc-thaltej/phase2.html', id: 'bsfc-thaltej-phase2', legacy: false, client: 'bsfc-thaltej', title: 'Phase 2 — Build Trust', type: 'phase' },
  { file: 'green-sapio/april-calendar.html', id: 'green-sapio-april-calendar', legacy: false, client: 'green-sapio', title: 'April — Launch Month', type: 'launch', month: '2026-04' },
  { file: 'green-sapio/may-calendar.html', id: 'green-sapio-may-calendar', legacy: true, client: 'green-sapio', title: 'May — Full Content Brief', type: 'monthly', month: '2026-05' },
  { file: 'green-sapio/july-2025.html', id: 'green-sapio-july-2025', legacy: true, client: 'green-sapio', title: 'July — Month 3 · Product Launch', type: 'launch', month: '2025-07',
    // This page's status buttons count 0 to 4, with Scheduled before Posted.
    codes: { s0: 'planning', s1: 'in-design', s2: 'approved', s3: 'approved', s4: 'posted' } },
  { file: 'maison-mini/august-2026.html', id: 'maison-mini-aug', platforms: ['instagram', 'facebook'], legacy: true, client: 'maison-mini', title: 'August 2026 Calendar', type: 'monthly', month: '2026-08' },
  { file: 'rcsl/month1.html', id: 'rcsl-month1', legacy: true, client: 'rcsl', title: 'Month 1 — Foundation Phase', type: 'monthly' },
  { file: 'rcsl/alpitgor.html', id: 'rcsl-alpitgor-m1', platforms: ['linkedin'], legacy: false, client: 'rcsl', person: 'Alpit Gor', title: 'Alpit Gor — LinkedIn Months 1–3', type: 'monthly' },
  { file: 'rcsl/jashgor.html', id: 'rcsl-jashgor-m1', platforms: ['linkedin'], legacy: true, client: 'rcsl', person: 'Jash Gor', title: 'Jash Gor — LinkedIn Months 1–3', type: 'monthly' },
  { file: 'rcsl/omgor.html', id: 'rcsl-omgor-m1', platforms: ['linkedin'], legacy: true, client: 'rcsl', person: 'Om Gor', title: 'Om Gor — LinkedIn Month 1', type: 'monthly' },
  { file: 'rcsl/nehalkargatia.html', id: 'rcsl-nehalkargatia-m1', platforms: ['linkedin'], legacy: false, client: 'rcsl', person: 'Nehal Kargatia', title: 'Nehal Kargatia — LinkedIn Months 1–3', type: 'monthly' },
  { file: 'sayitsocial/may-calendar.html', id: 'say-it-social-apr-may-2026', legacy: true, client: 'say-it-social', title: 'Apr / May Calendar', type: 'monthly', month: '2025-04' },
  { file: 'sciro-nutrition/launch-month.html', id: 'sciro-launch-m1', platforms: ['instagram', 'facebook'], legacy: true, client: 'sciro-nutrition', title: 'Launch Month Calendar', type: 'launch' },
  { file: 'shiva-optics/july-2025.html', id: 'shiva-optics-july-2025', platforms: ['instagram', 'facebook'], legacy: true, client: 'shiva-optics', title: 'Jul 2025 — Customer Strategy', type: 'monthly', month: '2025-06' },
  { file: 'shiva-optics/june-2026.html', id: 'shiva-optics-june-2026', platforms: ['instagram', 'facebook'], legacy: true, client: 'shiva-optics', title: 'June 2026 Content Tracker', type: 'monthly', month: '2026-06' },
  { file: 'vcsl/month1.html', id: 'vcsl-month1', legacy: true, client: 'vcsl', title: 'Month 1 — Foundation Phase', type: 'monthly' },
];

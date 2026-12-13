# Inventory Tracker — trial privacy review

13 December 2026. Preliminary source review; not a compliance certification or a complete live audit.

## Evidence inspected

- `master-login.js`: Supabase persistent sessions and refresh; browser storage details require runtime verification.
- `index.html`: external CDN libraries for authentication, QR, charts and document processing; no explicit advertising script in this entry point.
- `app-loader.js`: inventory item metadata includes created_by; identify whether operator identifiers and stock history are personal data in practice.

Repository code search returned no matches even for known localStorage usage, so it is not reliable evidence of absence. Hosting-injected scripts, cookies, browser storage lifetimes, server logs and database policies have not been tested.

## Draft user-facing information (not approved for publication)

This application is being trialled as an internal workplace tool. Work email addresses are used for sign-in. Depending on the functions used, operational records may identify staff or other authorised users. Browser storage supports sign-in and application functionality. Relevant hosting, authentication and software services support operation. Contact the organisation's existing HR or privacy contact for questions about personal information and exercising data protection rights. On shared equipment follow the approved sign-out procedure.

## Remaining technical checks

- Inspect real signed-out and signed-in browser cookies, local/session storage, IndexedDB, service worker caches and network requests. Record purpose, provider, lifetime and applicable PECR exemption; remove unnecessary tracking or implement consent where required.
- Inventory personal data fields, logs, exports and processors; verify server-side access boundaries using synthetic accounts, sign-out and shared-device behaviour. Never collect production staff data for this review.
- Confirm controller/contact, purposes and lawful bases, recipients, transfers, retention and applicable rights with the organisation's existing policies. Confirm authorised trial use of real data; use synthetic records otherwise.
- Finalise an accurate privacy and cookie notice, link before login and in the app, and run relevant tests before publication. Do not change authentication, delete historical records or add consent gates merely because this review exists.

## Remediation and historical data check — 13 December 2026

PR #9 (v8.7.25) merged at 1e836759f40e53a42c5154b45001751e04de3a29; regression and locked-dependency audit passed, and Pages deployment run 49116489873 succeeded. Shared database migration 20261213143124 ignores optional legacy user-agent input while preserving push registration access checks and function grants. Aggregate-only review found one remaining historical nonempty optional user-agent value. Table RLS is enabled; the only authenticated policy is site-scoped self SELECT, with no direct client write policy. No individual data was retrieved or deleted. Independent live HTTP check unavailable from this session; authenticated browser verification and organisational retention/notice confirmation remain outstanding.

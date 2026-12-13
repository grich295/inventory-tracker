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

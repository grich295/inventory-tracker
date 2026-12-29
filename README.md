## v8.7.39 · Add stock when an order is open

Tapping **Add** for an item with an open order (on order or part received) first shows **This item is on order**, with a **Receive this delivery** button for each order. **Not from an order: add stock** carries on to Add as before. Requests that are not yet ordered do not trigger it. No database change. Test: `tests/on-order-add.test.cjs`.

## v8.7.38 · Sign-out clears saved data

Signing out removes the offline copy of stock and staff details. Stock actions waiting to send are kept, with a warning. The service worker no longer stores database, login or function replies, and the new cache name drops earlier ones. No database change. Test: `tests/sign-out.test.cjs`.

## v8.7.37 · Tick items for labels

Managers and admins get a tick box beside each stock item. **Labels file** then holds only the ticked items (ticks stay while searching); with none ticked it holds what is on screen. No database change. Test: `tests/tick-items.test.cjs`.

## v8.7.36 · Newly added items

Stock has a date filter: added today, in the last 7 days or 30 days. Use it before **Labels file** to label new items only. No database change. Test: `tests/added-filter.test.cjs`.

## v8.7.35 · Labels file

Stock → **Labels file** (managers and admins) downloads a CSV (Name, Item code, Location, Bin, QR value) for the items currently shown, for import into a label printer app. No database change. Test: `tests/labels-file.test.cjs`.

## v8.7.34 · Set missing locations

Stock → **No location** (managers and admins) lists active items with no stock held anywhere and no default storage, with location and bin pickers and Save on each. It sets default storage only; no stock moves. No database change. Test: `tests/no-location.test.cjs`.

## v8.7.33 · Tidier orders and phone alerts

Orders → Suggested lists only items with a suggestion or a request; **Show all items** brings back the rest. Phone alert settings moved from Help to an **Alerts** button in the header. No database change.

## v8.7.32 · Set missing minimum quantities

Stock → **No minimum set** (managers and admins) lists active items with no reorder level, with a number box and Save on each. A typed number survives a background refresh. No database change. Test: `tests/no-minimum.test.cjs`.

## v8.7.31 · Order suggestions and usage graph

Suggested Orders now also include items at or below their reorder level (enough whole units to get above it, after On Order). The order quantity is beside the item name. The 12-month graph draws the item highlighted and selected above it. No database change. Test: `tests/order-suggestions.test.cjs`.

## v8.7.30 · Offline queue no longer blocks

A rejected offline action now holds back only later actions for the same item; other items still sync. Review shows the reason and a **Remove this action** button (online only). Actions saved while a sync is running are kept. The rejection message and alert are no longer cleared by the reload that follows a sync. No database change. Test: `tests/offline-queue.test.cjs`.

## 19 December 2026 · v8.7.29 candidate · Supabase query efficiency

Coalesce initial sign-in and repeat same-account auth events; after the existing stocktake scheduling RPC, reload only its three tables. Route realtime events to known dependent collections; profile/access changes remain full reads. Queue changes during scanning or modal entry, serialize refreshes, reject cross-account responses and reconnect even when there are no pending offline actions. Read-only paint-size and variant display reuses the loaded account data; save and verification paths retain server reads. No changes to notification timing, stock writes, audit history, permissions or Safety Bridge records. Targeted synthetic and existing security checks are required; live query savings and device acceptance remain unmeasured.

## 12 December 2026 · v8.7.24 candidate · Security and System Health

Administrator-only core security check history and explicitly opted-in phone alerts. Shared database backend is deployed and verified; 45 isolated PostgreSQL checks passed. Native regression CI #16 passed including the actual sender-entrypoint mock runtime. Existing Inventory notification sender v10 matches the tested files and retains the existing hourly schedule and stock notifications. No new subscription, device polling or automatic phone enrolment. Provider acceptance is not proof of phone receipt; signed-in app and handset verification remain open. Shared database migrations are maintained in the Energy repository.

## 25 October 2026 — coloured home-screen icon

Added blue stock box icons in SVG and 48/180/192/512px PNG. Browser favicon, Apple touch icon and manifest icons use the same artwork, with an opaque mask-safe background. Open the live site online, remove only the old home-screen shortcut, then add it again from the browser menu; launcher caching can retain the previous grey letter. Existing login, data, service-worker and monitoring behaviour are unchanged. A shortcut may still carry the browser badge. Physical Samsung/iPhone acceptance remains separate from hosted-file verification.

# Inventory Tracker

Current production build: **v8.7.17 CLEAN**

## Active runtime

- index.html
- styles.css
- config.js
- app-loader.js
- app.js
- safe-boot.js
- master-login.js
- sw.js
- manifest.webmanifest
- icon.svg
- version.json

## Current design

- Supabase provides shared inventory data and authentication.
- GitHub Pages serves the PWA.
- Day-to-day screens load the latest 420 days of transactions.
- Reports, History and Legacy Review load the complete transaction history only when opened.
- Offline stock mode keeps recent stock data on the device and can queue Add, Use, Move and Adjust actions.
- QR scanning uses the phone camera with multiple decoding fallbacks.
- Stocktake completion is atomic on the server. If live stock changes while a count is in progress, the task refreshes instead of overwriting that movement.
- Admin backup still exports the full database tables.

## Database migration

Database migrations under `supabase/migrations/` are already applied to the live project. v8.7.5 adds site-safe RLS, SECURITY DEFINER hardening, Inventory indexes, an hourly integrity watchdog, and Web Push infrastructure.

The deployed alert function source is stored at:

`supabase/functions/inventory-alerts/index.ts`

Phone alerts are opt-in per device from Help. The server checks hourly and can notify while the PWA is closed for low stock, overdue orders, overdue stocktakes, watchdog issues and sync failures.

## Source layout

The current invite/admin user-management function source is stored at:

supabase/functions/invite-user/index.ts

Old versioned loaders, disabled frontend decorators and unrelated historical files were removed from the current branch during the cleanup. Git history remains the archive.

## PWA cache rule

Inventory cache names begin with inventory-tracker-. The Inventory service worker must only remove Inventory caches so it cannot clear caches belonging to the other tracker apps.

## v8.7.5 access hardening

Inventory demo mode and its RPC are removed. The seven anonymously callable privileged functions were reviewed: anonymous grants were revoked, the trigger helper cannot be called by app roles, and legacy Energy imports require the selected authorised site. citext is in the extensions schema; case-insensitive username comparison was verified.

## v8.7.5 role and policy review

Reviewed all 43 signed-in SECURITY DEFINER functions. Two trigger functions no longer allow direct authenticated calls. Active profile and app membership are required for site resolution; disabled modules cannot use site-only fallback. Inventory admin/manager helpers use the selected-site role override then module role. Privileged Inventory operations check active accounts and app/site access; stock operations reject viewers. Risk assessments are restricted to Inventory admins and selected-site items.

Consolidated policies on 11 tables, retaining separate read and write permissions and combining site checks with role checks. Added 40 FK indexes reported by Supabase; retained existing unused indexes pending workload evidence.

Validation: database-role tests for Admin, Manager, User and simulated Viewer; unconfigured and disabled-module accounts denied; User admin action denied; invalid item denied; authorised User stock ADD verified in a transaction and rolled back. Advisor reports now retain only intentional authenticated-definer notices, unused indexes and disabled leaked-password protection. No enabled push subscriptions are registered, so phone delivery is unverified.

## v8.7.5 low-stock notifications

Low-stock candidate state stores the sorted item-ID list, including an empty list after all items recover. The alert worker notifies only when a current ID was absent from the previously observed list. Restocking updates the observed state silently, allowing later re-entry to alert. Quantity/threshold changes while an item remains low and elapsed time do not notify. Each new notification includes the current low-stock names. Existing subscriptions were baselined without resending. Other alert categories retain their existing rules.

Validated unchanged lists, additions, removals, empty lists, re-entry, legacy-hash conversion and the live subscription baseline.


## v8.7.6 — Find item by photo

Home and Items offer Find item by photo. Take/select an image, crop around the object, then view up to six closest photo suggestions with their current stock locations. Tap a suggestion to open the normal item record. Only active, accessible items with saved photos participate. Items without stock remain searchable and show no stock location where appropriate.

Matching uses deterministic colour histograms, contrast layouts (including quarter-turn rotations) and edge directions. No trained model or AI service. It is an approximate shortlist, especially weak for plain parts, different viewpoints/backgrounds and similar packaging; it does not read labels or identify models. The query image is processed in memory, never uploaded. Existing private reference photos download on first search; descriptors are reused only in the signed-in session. Cancellation/account changes discard stale work. No stock quantities or locations are written by matching.

Validation: JavaScript syntax checks and node tests/photo-match.test.cjs covering ranking, uniform-image numeric stability, active/photo eligibility, session cache and account-change cancellation. Physical iPhone/Android camera/crop and representative real-stock matching remain acceptance checks. No database migration required.

## v8.7.15 — phone alert preferences

Help → Phone alerts includes a master device on/off control, individual category switches and a phone-display test. Individual preferences are stored in `inventory_push_subscriptions`, authorised by the user and current Inventory site, and enforced server-side before delivery. An OFF command checks server deletion before reporting success. Low stock only notifies for newly-low products; while a category is muted, the current list is silently baselined. The test checks local phone display rather than scheduled delivery. The server-side sender is `inventory-alerts` v3.

## v8.7.16 — Requests before supplier orders

- Suggested Orders / individual items: **Request item** records REQUESTED, with notes, optional supplier, quantity and requester/date.
- New **Requested** tab: edit, cancel or **Confirm ordered**. Confirm requires supplier and records the actual supplier order date, order reference, expected delivery and ordered-by user.
- The original request date and requester remain on the record after confirming.
- OPEN and PART_RECEIVED only count as On Order and can receive deliveries. REQUESTED stays outside delivered stock, low-stock forecast supply, and overdue order alerts.
- Requested quantities appear separately in dashboard, individual item details, suggested-order table and CSV/Excel exports.
- Existing historical orders are preserved; database transition checked in a rollback-only test.

## v8.7.17 — optional requests and visible dates

- **Mark ordered** is an independent action and never requires a request first. **Request item** is optional. An existing request does not block a separate direct order; the form warns about potential duplicates.
- All authorised Inventory users, including staff/User view, see badges and dates for outstanding Requested and On Order statuses in item rows, search and QR-opened item records.
- Opening an item shows quantities, supplier, requester/request date, orderer/order date, expected delivery date, PO reference and notes. Converted requests retain both request and order dates; direct orders only show the order date.
- Managers/admins may specify or edit actual request and order dates. Date fields default to today and keep existing timestamps when untouched. Receiving deliveries still only accepts actual orders, not requests.
- Existing RLS protects writes; ordinary users only see status/details and are not given order editing controls.

## v8.7.18 — requested stage visibility

- **Requested** is the action label for an admin/manager recording that a purchase request/PO has been raised, not a request from an ordinary user. Confirmation button reads **Confirm requested**.
- **Requested** and **On Order** render as separate quantity/date badges on every item row (including staff-facing lists), even when an item has multiple orders. This prevents a REQUESTED row being hidden by ordered rows.
- Opening an item continues to show the full requested/ordered dates, suppliers, names and notes. Requests count separately from actual ordered stock; no existing records are reclassified.
- Service-worker and file-version cache values updated to reload changed screens.

## v8.7.19 — Request edit/save reliability

- The **Save request** edit form shows validation errors and Supabase permission/data errors directly in the form instead of behind the modal. Button stays usable for retry when save fails.
- Save confirms the updated request values returned by the database. A separate data-reload failure no longer incorrectly claims the save failed.
- A live/synthetic save contract test was exercised for successful update, permission denial, missing row, invalid input and refresh failure; live mobile end-to-end testing remains necessary.

## v8.7.20 — Backdate requests and orders

- Fixed a doubled-backslash date regular expression which incorrectly rejected all dates routed through the changed-date converter.
- Admins and managers can select an earlier **Requested date** and **Ordered date** in new/edit request forms, direct orders, and request-to-order confirmation.
- Only malformed or impossible calendar dates are rejected. Existing request timestamps are retained when not changed.
- The date conversion was tested with earlier days, months, years, a leap day and invalid dates. No existing order data was modified.

## v8.7.21 — Identification photo learning and backup

- Local photo recognition now compares colour layout as well as histograms/edges; high similarity is reserved for a score with a clear lead over another candidate. Scores are suggestions, not guaranteed recognition.
- **Not shown? Find the correct item** lets users search all active inventory items (including those without main photos), not only the leading six photo matches.
- Managers/admins selecting the correct item via manual correction save the cropped image as an additional identification reference by default, with upload/list verification and a maximum of two extra photos per item. Standard users can choose the correct item but cannot upload references.
- Under individual items, **Extra identification photos** shows saved counts and thumbnails and has **Add extra photo**, deletion and clear-all controls.
- A high-confidence automatic suggestion does not trigger an additional save, preserving the existing space limit; manually correcting a wrong suggestion bypasses that suppression.
- Full ZIP backups that include uploaded files now cover the extra identification images, with counts and any failures listed in the manifest.

### Supabase request pressure (v8.7.29 candidate)
The existing Security & System Health dialog shows tab-local API attempts, transient failures, and optional preference refresh deferrals. This is not a project usage or billing meter. Preference-only realtime bursts may be coalesced from 350 ms up to 1.4 s; stock and permission events retain their ordinary schedule. The period returns automatically as five-minute pressure clears. No monitoring RPCs or persisted user identifiers are introduced. True organisation billing usage needs a separate server-side management credential; it is not connected.

### Edge Function budget guard
Shared budget reference below 300k / amber 300k / red 400k / limit 500k. Count only browser Edge attempts excluding OPTIONS, store one aggregate month/count per origin in IndexedDB, share across same-origin tabs. Scope is local (not true organisation usage). Optional preference batching uses the stricter local pressure/budget band. No new Supabase queries; stock and permission events unchanged.

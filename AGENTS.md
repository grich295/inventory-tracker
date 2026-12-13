# Inventory Tracker development instructions

## Security, reliability and independent releases

Security health findings and optional notifications are advisory. Normal application actions continue under their existing authentication, authorisation and data policies, including when a check is overdue or unavailable. Preserve staff, admin, tablet and kiosk permissions. Keep security notification errors and delivery state independent of operational notifications.

The owner's existing authorisation covers the agreed work. Use only checks that apply to the exact revision and release scope. Reuse successful evidence for unchanged inputs and keep independently deployable work separate.

## Development Reliability Standard (standing instructions)

- Preserve existing working functionality, data and configuration by default. Make intentional changes only within the agreed scope; verify backward compatibility and the affected existing workflows.
- Prevent recurrence of previously identified development errors. Investigate the root cause, correct it and convert each confirmed defect into a permanent automated regression test wherever practical. Reuse or strengthen existing tests rather than duplicating them. If automation is not practical, record the reason and a repeatable verification method.
- For any firmware or integration update within this repository's scope, protect existing credentials, device identities, calibration, sensor assignments, reporting settings and other saved configuration against unintended erasure or changes. Keep configuration preservation and recovery verification part of the applicable technical tests.
- Developers own technical validation before release: inspect the actual changes, run relevant regression and compatibility checks, verify a usable rollback path and correct and retest failures. User testing is for operational performance and unexpected issues, not basic preventable programming errors.
- Correct underlying technical failures rather than adding unnecessary administrative barriers. Retain proportionate security, compatibility, recovery and equipment safety safeguards. This standard introduces no additional release approval stage and does not waive genuine technical or physical acceptance.
- Confirm the served version and affected signed-in workflow after deployment. Record actual evidence and limitations; never claim that an unperformed test passed.

Run dependency auditing separately from application and security health regressions. Verify role and site boundaries, handheld or kiosk behavior, inventory mutations and operational notifications before releasing related changes.

## Privacy by design — standing trial standard

- Minimise personal data. Work email addresses are intended for authentication; named training records are intended for training evidence. Verify actual processing, including logs, notifications, exports and integrations, rather than assuming these are the only data held. Do not introduce unrelated tracking or link records unnecessarily.
- Audit cookies, local/session storage, third-party scripts and hosting/authentication processors. Document purposes, lifetimes, recipients and applicable UK PECR exemptions; obtain consent before any non-exempt storage/access. Do not introduce a consent banner for exempt storage alone.
- Provide accessible, accurate privacy and cookie information before sign-in and within the app. Confirm controller identity, contact, lawful bases, retention, recipients, international transfers and rights with the responsible organisation; do not invent these details or claim compliance from a template.
- Preserve server-side role/site boundaries, existing logins and training evidence. Test unauthenticated and cross-role access with synthetic fixtures; never expose real staff data in tests, logs or repository documents. No automatic deletion of existing evidence without an approved retention policy.
- Record trial authorisation and processor arrangements with the responsible organisation; use synthetic data where real-data processing is not authorised. Review privacy impacts for future changes, without adding unnecessary release approval stages or costs.
- Reference ICO guidance: https://ico.org.uk/for-organisations/advice-for-small-organisations/privacy-notices-and-cookies/create-your-own-privacy-notice/png-staff-or-volunteers/ .

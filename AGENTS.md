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

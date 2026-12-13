# Inventory Tracker development instructions

## Security, reliability and independent releases

Security health findings and optional notifications are advisory. Normal application actions continue under their existing authentication, authorisation and data policies, including when a check is overdue or unavailable. Preserve staff, admin, tablet and kiosk permissions. Keep security notification errors and delivery state independent of operational notifications.

The owner's existing authorisation covers the agreed work. Use only checks that apply to the exact revision and release scope. Reuse successful evidence for unchanged inputs, keep independently deployable work separate, and preserve production safeguards. Turn confirmed failures into automated regressions and verify a usable rollback path. Confirm the served version and affected signed-in workflow after deployment.

Run dependency auditing separately from application and security health regressions. Verify role and site boundaries, handheld or kiosk behavior, inventory mutations and operational notifications before releasing related changes.

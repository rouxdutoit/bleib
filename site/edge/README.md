# Early-access confirmation

The edge middleware runs before cache. Route both `/api/early-access` and `/api/early-access/confirm` to it. Supply the actual client address in `X-Real-IP` and strip any incoming copy of that header.

The script uses the private signup storage zone through `SIGNUPS_STORAGE_KEY`. Supply a separate random `SIGNUPS_CONFIRMATION_KEY` of at least 32 characters. Keep the key stable for the lifetime of pending links, which is 24 hours. Unconfirmed addresses are sent only to the transactional confirmation relay and do not enter the signup zone. The email link opens a confirmation form and the form submits the confirmation.

The HTTPS relay in `SIGNUPS_MAIL_URL` accepts a bearer token in `SIGNUPS_MAIL_TOKEN` and JSON fields `to`, `language`, and `confirmationUrl`. It sends the localized confirmation link with tracking disabled. Confirm the relay operator, processing terms, retention, sender identity and logging before enabling signup. Keep confirmation URLs out of access logs and analytics.

The CSV export includes confirmed records with the consent notice version and confirmation time. Review existing records without confirmation before any mailing. Keep the withdrawal and deletion procedure aligned with the actual deployment.

Run `node --test site/edge/signup.test.mjs` from the repository root to verify the consent flow with a local stub mailbox.

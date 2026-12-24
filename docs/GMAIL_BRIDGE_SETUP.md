# Gmail bridge setup for PinkQueenPlus Ads

The Gmail bridge is an optional plain-text sender used by the Worker for individually approved messages. The bridge itself does not verify account email addresses, implement password reset, or send bulk marketing campaigns.

## Existing setup

1. Open Google Apps Script while signed in to the intended sending account.
2. Use the repository source at `google-apps-script/Code.gs`.
3. In Project Settings → Script Properties, set `PP_BRIDGE_SECRET` to a random secret of at least 40 characters. Never put the secret in GitHub or chat.
4. Deploy as a Web App, executing as the owner. The Worker requires an HTTPS URL ending in `/exec`.
5. Store the deployed URL and the matching secret in the Cloudflare Worker secret bindings `GMAIL_BRIDGE_URL` and `GMAIL_BRIDGE_SECRET`.

## Verify safely

- The Worker's `GET /api/gmail-bridge-check` performs a secret-authenticated `ping`. A `connected` response proves only that the endpoint and shared secret are accepted; it does not prove that Gmail can deliver a message.
- The one-time test-send route is separate and must only be used with an intentionally generated, single-use test link.
- The outreach send route requires a passed quality gate, exact-draft human approval, suppression checks, rate limits and an individual send action.
- Gmail acceptance does not guarantee inbox delivery.

## If ping works but a send returns `invalid_message`

The deployed Apps Script version may not match the current repository source. Open the Apps Script project, compare its `Code.gs` with the current main-branch file, save it, and create a **new Web App deployment version**. Updating the source editor alone does not necessarily update an existing deployment. Then run the non-sending ping check again. Do not retry a real message until the send payload has been verified.

The current repository source validates the `to`, `subject` and `text` fields and accepts only plain-text messages. The Worker currently confirms the bridge connection; it does not claim that account email verification or password reset is active.

## Security

- Never use a Gmail login password or Google app password as the bridge secret.
- Anyone with both the deployed URL and secret could send through the connected account. Keep them private and rotate/revoke them if exposed.
- The Apps Script applies a 10-second send throttle and checks Gmail's remaining daily quota.
- Respect suppression records, opt-outs, applicable local marketing rules and the individual human-approval requirement.

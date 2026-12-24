# Gmail bridge setup for PinkQueenPlus Ads

This bridge is an optional, low-cost Gmail sender for transactional account messages. It does not send marketing campaigns. The secret is never stored in this repository.

## 1. Create the Apps Script
1. Open https://script.google.com/ while signed in to the Gmail account that should send account emails.
2. Create a new project and replace the editor contents with `google-apps-script/Code.gs` from this repository.
3. In Project Settings → Script Properties, add:
   - Property: `PP_BRIDGE_SECRET`
   - Value: a newly generated random secret of at least 40 characters. Do not share it in chat or commit it.
4. Save, then Deploy → New deployment → Web app.
5. Execute as: Me. Who has access: Anyone. Deploy and authorize Gmail sending when Google asks.
6. Copy the Web App URL ending in `/exec`. Do not paste it into a public issue or commit it.

## 2. Important current limitation
The Worker authentication routes have not yet been switched to this bridge. Do not change registration or login behavior until the Worker-side integration and D1 migration have been reviewed and tested. The bridge alone does not enable email verification or password reset.

## 3. Security
- Use a dedicated random secret; never use your Gmail password or Google app password.
- The endpoint accepts only a secret-authenticated JSON POST.
- It limits sends to one message per 10 seconds and checks Gmail's remaining daily quota.
- It sends plain text only and returns minimal status.
- Anyone with the deployed URL and secret could send messages using the connected account. Keep both private and revoke the deployment/secret if exposed.
- Google Apps Script quotas and policies apply; delivery is not guaranteed.

/**
 * PinkQueenPlus Ads Gmail bridge.
 * Deploy as a Web App executing as the owner. Store PP_BRIDGE_SECRET
 * in Script Properties before deployment. Never commit the secret.
 */
function doPost(e) {
  try {
    const props = PropertiesService.getScriptProperties();
    const expected = props.getProperty("PP_BRIDGE_SECRET") || "";
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const supplied = String(body.secret || "");
    if (!expected || !supplied || !constantTimeEqual_(expected, supplied)) {
      return json_({ ok: false, error: "unauthorized" });
    }
    if (body.action === "ping") {
      return json_({ ok: true, service: "pinkqueenplus-gmail-bridge" });
    }
    if (body.action !== "send") return json_({ ok: false, error: "invalid_action" });

    const to = String(body.to || "").trim();
    const subject = String(body.subject || "").trim();
    const text = String(body.text || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) ||
        !subject || subject.length > 180 || !text || text.length > 12000) {
      return json_({ ok: false, error: "invalid_message" });
    }

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(3000)) return json_({ ok: false, error: "busy" });
    try {
      const now = Date.now();
      const last = Number(props.getProperty("PP_LAST_SEND_MS") || "0");
      if (now - last < 10000) return json_({ ok: false, error: "rate_limited" });
      if (MailApp.getRemainingDailyQuota() < 1) return json_({ ok: false, error: "gmail_daily_quota_exhausted" });
      MailApp.sendEmail({ to: to, subject: subject, body: text, name: "PinkQueenPlus Ads" });
      props.setProperty("PP_LAST_SEND_MS", String(now));
      return json_({ ok: true, accepted: true });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    console.error("GMAIL_BRIDGE_ERROR", String(err && err.message || err || "unknown").slice(0, 160));
    return json_({ ok: false, error: "bridge_error" });
  }
}
function constantTimeEqual_(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

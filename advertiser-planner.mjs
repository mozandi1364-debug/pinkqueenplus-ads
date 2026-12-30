const FIELDS = [
  ["goal", "Campaign goal"],
  ["offering", "What you want to promote"]
];
const MAX = {
  goal: 80, offering: 320, geography: 120, language: 80,
  audienceContext: 500, formats: 200, timing: 160, measurement: 240
};
const SENSITIVE = /\b(race|racial|ethnicity|ethnic|religion|religious|sexual orientation|sexuality|health condition|medical condition|disability|political affiliation|political belief|trade union|union membership)\b/i;

function clean(value, max) {
  return String(value ?? "").normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, max);
}

export function analyzeAdvertiserBrief(input = {}) {
  const values = Object.fromEntries(Object.entries(MAX).map(([key, max]) => [key, clean(input[key], max)]));
  const sensitiveFields = ["offering", "audienceContext"].filter(key => values[key] && SENSITIVE.test(values[key]));
  const checks = FIELDS.map(([key, label]) => ({
    key, label,
    status: values[key] ? "complete" : "missing",
    message: values[key] ? "Provided by you; not independently verified." : "Add this information to prepare a useful brief."
  }));
  const optional = ["geography", "language", "audienceContext", "formats", "timing", "measurement"].map(key => ({
    key,
    status: values[key] ? "provided" : "optional",
    message: values[key] ? "Your stated preference; confirm it is accurate." : "Optional. Leave blank if you have not decided."
  }));
  const blockers = checks.filter(item => item.status === "missing");
  const questions = [];
  if (!values.goal) questions.push("What is the main purpose of this campaign?");
  if (!values.offering) questions.push("What product, service, organization or content are you promoting?");
  if (values.goal && !values.audienceContext) questions.push("Is there a non-sensitive audience or content context you want to reach?");
  if (values.goal && !values.geography) questions.push("Is any country or region important, or is the campaign global?");
  if (sensitiveFields.length) questions.push("Revise the sensitive targeting language in: " + sensitiveFields.join(", ") + ". Use non-sensitive context such as topic, language, geography or channel instead.");
  const suggestions = [];
  if (values.goal === "awareness") suggestions.push("Possible measurement: qualified reach or brand-awareness research, if you have a suitable measurement method.");
  if (values.goal === "traffic") suggestions.push("Possible measurement: landing-page visits and referral traffic, using your own analytics.");
  if (values.goal === "engagement") suggestions.push("Possible measurement: meaningful content interactions, with the metric defined before launch.");
  if (values.goal === "leads") suggestions.push("Possible measurement: consented enquiries or sign-ups; define what counts as a qualified lead.");
  if (values.goal === "launch") suggestions.push("Possible measurement: launch-page visits, product enquiries or opted-in registrations.");
  if (values.goal === "content") suggestions.push("Possible measurement: content visits, reads or completed views where the channel supports reliable measurement.");
  if (!values.formats) suggestions.push("Consider which format suits the message: website, newsletter, podcast, video, social content or another publisher-declared format.");
  if (!values.timing) suggestions.push("Add a preferred campaign window only when you know it; this planner does not reserve inventory.");
  const ready = blockers.length === 0 && sensitiveFields.length === 0;
  return {
    values, checks, optional, blockers, sensitiveFields, questions, suggestions,
    completeness: Math.round(((FIELDS.length - blockers.length) / FIELDS.length) * 100),
    ready
  };
}

export function buildAdvertiserBrief(input = {}) {
  const analysis = analyzeAdvertiserBrief(input);
  if (!analysis.ready) return "";
  const v = analysis.values;
  const lines = [
    "CAMPAIGN BRIEF — DRAFT",
    "Goal: " + v.goal,
    "Offering: " + v.offering
  ];
  for (const [key, label] of [
    ["geography", "Geography"], ["language", "Language"],
    ["audienceContext", "Non-sensitive audience/content context"],
    ["formats", "Preferred formats"], ["timing", "Preferred timing"],
    ["measurement", "Measurement ideas supplied by advertiser"]
  ]) if (v[key]) lines.push(label + ": " + v[key]);
  lines.push(
    "",
    "Assumptions and review:",
    "- All preferences above are advertiser-supplied, not independently verified.",
    "- Suggested fields are ideas only and require advertiser confirmation.",
    "- No publisher inventory, availability, performance, audience size or outcome is guaranteed.",
    "- This draft does not create a campaign, contact a publisher, reserve inventory or make a commitment."
  );
  return lines.join("\n");
}

const REQUIRED = [
  ["title", "Media or opportunity title", 120],
  ["description", "Opportunity description", 3000],
  ["category", "Main category", 80],
  ["country", "Country", 80],
  ["contact", "Public business enquiry route", 190],
  ["mediaFormat", "Advertising format", 80],
  ["language", "Content language", 80],
  ["audienceDescription", "Audience context", 1000],
  ["ownershipEvidenceUrl", "Ownership or authorised-representative evidence URL", 500]
];

function clean(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}
function validUrl(value, protocols = ["https:"]) {
  try { return protocols.includes(new URL(value).protocol); }
  catch { return false; }
}

export function analyzePublisherProfile(input = {}) {
  const profile = Object.fromEntries(Object.keys(input).map(key => [key, clean(input[key])]));
  const checks = REQUIRED.map(([key, label, max]) => {
    const value = profile[key] || "";
    let status = value ? "complete" : "missing";
    let message = value ? "Provided; not independently verified." : "Required before submitting a listing.";
    if (value && value.length > max) {
      status = "invalid"; message = "Too long. Shorten this field before submitting.";
    }
    if (key === "ownershipEvidenceUrl" && value && !validUrl(value, ["https:"])) {
      status = "invalid"; message = "Use a public HTTPS page that supports ownership or authority. The link itself is not proof until reviewed.";
    }
    if (key === "description" && value && value.length < 80) {
      status = "needs_detail"; message = "Add useful detail about the actual media, content and available format. Do not add unsupported claims.";
    }
    if (key === "audienceDescription" && value) {
      const vague = /\b(everyone|all people|all audiences|anyone)\b/i.test(value);
      if (vague) {
        status = "needs_detail"; message = "Replace broad claims with the publisher's real topic, geography, language or audience context. Do not infer sensitive traits.";
      } else if (value.length < 30) {
        status = "needs_detail"; message = "Add more context about the content, geography, language or audience interests you can actually evidence.";
      }
    }
    return { key, label, status, message };
  });
  const optional = [];
  if (profile.website) {
    const valid = validUrl(profile.website, ["https:", "http:"]);
    optional.push({ key:"website", label:"Media website", status:valid?"provided":"invalid",
      message:valid?"URL format looks valid; ownership and content are not checked.":"Use an http or https URL." });
  } else optional.push({key:"website",label:"Media website",status:"optional",message:"Optional if your channel is hosted elsewhere."});

  if (profile.monthlyReach) {
    const value=Number(profile.monthlyReach), valid=Number.isSafeInteger(value)&&value>=0&&value<=1000000000;
    optional.push({key:"monthlyReach",label:"Monthly reach",status:valid?"provided":"invalid",
      message:valid?"Treat this as publisher-reported unless independently verified.":"Enter a whole number from 0 to 1,000,000,000."});
  } else optional.push({key:"monthlyReach",label:"Monthly reach",status:"optional",message:"Optional. Leaving it blank is better than guessing."});

  if (profile.metricsEvidenceUrl) {
    const valid=validUrl(profile.metricsEvidenceUrl,["https:","http:"]);
    optional.push({key:"metricsEvidenceUrl",label:"Metrics evidence",status:valid?"provided":"invalid",
      message:valid?"Evidence link supplied; this does not mean the metrics are verified.":"Use an http or https evidence URL."});
  } else optional.push({key:"metricsEvidenceUrl",label:"Metrics evidence",status:"optional",message:"Optional. Do not upload private analytics or credentials here."});

  const complete=checks.filter(item=>item.status==="complete").length;
  const score=Math.round((complete/REQUIRED.length)*100);
  const blockers=checks.filter(item=>["missing","invalid"].includes(item.status));
  const improvements=checks.filter(item=>item.status==="needs_detail");
  const optionalIssues=optional.filter(item=>item.status==="invalid");
  return {score,requiredCount:REQUIRED.length,completeCount:complete,checks,optional,blockers,improvements,optionalIssues,
    canPrepareDraft:blockers.length===0&&optionalIssues.length===0};
}

export function buildPublisherDraft(input = {}) {
  const profile=Object.fromEntries(Object.keys(input).map(key=>[key,clean(input[key])]));
  const analysis=analyzePublisherProfile(profile);
  if(!analysis.canPrepareDraft)return "";
  const lines=[
    profile.title,
    profile.description,
    "Category: "+profile.category,
    "Country: "+profile.country,
    "Language: "+profile.language,
    "Advertising format: "+profile.mediaFormat,
    "Audience context: "+profile.audienceDescription
  ];
  if(profile.website)lines.push("Media URL: "+profile.website);
  if(profile.contact)lines.push("Public business enquiry: "+profile.contact);
  if(profile.monthlyReach)lines.push("Publisher-reported monthly reach: "+Number(profile.monthlyReach).toLocaleString("en-US")+" (not independently verified).");
  return lines.join("\n");
}

export function publisherCoachSuggestions(analysis) {
  const suggestions=[];
  for(const item of analysis.blockers)suggestions.push(item.label+": "+item.message);
  for(const item of analysis.improvements)suggestions.push(item.label+": "+item.message);
  for(const item of analysis.optionalIssues)suggestions.push(item.label+": "+item.message);
  if(!analysis.blockers.length&&!analysis.improvements.length&&!analysis.optionalIssues.length)
    suggestions.push("Your required fields are present. Review every statement for accuracy before you submit it.");
  suggestions.push("A public evidence link is a review starting point, not automatic ownership verification.");
  suggestions.push("Do not guess audience size, engagement, inventory, results or demographics. Leave unknown facts blank.");
  return suggestions;
}

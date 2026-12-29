import test from "node:test";
import assert from "node:assert/strict";
import { analyzePublisherProfile, buildPublisherDraft, publisherCoachSuggestions } from "../publisher-coach.mjs";

const complete = {
  title: "Technology newsletter placements",
  description: "An independent weekly newsletter covering software, startups and practical technology analysis for readers interested in the digital economy.",
  category: "Technology",
  country: "India",
  contact: "https://example.com/contact",
  mediaFormat: "Newsletter sponsorship",
  language: "English",
  audienceDescription: "Readers interested in software products, startup operations and technology business news.",
  ownershipEvidenceUrl: "https://example.com/about",
  website: "https://example.com",
  monthlyReach: "12000",
  metricsEvidenceUrl: "https://example.com/media-kit"
};

test("scores required publisher fields without treating supplied evidence as verified", () => {
  const result=analyzePublisherProfile(complete);
  assert.equal(result.score,100);
  assert.equal(result.canPrepareDraft,true);
  assert.match(result.checks.find(item=>item.key==="ownershipEvidenceUrl").message,/not independently verified/);
  assert.match(result.optional.find(item=>item.key==="metricsEvidenceUrl").message,/does not mean.*verified/);
});
test("missing required fields block draft generation", () => {
  const result=analyzePublisherProfile({title:"Only a title"});
  assert.ok(result.blockers.length>0);
  assert.equal(buildPublisherDraft({title:"Only a title"}),"");
});
test("invalid evidence and website protocols are rejected", () => {
  const result=analyzePublisherProfile({...complete,ownershipEvidenceUrl:"http://example.com/proof",website:"javascript:alert(1)"});
  assert.equal(result.checks.find(item=>item.key==="ownershipEvidenceUrl").status,"invalid");
  assert.equal(result.optional.find(item=>item.key==="website").status,"invalid");
  assert.equal(result.canPrepareDraft,false);
});
test("vague audience claims and thin descriptions require human improvement", () => {
  const result=analyzePublisherProfile({...complete,audienceDescription:"Everyone",description:"We publish news."});
  assert.equal(result.improvements.length,2);
  assert.equal(result.score,77);
});
test("draft contains only publisher-provided facts and labels self-reported reach", () => {
  const draft=buildPublisherDraft(complete);
  assert.match(draft,/Publisher-reported monthly reach: 12,000/);
  assert.doesNotMatch(draft,/verified audience|guaranteed|impressions/i);
  assert.ok(draft.includes(complete.audienceDescription));
});
test("optional metrics may be omitted without blocking the profile", () => {
  const {monthlyReach,metricsEvidenceUrl,...withoutMetrics}=complete;
  const result=analyzePublisherProfile(withoutMetrics);
  assert.equal(result.canPrepareDraft,true);
  assert.equal(result.optional.find(item=>item.key==="monthlyReach").status,"optional");
  assert.match(publisherCoachSuggestions(result).join(" "),/leave unknown facts blank/i);
});

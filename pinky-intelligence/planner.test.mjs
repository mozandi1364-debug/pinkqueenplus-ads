import test from "node:test";
import assert from "node:assert/strict";
import { buildCampaignPlan, validateCampaignInput, validateMeasurementEvent, buildCampaignSummary } from "./planner.mjs";

const ad = { id:"ad-1", title:"Coffee opening", description:"Local coffee and pastries", category:"food", targetCountryCode:"DE", targetCity:"Kassel", targetLanguages:["de"] };
const publishers = [
  { id:"p1", category:"food", countryCode:"DE", cityName:"Kassel", region:"Hesse", languages:["de"], channelType:"telegram", status:"active", verificationStatus:"verified" },
  { id:"p2", category:"food", countryCode:"DE", cityName:"Berlin", region:"Berlin", languages:["de"], channelType:"instagram", status:"active", verificationStatus:"self_reported" },
  { id:"p3", category:"food", countryCode:"US", cityName:"Boston", languages:["en"], channelType:"website", status:"active" }
];

test("campaign input rejects unsafe destination URLs", () => {
  assert.equal(validateCampaignInput({...ad,destinationUrl:"javascript:alert(1)"}).valid,false);
  assert.equal(validateCampaignInput({...ad,destinationUrl:"https://example.com"}).valid,true);
});

test("city plan keeps geographic matches local and requires approval", () => {
  const plan = buildCampaignPlan({advertisement:ad,publishers,scopeLevel:"city"});
  assert.equal(plan.ready,true);
  assert.deepEqual(plan.matches.map(x=>x.publisherId),["p1"]);
  assert.equal(plan.approvalRequired,true);
  assert.equal(plan.executionEnabled,false);
  assert.match(plan.disclosure,/No publisher is contacted/);
});

test("global plan can consider cross-border publishers without promising placements", () => {
  const plan = buildCampaignPlan({advertisement:ad,publishers,scopeLevel:"global"});
  assert.equal(plan.ready,true);
  assert.ok(plan.matches.length >= 2);
});

test("invalid scope and version are rejected", () => {
  assert.equal(buildCampaignPlan({advertisement:ad,publishers,scopeLevel:"planet"}).ready,false);
  assert.equal(buildCampaignPlan({advertisement:ad,publishers,planVersion:0}).ready,false);
});

test("measurement validation rejects precise personal tracking fields", () => {
  const result = validateMeasurementEvent({eventId:"e1",eventType:"impression",eventTime:"2026-12-20T00:00:00Z",validityStatus:"valid",consentState:"not_required",rawIp:"203.0.113.1"});
  assert.equal(result.valid,false);
  assert.ok(result.errors.some(x=>x.includes("raw IP")));
});

test("measurement summary separates observed interactions from awareness", () => {
  const events = [
    {eventId:"e1",eventType:"impression",eventTime:"2026-12-20T00:00:00Z",validityStatus:"valid",consentState:"not_required"},
    {eventId:"e2",eventType:"outbound_click",eventTime:"2026-12-20T00:01:00Z",validityStatus:"valid",consentState:"granted"},
    {eventId:"e3",eventType:"purchase_confirmed",eventTime:"2026-12-20T00:02:00Z",validityStatus:"pending",consentState:"unknown"}
  ];
  const summary = buildCampaignSummary({events,matches:[{publisherId:"p1"}]});
  assert.equal(summary.observed.impressions,1);
  assert.equal(summary.observed.outboundClicks,1);
  assert.equal(summary.observed.confirmedPurchases,0);
  assert.equal(summary.awareness.status,"not_measured");
  assert.equal(summary.dataQuality.pendingOrRejected,undefined);
  assert.equal(summary.dataQuality.rejectedOrPending,1);
});

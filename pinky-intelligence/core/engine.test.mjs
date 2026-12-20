import test from "node:test";
import assert from "node:assert/strict";
import {
  validatePublisherIntake, analyzeAdvertisement, scorePublisher,
  rankPublishers, aggregateCampaignEvents, buildLocalVisibilityReport,
  assertApprovalForPlan
} from "./engine.mjs";

test("minimal publisher intake accepts valid short form", () => {
  assert.equal(validatePublisherIntake({
    displayName:"Local Media", channelType:"telegram",
    publicUrl:"https://t.me/example", countryCode:"DE",
    cityName:"Kassel", category:"technology"
  }).valid, true);
});

test("publisher intake rejects unsafe URL and missing required fields", () => {
  const result = validatePublisherIntake({publicUrl:"javascript:alert(1)"});
  assert.equal(result.valid, false);
  assert.ok(result.errors.length >= 4);
});

test("publisher intake rejects embedded credentials and localhost URLs", () => {
  for (const publicUrl of ["https://user:pass@example.com/channel", "http://localhost:3000", "http://127.0.0.1/private"]) {
    assert.equal(validatePublisherIntake({
      displayName:"Test", channelType:"website", publicUrl,
      countryCode:"DE", cityName:"Berlin", category:"technology"
    }).valid, false);
  }
});

test("ad analysis reports missing fields and normalizes targeting", () => {
  const result = analyzeAdvertisement({title:"Local Coffee",description:"Fresh coffee",category:"Food",targetCountryCode:"de",targetCity:"Kassel"});
  assert.equal(result.ready, true);
  assert.equal(result.target.countryCode, "DE");
  assert.ok(result.warnings.some(x => x.includes("cannot be proven")));
});

test("publisher scoring rewards local, language and category fit", () => {
  const ad = {category:"food",targetCountryCode:"DE",targetCity:"Kassel",targetLanguages:["de"]};
  const local = {id:"1",category:"food",countryCode:"DE",cityName:"Kassel",languages:["de"],status:"active",verificationStatus:"verified"};
  const distant = {id:"2",category:"sports",countryCode:"US",cityName:"Boston",languages:["en"],status:"active"};
  assert.ok(scorePublisher(ad,local).score > scorePublisher(ad,distant).score);
});

test("ranking excludes inactive and weakly matched publishers", () => {
  const ranked = rankPublishers({category:"food",targetCountryCode:"DE"},[
    {id:"active",category:"food",countryCode:"DE",status:"active"},
    {id:"inactive",category:"food",countryCode:"DE",status:"suspended"}
  ]);
  assert.deepEqual(ranked.map(x=>x.publisherId),["active"]);
});

test("event aggregation excludes invalid events and deduplicates", () => {
  const events = [
    {id:"1",eventType:"impression",validityStatus:"valid"},
    {id:"2",eventType:"landing_view",validityStatus:"valid"},
    {id:"3",eventType:"outbound_click",validityStatus:"invalid"},
    {id:"1",eventType:"impression",validityStatus:"valid"}
  ];
  const result = aggregateCampaignEvents(events);
  assert.equal(result.impressions,1);
  assert.equal(result.landingViews,1);
  assert.equal(result.rejectedEvents,1);
});

test("visibility report never equates impressions with proven awareness", () => {
  const report = buildLocalVisibilityReport({events:[{id:"1",eventType:"impression",validityStatus:"valid"}],activePlacementAreas:["Kassel"]});
  assert.equal(report.awarenessClaim,"not_measured");
  assert.equal(report.estimatedUniqueReach,null);
  assert.equal(report.status,"observed_activity");
});

test("campaign approval is bound to the exact plan version", () => {
  assert.equal(assertApprovalForPlan({approvedPlanVersionId:"v2",requestedPlanVersionId:"v2"}),true);
  assert.equal(assertApprovalForPlan({approvedPlanVersionId:"v1",requestedPlanVersionId:"v2"}),false);
});

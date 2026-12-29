import assert from "node:assert/strict";
import test from "node:test";
import { evaluateRankingQualityAudit } from "../ranking-quality-audit.mjs";

const candidates = [
  {id:"de1",group:"German"},{id:"de2",group:"German"},
  {id:"en1",group:"English"},{id:"en2",group:"English"},
  {id:"fa1",group:"Persian"},{id:"fa2",group:"Persian"}
];

test("combines graded relevance with position-weighted group exposure", () => {
  const result = evaluateRankingQualityAudit({
    rankedIds:["de1","de2","en1","fa1"],
    judgments:{de1:3,de2:2,en1:2,fa1:1,de2x:0},
    candidates,
    options:{k:4}
  });
  assert.equal(result.relevance.precisionAtK,0.75);
  assert.equal(result.weightedExposure.length,3);
  assert.ok(result.weightedExposure.every(item => Number.isFinite(item.normalizedWeightedExposure)));
  assert.ok(result.weightedExposure.find(item => item.group==="German").weightedExposureShare >
    result.weightedExposure.find(item => item.group==="Persian").weightedExposureShare);
});

test("fails closed when relevance judgments or candidate group labels are missing", () => {
  assert.throws(() => evaluateRankingQualityAudit({
    rankedIds:["de1","missing"],judgments:{de1:3},candidates,options:{k:2}
  }),/UNJUDGED_RETRIEVED_ITEM/);
  assert.throws(() => evaluateRankingQualityAudit({
    rankedIds:["de1"],judgments:{de1:3},candidates:candidates.filter(x=>x.id!=="de1"),options:{k:1}
  }),/UNKNOWN_RANKED_ID/);
});

test("uses identical top-k cutoff for relevance and exposure", () => {
  const result=evaluateRankingQualityAudit({
    rankedIds:["de1","en1","fa1"],judgments:{de1:3,en1:2,fa1:0},candidates,options:{k:2}
  });
  assert.equal(result.relevance.judgedRetrieved,2);
  assert.equal(result.exposure.rankedCount,2);
  assert.equal(result.weightedExposure.reduce((sum,x)=>sum+x.weightedExposureShare,0),1);
});

test("empty ranking reports zero weighted exposure", () => {
  const result=evaluateRankingQualityAudit({
    rankedIds:[],judgments:{de1:3},candidates,options:{k:5}
  });
  assert.ok(result.weightedExposure.every(x=>x.weightedExposureShare===0));
});

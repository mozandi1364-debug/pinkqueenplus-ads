import assert from "node:assert/strict";
import test from "node:test";
import { evaluateRankingQualityAudit } from "../ranking-quality-audit.mjs";
const candidates=[{id:"de1",group:"German"},{id:"de2",group:"German"},{id:"en1",group:"English"},{id:"en2",group:"English"},{id:"fa1",group:"Persian"},{id:"fa2",group:"Persian"}];
const judgments={de1:3,de2:2,en1:2,en2:1,fa1:1,fa2:0};

test("combines graded relevance with position-weighted and relevance-normalized exposure",()=>{
 const r=evaluateRankingQualityAudit({rankedIds:["de1","de2","en1","fa1"],judgments,candidates,options:{k:4}});
 assert.equal(r.relevance.precisionAtK,0.75);
 assert.equal(r.relevanceNormalizedExposure.length,3);
 assert.ok(r.relevanceNormalizedExposure.every(x=>x.exposureToUtilityRatio===null||Number.isFinite(x.exposureToUtilityRatio)));
 const de=r.relevanceNormalizedExposure.find(x=>x.group==="German");
 const fa=r.relevanceNormalizedExposure.find(x=>x.group==="Persian");
 assert.ok(de.weightedExposureShare>fa.weightedExposureShare);
});

test("exposure is compared with relevance utility rather than equal group size",()=>{
 const r=evaluateRankingQualityAudit({rankedIds:["de1","de2","en1","fa1"],judgments:{de1:3,de2:3,en1:1,en2:1,fa1:1,fa2:1},candidates,options:{k:4}});
 const de=r.relevanceNormalizedExposure.find(x=>x.group==="German");
 const en=r.relevanceNormalizedExposure.find(x=>x.group==="English");
 assert.ok(de.judgedUtilityShare>en.judgedUtilityShare);
 assert.ok(de.exposureToUtilityRatio<en.exposureToUtilityRatio);
});

test("fails closed when any eligible candidate lacks an independent relevance judgment",()=>{
 const incomplete={...judgments}; delete incomplete.fa2;
 assert.throws(()=>evaluateRankingQualityAudit({rankedIds:["de1","en1"],judgments:incomplete,candidates,options:{k:2}}),/UNJUDGED_CANDIDATE_UTILITY:fa2/);
});

test("fails closed for ranked candidate missing from eligible pool",()=>{
 assert.throws(()=>evaluateRankingQualityAudit({rankedIds:["de1","ghost"],judgments:{...judgments,ghost:2},candidates,options:{k:2}}),/UNKNOWN_RANKED_ID/);
});

test("zero-utility groups have undefined ratio, not a misleading zero",()=>{
 const allZero={de1:0,de2:0,en1:0,en2:0,fa1:0,fa2:0};
 const r=evaluateRankingQualityAudit({rankedIds:["de1","en1"],judgments:allZero,candidates,options:{k:2}});
 assert.ok(r.relevanceNormalizedExposure.every(x=>x.exposureToUtilityRatio===null));
});

test("empty ranking has zero exposure",()=>{
 const r=evaluateRankingQualityAudit({rankedIds:[],judgments,candidates,options:{k:5}});
 assert.ok(r.relevanceNormalizedExposure.every(x=>x.weightedExposureShare===0));
});

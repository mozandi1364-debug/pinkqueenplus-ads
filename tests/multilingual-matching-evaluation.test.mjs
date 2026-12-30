import assert from "node:assert/strict";
import test from "node:test";
import { matchesHardConstraints, validateMatchCriteria } from "../matching.mjs";
import { evaluateLanguagePreference, evaluateRanking } from "../relevance-evaluation.mjs";

// Synthetic fixtures only. These are not real publishers or marketplace inventory.
const scenarios = [
  { id:"de-de", country:"Germany", language:"German", expectedCountry:"Germany", expectedLanguage:"German" },
  { id:"ir-fa", country:"Iran", language:"Persian", expectedCountry:"Iran", expectedLanguage:"Persian" },
  { id:"cn-zh", country:"China", language:"Chinese", expectedCountry:"China", expectedLanguage:"Chinese" },
  { id:"vn-vi", country:"Vietnam", language:"Vietnamese", expectedCountry:"Vietnam", expectedLanguage:"Vietnamese" },
  { id:"sg-en", country:"Singapore", language:"English", expectedCountry:"Singapore", expectedLanguage:"English" }
];

for (const scenario of scenarios) {
  test("honors exact country and language hard filters for " + scenario.id, () => {
    const parsed = validateMatchCriteria({
      category:"Technology",
      country:scenario.expectedCountry,
      language:scenario.expectedLanguage
    });
    assert.equal(parsed.ok, true);
    const correct = {
      category:"Technology",
      country:scenario.country,
      language:scenario.language,
      media_format:"Website",
      monthly_reach:12000
    };
    assert.equal(matchesHardConstraints(correct, parsed.criteria), true);
    assert.equal(matchesHardConstraints({ ...correct, country:"Other country" }, parsed.criteria), false);
    assert.equal(matchesHardConstraints({ ...correct, language:"Other language" }, parsed.criteria), false);
  });
}

test("cross-language candidates remain eligible when advertiser did not set a language constraint", () => {
  const parsed = validateMatchCriteria({ category:"Technology", country:"Germany" });
  assert.equal(parsed.ok, true);
  assert.equal(matchesHardConstraints({
    category:"Technology", country:"Germany", language:"English", media_format:"Website", monthly_reach:5000
  }, parsed.criteria), true);
});

test("language preference is measured separately from semantic relevance", () => {
  const ranked = ["de","en","fa","zh"];
  const languages = { de:"German", en:"English", fa:"Persian", zh:"Chinese" };
  const judgments = { de:2, en:3, fa:2, zh:0 };
  const relevance = evaluateRanking(ranked, judgments, { k:4 });
  const preference = evaluateLanguagePreference(ranked, languages, "German", { k:4 });
  assert.equal(relevance.precisionAtK, 0.75);
  assert.equal(preference.languagePreferenceRate, 0.25);
  assert.equal(preference.preferredLanguageCount, 1);
});

test("language preference evaluation fails closed for missing language evidence", () => {
  assert.throws(() => evaluateLanguagePreference(["de","unknown"], {de:"German"}, "German", {k:2}), /UNJUDGED_LANGUAGE/);
  assert.throws(() => evaluateLanguagePreference(["de"], {de:"German"}, "", {k:1}), /PREFERRED_LANGUAGE_REQUIRED/);
});

test("empty multilingual result set reports zero preference rate", () => {
  const result = evaluateLanguagePreference([], {}, "German", {k:5});
  assert.equal(result.languagePreferenceRate, 0);
  assert.equal(result.judgedRetrieved, 0);
});

# AI review: TraceWitness: Evidence-Grounded Evaluation of Chain-of-Thought Reconstructions (2612.05074v1)

## Verdict

The deck is accurate on almost everything it says. All 29 values the checker marked "supported" do appear in the paper. Except for the 94.76% pairing described below, each is attached to the right method, metric and cohort. The method description (freeze one run, native vs observable track, dual review with adjudication, deterministic verifier, 45/30/25 quality score) matches Sections 3.1 to 3.3 and Figure 2. No result is misstated in direction or units. Two claims need a fix. The results-slide heading calls the paper's semantic similarity metric "wording", but it is a judged rubric over six content dimensions, not a measure of wording. The limitations slide also pairs 95.10% (Opus + Gemini judges, Section 5.4) with an always-full-credit baseline of 94.76% "on the same valid slots". In the paper, 94.76% sits in the Section 5.5 ablation, where the matching full evaluator scored 93.81%, which is below the baseline. Two further items are wording only.

- SERIOUS: 0
- MINOR: 2
- STYLE: 2

Publishable after small fixes

## Errors

| Slide | What the deck says | What the paper says (with page or section) | Severity |
|---|---|---|---|
| 6 (limitations, caveat 2) | "On the observable Web-Bench retest, judges reached 95.10% weighted agreement with a model-assisted reference. On the same valid slots, always assigning full credit reached 94.76%." | 95.10% is the Opus 5.5 + Gemini 3.1 Pro Preview pair's reliability (Sec. 5.4, p. 8; Fig. 3, p. 6, "385/396 valid reference reviews"). The 94.76% sentence is in Sec. 5.5 (RQ4 ablations, p. 9): "On the valid slots shared with the full evaluator, neither metric changed by more than 0.54 percentage points ... On the same valid slots, assigning full credit on all three components achieved 94.76% reliability and 100% stability." The "full evaluator" in that ablation is Qwen 3.8 Flash + DeepSeek V4.1 Flash 1017, at 93.81% reliability on 383/400 slots (Table 7, p. 14). The paper never says the 94.76% baseline was computed on the slots behind 95.10%. Read in context, the matching comparison is 93.81% (evaluator) vs 94.76% (baseline): the trivial baseline is about 1 point above the evaluator, not 0.34 points below it. The caveat's main point ("high agreement has a high baseline") is right, and the paper's version is even stronger. | MINOR |
| 5 (results table heading) | "Similar wording, different recovery" | Semantic similarity is not a measure of wording. Gemini 3.1 Pro Preview scores both presentation orders across six content dimensions (problem interpretation, solution strategy, inferential content, reasoning dependencies, checking and revision, uncertainty and alternatives) on a 0 to 100 rubric (Sec. 3.1, "Bidirectional semantic similarity and token length", p. 4). The paper sets this apart from lexical-overlap measures such as BLEU and ROUGE (Sec. 6.1.1, p. 12). Better: "Similar content, different recovery" or "Similar semantic similarity, different recovery". The numbers under the heading are all correct. | MINOR |
| 6 (limitations, caveat 3) | "That does not establish how often it catches naturally occurring errors." | The paper does not make this statement. Sec. 5.4 (p. 8) reports only "the evaluator caught all 70 injected errors". The nearest paper wording is "zero detected findings does not prove completeness" (Sec. 5.2, p. 7) and "the controlled comparisons test the evaluator's ability to distinguish reconstructions" (Sec. 5.5, p. 9). The caveat is logically sound, but it is the deck's own inference on a slide titled "What the evidence can establish", so readers may take it as the authors' stated limitation. Consider marking it as the deck's comment. | STYLE |
| 3 (contrast) | Presents "I submitted because the tests had passed" against a "Recorded execution" in which the result arrived after submission, and adds "the final answer may be correct". | The scenario is the paper's illustrative "Example claim" in Figure 2 (p. 4: "Tests start, Agent submits, Tests pass ... Future-information error · The cited result arrived after submission"). It is not a recorded case from the experiments. The deck's account of the timeline matches the figure exactly. Only the label "Recorded execution" could make a reader think this was an observed run, and the "final answer may be correct" remark is the deck's own (hedged) addition. Suggest labelling it "Example from the paper's Figure 2". | STYLE |

Claims checked and found correct (no action needed):

- Cover: title, authors (Qi Wang, Han Zheng, Chengcheng Wan, YuYang Zhao) and date (arXiv stamp "3 Dec 2026", p. 1) are correct. The hero stat "16.21% ... despite 71.75/100 semantic similarity" for Trace Inversion on DeepSeek Web-Bench matches the Abstract (p. 1) and Table 2 (p. 8).
- Slide 4, step 1: matches Sec. 3.2 (p. 4 to 5) and Fig. 2 ("Event IDs and required tool facts are fixed before either judge sees the candidate").
- Slide 4, step 2: matches the Abstract and Sec. 5.5 (p. 9) description of the native and observable tracks.
- Slide 4, step 3: matches Sec. 3.3 (p. 5). Opus 5.5 and Gemini 3.1 Pro Preview label independently, and disagreements go to a blind adjudicator (gpt6.2-Astra). The verifier checks verbatim quotations, cited event membership and temporal ordering, "while leaving semantic support and material consequence as judge judgments."
- Slide 4, step 4: matches Eq. 1, Q(c) = 45A + 30E + 25(1 − H) (p. 4). Precision and semantic similarity are reported separately (Sec. 3.1). "Unresolved disputes or failed validations leave Q(c) missing" (Sec. 3.3, p. 5).
- Slide 5: every table value matches Table 2 (p. 8). The footnote's 80 / 46 / 84 candidates match Sec. 5.2 "Core metrics" (p. 6).
- Slide 6, caveats 1 and 4: match Sec. 1 (p. 1, multiple explanations fit the same action), Sec. 5.3 (p. 8, "cannot verify private reasoning"), Sec. 5.5 (p. 9, "recovery of selected reasoning steps"), the Global CoT 64.58 vs 16.32 failure-inclusive means (p. 7, Table 4, p. 12), and Eq. 2 with "Raw quality means from these two protocols are not interchangeable" (p. 4).
- Slide 7: all three takeaways follow from the Conclusion (Sec. 6, p. 9) and the observable-track design (Sec. 3.1).

## Flagged numbers

| Path | Value | Verdict | Where in the paper |
|---|---|---|---|
| /slides/6/takeaways/1 | "one" | CORRECT (false positive: "one" is the pronoun in "do well on one and poorly on the other", not a quantity) | The claim it carries is supported by Table 2 (p. 8): REP has 1.55% tool-fact coverage but 80.65% precision, Forced-Reasoning 8.94% vs 76.15%, EchoCoT 6.67% vs 64.64%. Sec. 5.3 (p. 8): RECAST has 100% coverage yet 73 contradicted and 497 insufficiently evidenced claims. Conclusion (p. 9): evaluation "should examine both what a reconstruction preserves ... and which of its claims the execution record supports." |

Totals: 1 CORRECT, 0 WRONG, 0 UNVERIFIABLE.

## What the number check missed

1. **A setting mix-up between two "supported" numbers.** 95.10% and 94.76% on slide 6 are both marked supported, and both strings do appear in the paper. The checker cannot see that they come from different judge configurations and slot sets (Sec. 5.4 vs Sec. 5.5 and Table 7). See the first row of the Errors table.
2. **A wrong statement with no number.** The slide 5 heading "Similar wording" mislabels the similarity metric. The number check cannot catch this kind of error.
3. **Values that are correct, but matched to the wrong passage.** In each case below the value really is in the paper, so the status is correct, but the evidence passage the checker found would not support the claim. Anyone relying on evidence.json passages for audit should know this:
   - `/slides/4/footnote` "80" was matched to the rubric scale "80–94 supporting difference". The real support is "99.76/100 quality over 80 complete triples" (Sec. 5.2, p. 6).
   - `/slides/4/rows/0/values/2` "100.00" (RECAST coverage) was matched to "71.75/100 in semantic similarity". The real support is Table 2 (p. 8) and "100% tool-fact coverage" (p. 6).
   - `/slides/3/steps/2/body` "Two" (judges) was matched to "2. Separate" from REP's workflow in Figure 1. The real support is "Opus 5.5 and Gemini 3.1 Pro Preview independently label" (Sec. 3.3, p. 5).
   - `/slides/3/steps/0/title` "one" (run) was matched to "versus one of six". The real support is "each instance is bound to one designated execution" (Sec. 3.2, p. 4).
   - `/slides/0/heroStat/label` "100" was matched to the Table 7 caption ("100 Web-Bench candidates"). The real support is "71.75/100" (Abstract, p. 1).
4. **Unsupported wording with no number.** The added caveat on slide 6, caveat 3 ("does not establish how often it catches naturally occurring errors") is the deck's own inference, not a statement in the paper. See the Errors table (STYLE).

## Figure slide

- **Labelling:** clear. The caption reads "Illustration, not from the paper", the SVG `<title>` reads "How the audit works. Illustration, not from the paper", and `source.type` is "illustration". The heading "Method diagram" alone could suggest a paper figure, but the caption settles it.
- **Content:** the SVG is four stacked boxes joined by down arrows. Their text is word for word the four steps on slide 4 ("Freeze one run", "Choose the reference", "Review and verify", "Score the reconstruction"). Every statement in it is supported (see the slide 4 checks above). The only numbers are 45/30/25, which match Eq. 1 (p. 4).
- **Fit with the paper's own pipeline (Figure 2, p. 4):** it is a fair simplification. The paper groups the work into three stages: freeze the evidence, review against the same execution, then score and audit. Native vs observable track selection happens inside the freeze stage, not as a separate later step. The paper's pipeline also includes anonymisation and an evaluation audit, which the illustration leaves out. None of this would leave a reader with a false belief.
- **Minor observations (not counted as errors):** the caption says "The steps are explained below", but the steps appear on slide 4, after the contrast slide. Because the illustration repeats slide 4 word for word, it adds little beyond layout.

## Notes for a human reviewer

1. **The 95.10% vs 94.76% pairing (slide 6).** The paper's phrase "On the same valid slots" (Sec. 5.5, p. 9) is ambiguous. I read it as the Table 7 ablation slots ("valid slots shared with the full evaluator", Qwen 3.8 Flash + DeepSeek V4.1 Flash 1017, 93.81% reliability). If the authors meant the original Opus + Gemini slots (95.10%, 385/396), the deck's pairing is right and this error drops away. If my reading is right, a reader comes away thinking the judges narrowly beat the trivial baseline, when in the matching setting they fell just below it. In that case you may want to upgrade the error to SERIOUS. Either way, the safest fix is: "Assigning full credit on every item reached 94.76% agreement in the ablation cohort, close to or above the evaluators' 93.8–95.1%."
2. **Context the deck leaves out (not an error).** RECAST, the near-perfect row on slide 5 (99.47% recovery, 99.76 quality), is by an overlapping author group (Wang, Xu, Wan, Wang 2026a, reference list p. 11). Figure 1(a) (p. 2) says "The open variant uses same-run summaries" and aligns execution text with "the same run's per-turn summaries". The paper does not say which variant ran on the DeepSeek cohort. Readers may assume RECAST is simply a better general method. Consider whether the slide should mention this.
3. **Date.** The deck shows 2026-12-03, the arXiv stamp on p. 1. The paper's footer says "Preprint. December 4, 2026." Either is defensible.
4. **Coverage of the paper.** I read all 15 pages (main text, references, appendix including Tables 3 to 7 and Sec. 6.1) as page images, and cross-checked exact wording with a local text extraction. No pages were unreadable. Small text inside Figures 3 and 4 was confirmed through the text layer. I did not open the arXiv links in deck.json (no network).
5. **Shared scratch file.** One early text search used the shared scratchpad file `paper_raw.txt`, which other reviewers later overwrote with a different paper (LongMemOS). At the time of my search it still held TraceWitness. The output was the Sec. 5.4 and 5.5 and Figure 3 passages on 95.10%, 94.76%, the 70 planted errors and "same valid slots". Every quote, number and page reference in this review has since been re-verified against paper.pdf itself (pages 6, 8, 9 and 14 re-read with the PDF reader) and against a private extraction in `scratchpad/tracewitness_2612.05074/`. Nothing here rests on the other paper, and no finding changed.

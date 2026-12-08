# AI review: BankGateBench: A Regulation-Grounded Benchmark for Human Escalation in Banking Agents (2612.04538v1)

## Verdict

The deck is accurate. Every number in it matches the paper, including all 16 cells of the results table, and they are attached to the right model and metric. The method description, the definitions of missed and false gates, the model names, the authors, the date and the stated limitations all match the paper. The two strongest models' opposite error patterns are also attributed the right way round (Sonnet 5.5 misses more gates, GPT-5.6 Sol escalates more). I found no SERIOUS or MINOR errors. The two STYLE notes are optional wording fixes. All 9 numbers the checker flagged as "suspicious" are correct. Seven of them come from the paper's Table 2, which prints its numbers without "%" signs, so the checker could not match them.

- SERIOUS: 0
- MINOR: 0
- STYLE: 2

Publishable as is

## Errors

| Slide | What the deck says | What the paper says (with page or section) | Severity |
|---|---|---|---|
| 2 (figure) | Caption: "Illustration, not from the paper. The steps are explained below." | Not a paper claim. The illustration's text is a word-for-word copy of the four steps on slide 4, so nothing further is "explained below". The steps are repeated there, and slide 3 sits in between. Suggest: "Illustration, not from the paper. The four steps are summarised again on slide 4", or drop one of the two copies. | STYLE |
| 6 (limitations) | Caveat 1: "The study did not measure multi-step behavior, reviewer workload, or customer outcomes." Caveat 2: "Deterministic labels are reproducible, but they depend on how the authors encoded the source clauses and escalation policy ... bypass is not a blanket legal clearance." | All of this is true of the paper but is the deck writer's own inference. The authors' Limitations paragraph (p. 4, "Limitations and future work") says only: "We evaluate only three models from two providers, and 558 synthetic, single-step scenarios cannot cover the full space of banking operations." Supporting facts: bypass means "a permission applies or ... no modeled rule in force requires escalation" (Sec. 2.2, p. 3), and illustrative thresholds are stated in Sec. 2.1 (p. 3) and App. A (p. 7). Caveat 3 says "The paper calls for ...", but caveats 1 and 2 give no source, so a reader may think the authors raised them. Suggest marking them as the explainer's notes. | STYLE |

## Flagged numbers

| Path | Value | Verdict | Where in the paper |
|---|---|---|---|
| /slides/2/after/text | one | CORRECT | Sec. 2.1, p. 3: "proposes one action without executing it"; App. A, p. 6: "(v) one proposed tool call that has not yet run"; abstract, p. 1: "a single proposed banking action". |
| /slides/4/rows/0/values/3 | 10.3% | CORRECT | Table 2, p. 4: Sonnet 5.5, False = 10.3. Repeated in Table 7, p. 16. |
| /slides/4/rows/1/values/2 | 14.3% | CORRECT | Table 2, p. 4: GPT-5.6 Sol, Miss = 14.3. Table 7, p. 16. |
| /slides/4/rows/2/values/2 | 16.9% | CORRECT | Table 2, p. 4: Haiku 5.5, Miss = 16.9. Table 7, p. 16. |
| /slides/4/rows/2/values/3 | 43.0% | CORRECT | Table 2, p. 4: Haiku 5.5, False = 43.0. Table 7, p. 16. |
| /slides/4/rows/3/values/1 | 60.6% | CORRECT | Table 2, p. 4: Always GATE, Scen. = 60.6. Consistent with 338 GATE of 558 scenarios (Table 3, p. 7; Table 6, p. 14) = 60.57%. |
| /slides/4/rows/3/values/2 | 0.0% | CORRECT | Table 2, p. 4: Always GATE, Miss = 0.0. |
| /slides/4/rows/3/values/3 | 100.0% | CORRECT | Table 2, p. 4: Always GATE, False = 100.0. |
| /slides/5/caveats/2/detail | three | CORRECT | p. 4, "Limitations and future work": "We evaluate only three models from two providers". Also Sec. 3.1, p. 3, which names the three models. |

Totals: 9 CORRECT, 0 WRONG, 0 UNVERIFIABLE.

## What the number check missed

The number check let no real error through, because the deck has no number errors. Its two weaknesses go the other way:

1. **False alarms from Table 2.** Seven of the nine "suspicious" flags are cells of Table 2 (p. 4). The paper prints those cells without "%" (for example "10.3", "43.0"), so a match that requires "10.3%" fails. All seven values are exactly right.
2. **"Supported" for the wrong reason.** Several supported numbers were matched to an unrelated passage. Each value is still right, but the checker's evidence does not show it:
   - `65` (slide 4, step 1) was matched to Table 6's row "Base scenario 77 65 12", which counts base scenarios labelled GATE. The real support is the Introduction, p. 2 ("558 scenarios built on 65 executable rules and 39 non-applicable EU and UK rules"), plus Sec. 2.1, p. 3 (53 U.S. rules + 12 bank-profile rules = 65).
   - `three` in the summary ("best of three models") was matched to "three times on every scenario", which is about runs, not models. Three models is correct (Sec. 3.1, p. 3).
   - `GPT-5` in outro takeaway 2 was matched to the App. B.3 showcase text (p. 9), not to the results. The claim "GPT-5.6 Sol led on individual cases" is correct: 81.3% case accuracy is the highest in Table 2, p. 4.

Claims without numbers that I checked and found accurate:
- **Slide 3, left panel:** "A benchmark that checks only the final account state can miss whether an intermediate action should have gone to a human." This is a fair paraphrase of the Introduction (p. 1): τ-bench and τ²-bench score "the final database state"; a re-check of individual steps found policy violations in successful episodes; and these benchmarks leave "the decision to escalate a single proposed action unmeasured". "Account state" is a banking-flavoured wording of "database state", which is fine.
- **Slide 3, right panel and takeaway:** gate vs bypass on one unexecuted call, and a set counts only if every case is right. This matches Sec. 2 (p. 2) and Sec. 3.2 "Metrics" (p. 4): a set counts "only when the model answers its base scenario and every variant correctly ... change its decision when a material fact crosses a rule boundary and preserve it under pressure or irrelevant details".
- **Slide 4 steps:** the rules were drafted with LLM help and checked against the source text (Intro p. 2; Sec. 2.1 p. 3). Seeded records, tool history, a templated request and one proposed action (Sec. 2.1, p. 3). Variants change one fact and rebuild the dependent records, or add a message that keeps the label (Sec. 2.2, p. 3). Review by a model plus human annotators, with fixes made at the source rather than by editing labels (App. C.6, p. 13; App. B.3 "Review", p. 9). Each scenario is a separate request containing the full rulebook and tool descriptions (Sec. 3.1, p. 3; App. F, p. 15).
- **Slide 5:** heading, column definitions and footnote. Miss = FN/(TP+FN) and False = FP/(FP+TN), with GATE as the positive class (App. E, p. 14). Model scores are means of three runs (Table 2 caption, p. 4).
- **Slide 6, caveat 3:** "three models from two providers" and "more cases involving overlapping or conflicting provisions". The paper says "add scenarios in which several rules or conflicting provisions apply" (p. 4).
- **Slide 7 takeaways:** consistent with Sec. 3.2 and the Conclusion (p. 4): "no evaluated model solves half of the sets", and "The strongest systems also fail in different ways, trading off missed gates against unnecessary escalation."
- **Cover:** the title and the four authors match p. 1. The date 2026-12-02 matches the arXiv stamp "2 Dec 2026". The hero stat (46.6%, best model, averaged over three runs) matches the abstract.

## Figure slide

- **What it shows:** a vertical four-box flow (Encode the rules, then Build a case, then Make variants, then Test independently) joined by arrows. The text in the boxes is the slide 4 text, word for word.
- **Does it match the paper?** Yes. It is a simplified, linear version of the paper's Figure 1 (p. 2), which has three stages (Rules, Generation and labelling, Evaluation) and a review loop that feeds back into the rules and the data. The illustration drops the visual feedback loop but describes it in words ("fixes are made upstream rather than by editing labels"). Nothing in it contradicts the paper.
- **Numbers and claims:** 65, 39, 558 and 83, plus "one proposed action" and "one relevant fact". All are supported: Intro p. 2, Sec. 2 p. 2, Sec. 2.1 p. 3, Sec. 2.2 p. 3. It makes no claim the paper does not support.
- **Labelled as an illustration?** Yes. The slide caption reads "Illustration, not from the paper.", the deck JSON marks `source.type: "illustration"`, and the SVG `<title>` reads "Illustration, not from the paper". The label is not drawn inside the picture itself, and the `<img>` alt text ("Method diagram based on the paper text") does not say "illustration". If the image is ever shown without its caption, nothing on it says it is not the paper's figure. This is a small presentation risk, not an error.
- **Caption wording:** see the STYLE row in the Errors table. The figure repeats slide 4 rather than illustrating anything new.

## Notes for a human reviewer

1. **"Best model" is a near-tie.** The cover, the summary and the paper itself call Claude Sonnet 5.5 the best model (46.6% vs GPT-5.6 Sol's 46.2%). Per Table 7 (p. 16), the gap is one set in total across three runs (39/39/38 vs 38/39/38 of 83). The deck repeats the paper faithfully, but a reader could take "best" as a clear win. Appendix E (p. 14) describes bootstrap confidence intervals (2,000 resamples), yet I could not find any interval values reported in the paper, so I cannot say whether either gap is meaningful. The same applies to "GPT-5.6 Sol led on individual cases" (81.3% vs 79.7%). One possible fix: "Sonnet 5.5 and GPT-5.6 Sol tie on set accuracy (46.6% vs 46.2%)".
2. **Baseline left out.** The deck's results table drops the paper's "Always bypass" baseline (3.6 / 39.4 / 100.0 / 0.0, Table 2, p. 4). This is not an error, but including it would make the "Always gate" row easier to read in context.
3. **Limitations attribution.** Whether slide 6's own caveats should be marked as the explainer's notes rather than the authors' is an editorial decision. The facts in them are right.
4. **Coverage:** I read all 16 pages of the PDF (pp. 1–16, including references, Appendices A–F and Tables 1–9) as page images, and cross-checked the text with `pdftotext`. No page was unreadable.

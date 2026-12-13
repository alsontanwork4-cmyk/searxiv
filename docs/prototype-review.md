# Prototype review for issue #9

**Keep every deck in review.** Two AI reviews on 8 December 2026 checked the same ten decks from the 4 December listing. At least one review requested changes to nine decks. Both identified a comparison in TraceWitness that reverses the result. The owner has yet to check the papers, time the corrections and confirm the selection rule.

The first pass reported 16 minor errors and 19 wording issues across ten decks. The second reported one publication blocker, eight fixes and 22 suggestions. The two lists overlap. Neither pass found an incorrect individual number. The verifier flagged 50 of 303 numbers, all false alarms in this sample. It also matched numbers to unrelated passages. Check the table, denominator, comparator and scope of each claim even when a passage is shown.

## Decisions and follow-up

| Decision | Recommendation and evidence |
| --- | --- |
| Daily volume | The owner chose ten new papers per weekday. Time all ten reviews including corrections. Divide available weekday minutes by the mean minutes per deck, round down and cap the trial at ten. A one-hour budget allows ten only at six minutes each or less. |
| Selection | Trial the [existing score](selection-prototype.md). Of 285 listings, three scored six. The ID tie-break chose seven of 24 scoring five. Compare those seven with the 17 omitted abstracts in the review index before accepting the rule. |
| Figures | The [source experiment](figures-experiment.md) found candidates for nine of ten papers through each of HTML and LaTeX. Prefer HTML, then LaTeX, with reviewer-selected PDF crops as a fallback. This batch used five HTML figures and five labelled illustrations. Wait for the reuse and illustration decisions in #10. Check conflicting credits on DistillCast before reuse. |
| Hosting | The owner chose GitHub Actions and GitHub failure notifications. Use environment secrets. Keep private content and credentials out of logs. Check access to arXiv, monitor missed days and test reruns. The prototype used a local endpoint. Remote operation still needs a priced model and a provider spending limit (#2). |

## Review record

Open `.scratch/paper-deck-app/prototype-review/index.html` locally for the saved slides, papers and selection. The table follows selection order. Generation seconds sum the recorded per-paper steps. AI minutes come from the first review. The final column is for the owner's actual review including edits.

| Paper version | Input tokens | Output tokens | Generation (s) | AI review (min) | Human review (min) |
| --- | ---: | ---: | ---: | ---: | ---: |
| DistillCast 2612.05292v1 | 11,456 | 982 | 38.36 | 5.4 | — |
| Spiked-Wishart QDA 2612.05668v1 | 20,706 | 1,237 | 48.51 | 7.9 | — |
| USC AIHub 2612.06141v1 | 9,671 | 1,397 | 43.71 | 5.6 | — |
| ORGWorld 2612.04464v1 | 30,094 | 1,055 | 40.14 | 5.7 | — |
| BankGateBench 2612.04538v1 | 20,268 | 1,134 | 41.79 | 6.1 | — |
| AudioAgentBench 2612.04598v1 | 16,084 | 1,359 | 37.88 | 6.9 | — |
| MARPA 2612.04820v1 | 26,191 | 1,088 | 39.10 | 6.7 | — |
| LongMemOS 2612.04831v1 | 12,899 | 1,176 | 42.58 | 6.7 | — |
| Copanion 2612.04936v1 | 25,194 | 1,102 | 40.38 | 6.2 | — |
| TraceWitness 2612.05074v1 | 19,579 | 1,128 | 32.73 | 6.3 | — |
| **Total** | **192,142** | **11,658** | **405.19** | **63.5** | **—** |

**Dollar cost is unknown for each deck.** The subscription had no per-token rates. For rates in USD per million tokens, estimate each row as `(input tokens × input rate + output tokens × output rate) / 1,000,000`. This covers deck writing alone. Measure again with the production model.

## Corrections to check against the papers

The notes combine both reviews, including optional wording changes. They are proposed edits to the saved drafts. The local evidence is in `review-run.json`, `review.md` and each deck's `ai-review.md` beside the review index, plus `ralph/logs/review9-second-opinion/<version>.md`.

- **TraceWitness — hold publication.** Slide 6 compares 95.10% from §5.4 with 94.76% from a different test in §5.5. Table 7 gives the matching evaluator 93.81%, below the full-credit baseline of 94.76%. Remove or correct the comparison. Label the natural-error caveat as an inference. Slide 5 measures semantic similarity. Disclose RECAST's extra inputs and shared authors. Label slide 3 as a hypothetical timeline and avoid assuming the answer was correct. Restore lost hyphens in the abstract.
- **DistillCast.** On slides 5–7 identify 183% as the best pooled gain across four backbones on MeteoNet. DiffCast gained about 8%. Explain separate 16×16 pooling of each field and acknowledge pixel-level gains. Drop the unmeasured probability comparison. Credit both on-policy sampling and teacher correction. Add the reward ranking of native and corrected candidates to the figure caption. Check the capitalization of WenXiao Zhao against the byline.
- **Spiked-Wishart QDA.** In slide 6 separate weak embeddings from the predictive approximation. Mention the narrow ImageNet-A loss on DINO-v2 too. Restore fixed within-class sample order for Proposition 1 and the flat mean prior for Lemma 1. Name the generative and discriminative branches on slide 2. Distinguish ten benchmarks from ten tasks on slide 5.
- **USC AIHub.** Name the University of South Carolina. The coding agent passed fewer tasks in both runs (41.5% and 47.6% versus 92.1%). Separate the architecture and independent workloads in slides 2–3 and include the coding test. The SciQ gain was five of 99 questions without established significance. Limit the last slides' caveat to production load and describe mixed-workload testing as future work.
- **ORGWorld.** On slide 3 the agent must find the handbook and may receive tasks later. The concurrency comparison excluded the strongest two models and effects varied. On slide 6 distinguish editorial deployment cautions from author limitations, acknowledge alternative setups and repeated trials, and describe results as reproducible. Add descriptive figure alt text.
- **BankGateBench.** Both passes suggested wording changes only. Remove the duplicated steps or revise the caption. Mention irrelevant messages alongside pressure. Label the extra workload, policy and outcome cautions as editorial observations. The best two scores were close (46.6% and 46.2%).
- **AudioAgentBench.** Specify the API versions tested and qualify the judge labels with the small human audit. Count 60 sessions per system, 420 total and 408 in the diagnostic subset. Define turns without expected or actual calls. Remove the duplicate method diagram or improve its caption and alt text. Table 3 and Figure 5 disagree on one gain. The deck follows the table.
- **MARPA.** The user-context gain of 0.47 was inconclusive on the primary test (adjusted p = .346, Table 3b). Qualify slides 5 and 7. Show 3.20 to 4.31 out of five on the cover. Identify the screening inference as editorial and fix the abstract's visible math delimiters.
- **LongMemOS.** Slide 5 lists evaluation sets. Remove the proposed-method labels and disclose model judging for 9,286 of 10,957 items. Attribute scores to LongMemOS. Slide 6 leaves out missing evidence in 60 of 90 multi-hop failures. Avoid assigning blame to the reader on LoCoMo and mention ties in four of five groups. Slide 7 should describe linking a bridge fact to updated evidence.
- **Copanion.** Draw the iterative search loop on slides 2–3 and show evidence registration across the workflow. Include the strongest paper-review baseline (3.14) in the table. Disclose the shared agent and automated reviewer model. Separate time overruns from steering limitations.

The first pass reported missing DistillCast appendices A–E and partly legible Copanion pages 32–40. Record the human findings and decisions in the [spec](spec.md#open-items) before closing #9.

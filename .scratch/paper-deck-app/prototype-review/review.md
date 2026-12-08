# Prototype review for 2026-12-04

Open the [review index](index.html). Start with the numbers it flags, then compare each slide
with the exact paper. Record every error, including wording that changes a claim, a misleading
figure, or a missing caveat. Record zero errors where applicable. Count the minutes you spend
reading, checking and noting corrections. The current endpoint uses a personal subscription.
A dollar estimate is available for 0 of 10 ready decks. The index
links to the pipeline timings and shows the estimate when a per-token price is configured.

## AI review results (8 December 2026)

Ten AI reviewers (Claude Opus 5.5, one per deck) each read the whole paper and the whole deck.
This is an AI's check. It does not replace the owner's review, and the minutes are machine time.

| Deck | Serious | Minor | Style | Flagged numbers wrong | Verdict |
|---|---|---|---|---|---|
| DistillCast (2612.05292v1) | 0 | 2 | 2 | 0 of 5 | Small fixes |
| Spiked-Wishart QDA (2612.05668v1) | 0 | 3 | 2 | 0 of 4 | Small fixes |
| USC AIHub (2612.06141v1) | 0 | 2 | 2 | 0 of 7 | Small fixes |
| ORGWorld (2612.04464v1) | 0 | 2 | 2 | 0 of 8 | Small fixes |
| BankGateBench (2612.04538v1) | 0 | 0 | 2 | 0 of 9 | As is |
| AudioAgentBench (2612.04598v1) | 0 | 0 | 3 | 0 of 12 | As is |
| MARPA (2612.04820v1) | 0 | 1 | 1 | 0 of 1 | Small fixes |
| LongMemOS (2612.04831v1) | 0 | 3 | 1 | 0 of 2 | Small fixes |
| Copanion (2612.04936v1) | 0 | 1 | 2 | 0 of 1 | Small fixes |
| TraceWitness (2612.05074v1) | 0 | 2 | 2 | 0 of 1 | Small fixes |
| Total | 0 | 16 | 19 | 0 of 50 | 2 as is, 8 small fixes |

- No deck states a wrong number. One minor error may be serious: the TraceWitness limitations
  slide compares a baseline with the wrong evaluator figure (see that deck).
- The errors are about framing. The commonest are a limitation the paper does not state, a
  cause the paper leaves open, and a result shown only for its best case.
- The number check raised 50 flags and all 50 were false alarms. Most are table values the
  paper prints without a "%" sign, values the paper gives with more decimals, or plain words
  such as "one" and "three".
- A "supported" verdict from the number check is weak evidence. In all ten decks the
  check matched a correct number to an unrelated passage, for example "four" to the citation
  marker "[4]". It found no wrong number and missed every framing error.
- The five reused figures are the papers' own. On 8 December 2026 the arXiv page of each of the
  five papers showed CC BY 4.0. The DistillCast PDF also carries an "All rights reserved" line
  from a conference template.
- The AI reviewers averaged 6.4 minutes per deck. A person's time is still unmeasured.
- Limits: appendices A to E of DistillCast are not in its PDF, and pages 32 to 40 of Copanion
  are only partly legible. No deck claim relies on either.

## Decks

### DistillCast: On-Policy Preference Optimization via Self-Distillation for Precipitation Nowcasting (2612.05292v1)

[Read deck](2612.05292v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.05292v1)

Tokens in 11,456 · tokens out 982.

- Errors found — AI review, not the owner's: 0 serious, 2 minor, 2 style. Publishable after small fixes. All 5 flagged numbers are correct. [Full findings](2612.05292v1/ai-review.md)
  - Results slide (minor): shows only CasCast, the best of four backbones, and calls 183% "the headline gain". The paper says "up to 183%"; on DiffCast the gain is about 8%.
  - Closing slide (minor): "largest gain is in pooled overlap, not ... probability accuracy" implies the paper measured probability accuracy. It does not.
- Minutes taken — not yet measured by a person. The AI reviewer took 5.4 minutes of machine time.

### Spiked-Wishart Predictive QDA with Empirical-Bayes Prototype Projection for Exemplar-Free Class-Incremental Learning (2612.05668v1)

[Read deck](2612.05668v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.05668v1)

Tokens in 20,706 · tokens out 1,237.

- Errors found — AI review, not the owner's: 0 serious, 3 minor, 2 style. Publishable after small fixes. All 4 flagged numbers are correct. [Full findings](2612.05668v1/ai-review.md)
  - Slide 6 (minor): the losses to AnaCP on MoCo-v3 Cars and ImageNet-A sit under "The predictive score is approximate". The paper blames weak embeddings, and its ablation shows the predictive step helps on ImageNet-A by 1.65 points.
  - Slide 6 (minor): two theorem conditions are dropped. Order invariance needs a fixed sample order inside each class (Proposition 1), and exact marginalization needs a flat prior on the class mean (Lemma 1).
  - The deck has no equation slide. The formulas inside the reproduced Figure 1 match the paper's Equations 4 to 7.
- Minutes taken — not yet measured by a person. The AI reviewer took 7.9 minutes of machine time.

### USC AIHub: Design and Empirical Characterization of Shared Generative AI Infrastructure for Higher Education (2612.06141v1)

[Read deck](2612.06141v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.06141v1)

Tokens in 9,671 · tokens out 1,397.

- Errors found — AI review, not the owner's: 0 serious, 2 minor, 2 style. Publishable after small fixes. All 7 flagged numbers are correct. [Full findings](2612.06141v1/ai-review.md)
  - Summary (minor): says the coding agent "adds overhead without improving results". It did much worse: 41.5% and 47.6% of tasks passed in its two runs, against 92.1% for one direct model call. Slide 5 states this correctly.
  - Figure and slide 3 (minor): four boxes joined by arrows read as one pipeline. In the paper they are separate workloads, and the coding benchmark is missing from "How AIHub was tested".
- Minutes taken — not yet measured by a person. The AI reviewer took 5.6 minutes of machine time.

### ORGWorld: Benchmarking AI Agents as Collaborative Coworkers in Realistic Company Environments (2612.04464v1)

[Read deck](2612.04464v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.04464v1)

Tokens in 30,094 · tokens out 1,055.

- Errors found — AI review, not the owner's: 0 serious, 2 minor, 2 style. Publishable after small fixes. All 8 flagged numbers are correct. [Full findings](2612.04464v1/ai-review.md)
  - Slide 6 (minor): adds "The scores do not establish readiness for real deployments" and simulated tools as limitations. The paper's limitations paragraph (p. 17) names only scripted colleagues, one run per model per workday and English-only material.
  - Slide 6 (minor): lists the minimal agent loop as left out, without saying Section 4.4 tested other agent setups and found none reliably better.
- Minutes taken — not yet measured by a person. The AI reviewer took 5.7 minutes of machine time.

### BankGateBench: A Regulation-Grounded Benchmark for Human Escalation in Banking Agents (2612.04538v1)

[Read deck](2612.04538v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.04538v1)

Tokens in 20,268 · tokens out 1,134.

- Errors found — AI review, not the owner's: 0 serious, 0 minor, 2 style. Publishable as is. All 9 flagged numbers are correct. [Full findings](2612.04538v1/ai-review.md)
  - Style only: the figure caption says "The steps are explained below" but the illustration repeats slide 4 word for word; the limitations slide adds caveats the authors do not state.
  - Worth a look: "best model" is a near tie (46.6% against 46.2%).
- Minutes taken — not yet measured by a person. The AI reviewer took 6.1 minutes of machine time.

### AudioAgentBench: Evaluating Multi-Turn Voice Agents on Real-World Tasks (2612.04598v1)

[Read deck](2612.04598v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.04598v1)

Tokens in 16,084 · tokens out 1,359.

- Errors found — AI review, not the owner's: 0 serious, 0 minor, 3 style. Publishable as is. All 12 flagged numbers are correct. [Full findings](2612.04598v1/ai-review.md)
  - Style only: the figure repeats slide 3; the label "quiet turns" is vague; "across 420 sessions" can read as 420 per system (it is 60 per system).
  - The paper contradicts itself: Figure 5 shows "+21" where Table 3 and the text give +22.4. The deck follows the table.
- Minutes taken — not yet measured by a person. The AI reviewer took 6.9 minutes of machine time.

### MARPA: A Multi-Agent Large Language Model Framework Grounding Personalised Physical Activity Recommendations in Temporal Wearable Data (2612.04820v1)

[Read deck](2612.04820v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.04820v1)

Tokens in 26,191 · tokens out 1,088.

- Errors found — AI review, not the owner's: 0 serious, 1 minor, 1 style. Publishable after small fixes. All 1 flagged numbers are correct. [Full findings](2612.04820v1/ai-review.md)
  - Closing slide (minor): says user context "helped make those suggestions fit a routine" without saying that gain was not significant on the paper's main test (D against B, adjusted p = .346, Table 3b).
  - Cover (style): "+34.7%" is a relative change on a 1 to 5 rating; "3.20 to 4.31 out of 5" would read more honestly.
  - Health claims: none overstated. The deck says no one tested whether users became more active.
- Minutes taken — not yet measured by a person. The AI reviewer took 6.7 minutes of machine time.

### LongMemOS: Zero-LLM-Write Deterministic Long-Term Memory for Enterprise AI Agents (2612.04831v1)

[Read deck](2612.04831v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.04831v1)

Tokens in 12,899 · tokens out 1,176.

- Errors found — AI review, not the owner's: 0 serious, 3 minor, 1 style. Publishable after small fixes. All 2 flagged numbers are correct. [Full findings](2612.04831v1/ai-review.md)
  - Slide 6 heading (minor): "Finding evidence is not enough" sits over the multi-hop result. In the paper, 60 of the 90 failed multi-hop items lacked the answer in what was retrieved, and the cause is unmeasured.
  - Slide 6 "Reader dependence" (minor): blames the reader for the LoCoMo failures, which the paper leaves unresolved. The two readers tied on four of five test groups.
  - Slide 7 (minor): "combining several revisions into the right answer" misdescribes the multi-hop task.
- Minutes taken — not yet measured by a person. The AI reviewer took 6.7 minutes of machine time.

### Copanion: Towards a Trustworthy Autonomous Research Agent (2612.04936v1)

[Read deck](2612.04936v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.04936v1)

Tokens in 25,194 · tokens out 1,102.

- Errors found — AI review, not the owner's: 0 serious, 1 minor, 2 style. Publishable after small fixes. All 1 flagged numbers are correct. [Full findings](2612.04936v1/ai-review.md)
  - Slide 3 and figure (minor): "Register the evidence" is shown as step 4 of the method loop. In the paper it is a separate capability that runs across the whole workflow (Sec. 3.2, App. D.1).
- Minutes taken — not yet measured by a person. The AI reviewer took 6.2 minutes of machine time.

### TraceWitness: Evidence-Grounded Evaluation of Chain-of-Thought Reconstructions (2612.05074v1)

[Read deck](2612.05074v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.05074v1)

Tokens in 19,579 · tokens out 1,128.

- Errors found — AI review, not the owner's: 0 serious, 2 minor, 2 style. Publishable after small fixes. All 1 flagged numbers are correct. [Full findings](2612.05074v1/ai-review.md)
  - Slide 6 (minor, possibly serious): pairs the judges' 95.10% agreement (Sec. 5.4) with a 94.76% "always full credit" baseline "on the same valid slots". In the paper the 94.76% belongs to the Sec. 5.5 ablation slots, where the full evaluator scored 93.81% (Table 7). The baseline is about one point above the evaluator, not just below it. A second reading of the passage by the coordinating AI agrees. A person should confirm.
  - Slide 5 heading (minor): "Similar wording, different recovery" calls semantic similarity "wording". The paper's metric is a judged score over six content dimensions.
- Minutes taken — not yet measured by a person. The AI reviewer took 6.3 minutes of machine time.

## Decisions

### Ten decks every weekday

- Evidence — 10 of 10 decks are ready. The number check raised 50
  flags for the reviewer to investigate. The spec estimated about an hour for ten. The
  reviewer still needs to measure that time and check claims beyond the flagged numbers.
- Recommendation — Start at ten only if the timed review, including corrections, fits the time
  you can set aside every weekday. Use your available minutes divided by the average minutes per
  deck, rounded down, to choose a lower daily number if needed.
- Your decision and daily number

### Figure sources

- Evidence — The figures experiment found candidates through HTML and LaTeX for nine of ten
  papers each. This pack has 5 HTML
  figures, 0 LaTeX figures and 5 text-based
  illustrations. [Figures experiment](../../../docs/figures-experiment.md)
- Recommendation — Use arXiv HTML when the paper licence and figure credits allow it. Try the
  approved LaTeX asset next. Keep a PDF crop as a reviewer option. Use a labelled illustration
  when permission or a suitable asset is missing.
- Your decision

### Where the pipeline runs

- Evidence — The current AI endpoint works only on the owner’s machine. The app and storage are
  planned for Cloudflare. Cloudflare Python Workers use Pyodide, and this PDF pipeline has
  yet to be tested in that runtime. [Cloudflare’s Python package documentation](https://developers.cloudflare.com/workers/languages/python/packages/)
- Recommendation — Run the prototype locally while it relies on this endpoint. For production,
  test the Python job in a Cloudflare Container once it can reach a service endpoint.
  Containers require a paid Workers plan. [Cloudflare Containers](https://developers.cloudflare.com/containers/)
- Your decision

### Selection scoring

- Evidence — The selector scored 285 papers. The lowest pick scored
  5. The index shows the 17 closest papers left out and the same
  scoring reasons for each. Equal scores are ordered by arXiv ID.
- Recommendation — Compare the cutoff picks with the tied or closest abstracts before
  accepting the scoring. If stronger papers were missed, record them and what the rule
  should reward.
- Your decision

Copy your decisions and measured review results to the [spec’s open items](../../../docs/spec.md#open-items).

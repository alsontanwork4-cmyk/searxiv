# Prototype review for 2026-12-04

Open the [review index](index.html). Start with the numbers it flags, then compare each slide
with the exact paper. Record every error, including wording that changes a claim, a misleading
figure, or a missing caveat. Record zero errors where applicable. Count the minutes you spend
reading, checking and noting corrections. The current endpoint uses a personal subscription.
A dollar estimate is available for 0 of 10 ready decks. The index
links to the pipeline timings and shows the estimate when a per-token price is configured.

## Decks

### DistillCast: On-Policy Preference Optimization via Self-Distillation for Precipitation Nowcasting (2612.05292v1)

[Read deck](2612.05292v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.05292v1)

Tokens in 11,456 · tokens out 982.

- Errors found (slide, problem, correction or source passage)
- Minutes taken

### Spiked-Wishart Predictive QDA with Empirical-Bayes Prototype Projection for Exemplar-Free Class-Incremental Learning (2612.05668v1)

[Read deck](2612.05668v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.05668v1)

Tokens in 20,706 · tokens out 1,237.

- Errors found (slide, problem, correction or source passage)
- Minutes taken

### USC AIHub: Design and Empirical Characterization of Shared Generative AI Infrastructure for Higher Education (2612.06141v1)

[Read deck](2612.06141v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.06141v1)

Tokens in 9,671 · tokens out 1,397.

- Errors found (slide, problem, correction or source passage)
- Minutes taken

### ORGWorld: Benchmarking AI Agents as Collaborative Coworkers in Realistic Company Environments (2612.04464v1)

[Read deck](2612.04464v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.04464v1)

Tokens in 30,094 · tokens out 1,055.

- Errors found (slide, problem, correction or source passage)
- Minutes taken

### BankGateBench: A Regulation-Grounded Benchmark for Human Escalation in Banking Agents (2612.04538v1)

[Read deck](2612.04538v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.04538v1)

Tokens in 20,268 · tokens out 1,134.

- Errors found (slide, problem, correction or source passage)
- Minutes taken

### AudioAgentBench: Evaluating Multi-Turn Voice Agents on Real-World Tasks (2612.04598v1)

[Read deck](2612.04598v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.04598v1)

Tokens in 16,084 · tokens out 1,359.

- Errors found (slide, problem, correction or source passage)
- Minutes taken

### MARPA: A Multi-Agent Large Language Model Framework Grounding Personalised Physical Activity Recommendations in Temporal Wearable Data (2612.04820v1)

[Read deck](2612.04820v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.04820v1)

Tokens in 26,191 · tokens out 1,088.

- Errors found (slide, problem, correction or source passage)
- Minutes taken

### LongMemOS: Zero-LLM-Write Deterministic Long-Term Memory for Enterprise AI Agents (2612.04831v1)

[Read deck](2612.04831v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.04831v1)

Tokens in 12,899 · tokens out 1,176.

- Errors found (slide, problem, correction or source passage)
- Minutes taken

### Copanion: Towards a Trustworthy Autonomous Research Agent (2612.04936v1)

[Read deck](2612.04936v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.04936v1)

Tokens in 25,194 · tokens out 1,102.

- Errors found (slide, problem, correction or source passage)
- Minutes taken

### TraceWitness: Evidence-Grounded Evaluation of Chain-of-Thought Reconstructions (2612.05074v1)

[Read deck](2612.05074v1/index.html) · [Exact paper](https://arxiv.org/abs/2612.05074v1)

Tokens in 19,579 · tokens out 1,128.

- Errors found (slide, problem, correction or source passage)
- Minutes taken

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

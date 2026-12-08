# AI review: LongMemOS: Zero-LLM-Write Deterministic Long-Term Memory for Enterprise AI Agents (2612.04831v1)

## Verdict

The numbers are right. All 35 values the number check extracted match the paper, including the 2 it marked "suspicious" (155 and 8.16, both in the paper). The method slides (3 and 4) follow Section 2 closely, and the results table (slide 5) copies Table 2 correctly, with a footnote that hedges the way the paper does. The problems are about framing, not facts. Slide 6 and the closing takeaways tell a cleaner story than the paper: "retrieval finds the evidence, then the reader or the synthesis step fails". The paper deliberately leaves that unproven. One takeaway also describes the multi-hop task loosely. No slide would leave a reader believing a false number or a false method detail.

- SERIOUS: 0
- MINOR: 3
- STYLE: 1

Publishable after small fixes

## Errors

| Slide | What the deck says | What the paper says (with page or section) | Severity |
|---|---|---|---|
| 6 (limitations: heading over the "Multi-hop conflicts" caveat) | Heading "Finding evidence is not enough", placed over "MemoryAgentBench scored 91/100 on single-hop conflicts but 10/100 on multi-hop conflicts." | For the multi-hop failures the paper does not show that the evidence was found. Sec. 6, item 3 (p. 7): of the 90 failed CR-MH items, "30 dossiers contained a qualifying literal reference-answer match (≥ 4 characters) and 60 dossiers did not", and the "causal contributions of retrieval, synthesis, and version propagation remain unmeasured". The caveat's own second sentence hedges correctly, but the heading suggests the opposite for this result. The heading is fair for the LoCoMo finding, but not for the multi-hop finding. | MINOR |
| 6 ("Reader dependence" caveat) | "For 155 of 156 failed adversarial LoCoMo questions, the reader already had all annotated gold turns. In a separate paired test holding retrieval inputs fixed, switching readers changed the mean score on a 25-item long-range understanding slice by 8.16 percentage points." | Every fact here is correct: Sec. 6 item 1 (p. 7), Sec. 5.2 (p. 6), Table 6 (p. 9). The label goes further than the paper. (a) The paper declines to blame the reader for the LoCoMo failures. It says "separating abstention gating from Reader generation behavior requires paired counterfactual tests", and its causal counts "remain unresolved (null)" (Sec. 6, p. 7). (b) 8.16 pp is the only one of five MemoryAgentBench strata where the two readers differed. The other four tied, and over all 225 paired items the gap was 0.28 pp (69.18% vs 69.46%, Table 6). The paper does conclude that this rules out "any general claim of reader independence" (Sec. 5.2), so the main message survives. | MINOR |
| 7 (outro, takeaway 2) | "Explicit version links preserve old records, but combining several revisions into the right answer remains a weak spot." | The weak spot is MemoryAgentBench CR-MH, multi-hop conflict resolution, at 10/100 (Table 2, p. 5; Sec. 4.3, p. 6: "Multi-hop conflict resolution remains a clear limitation of our frozen binary"). The paper describes the task as chaining a "first-hop bridge" with "second-hop updated evidence" (Sec. 6 item 3, p. 7), not as combining several revisions of one fact. It also does not place the failure in the combining step: retrieval, synthesis and version propagation are "unmeasured". | MINOR |
| 6 ("Multi-hop conflicts" caveat) | "MemoryAgentBench scored 91/100 on single-hop conflicts but 10/100 on multi-hop conflicts." | LongMemOS scored 91/100 on CR-SH (factconsolidation_sh_262k) and 10/100 on CR-MH, on MemoryAgentBench (Table 2, p. 5; Sec. 4.3, pp. 5–6). The benchmark is the test, not the system that scored. Numbers correct; subject wrong. | STYLE |

**Checked and correct (no error):**
- **Cover:** title, author "Yi Wang", and the hero stat "0 LLM or learned embedding calls per write". Sec. 2.1, p. 2: "executes zero LLM calls, zero learned embedding computations, and zero outbound network calls".
- **Summary line:** correct.
- **Slide 3, model-assisted ingestion:** the description matches the abstract and Introduction item 2, "Lossy Iterative Rewriting" (p. 2).
- **Slide 3, LongMemOS description:** "single Rust executable … encrypted local ledger … optional consolidation runs off the write path" matches the abstract and Sec. 2.1–2.2.
- **Slide 3 takeaway:** matches Sec. 5.1 (p. 6): "host compute, storage, Reader, and Judge costs are accounted separately".
- **Slide 4, Append:** server sequence number, verbatim storage, and splitting at UTF-8 boundaries above 32 KiB all match Sec. 2.1.
- **Slide 4, Filter and rank:** scope, ABAC and as_of pre-filtering, then lexical, graph-anchor, cross-lingual and temporal signals, match Sec. 2.2.
- **Slide 4, Resolve revisions:** supersedes chains separating Active from Superseded records match Sec. 2.2.
- **Slide 4, Answer and verify:** the verify endpoint with byte span and an independently retained SHA-256 digest matches Sec. 2.1. The LLM reader matches Table 1.
- **Slide 5:** all 12 values match Table 2 (p. 5) and Secs. 4.1–4.4.
- **Slide 5 footnote:** 500 + 500 + 1,986 + 900 + 5,000 + 2,071 = 10,957, matching Table 2. The reuse of the 500 IDs matches Sec. 4.1. The statement that external systems were "not … matched comparisons" matches Sec. 4 and the Table 3 caption.
- **Slide 6, "Audit scope":** matches Sec. 3 item 3 (p. 4): offline verification of published judgments is distinct from "independent replay of unpublished raw prompt transcripts". It also matches the Sec. 4 "did not rerun external systems under a shared protocol".
- **Outro takeaways 1 and 3:** supported by the abstract, Introduction items 1–2, and Sec. 6 item 1.

## Flagged numbers

| Path | Value | Verdict | Where in the paper |
|---|---|---|---|
| /slides/5/caveats/1/detail | 155 | CORRECT | Sec. 6, item 1 (p. 7): "Across the 156 failed items, the historical Reader dossier already contained all annotated gold turns for 155 items, with zero reader token-budget truncations." |
| /slides/5/caveats/1/detail | 8.16 | CORRECT | Sec. 5.2 (p. 6): "On the fifth stratum, LRU (long-range understanding/summarization), Gemini Flex outperformed Flash by +8.16 pp (65.54% vs. 57.38%)". Table 6 (p. 9): LRU, n = 25, Δ −8.16 pp. The deck's unit, percentage points, is right. |

Both values appear in a plain `pdftotext` extraction of the PDF. "155 items" and "+8.16 pp" are set in bold in the paper, which is the likely reason the checker missed them. That is a checker problem, not a deck problem.

## What the number check missed

- **No misattached numbers.** Every value marked "supported" is attached to the right quantity in the deck. 75.92% appears twice in slide 5, once for PersonaMem-v2 and once for MemoryAgentBench. That is not a copy error: the paper reports 75.92% for both, the PersonaMem-v2 open-ended mean and the MemoryAgentBench micro-average (Table 2).
- **Several "supported" verdicts rest on accidental matches:**
  - `/slides/5/caveats/0/detail`, value "10": matched the citation marker "BEAM [10]", not the result. The real support is Table 2: "CR-MH 10/100 (10.00%)".
  - `/slides/5/caveats/1/detail`, value "25": matched "four 25-item MemoryAgentBench strata", the four strata where the readers tied. The deck's 25 refers to the fifth, LRU stratum (Table 6, n = 25). The value is right, but the cited passage describes different data.
  - `/slides/0/heroStat/value`, value "0": matched the word "Zero" in the title. The real support is Sec. 2.1, "executes zero LLM calls, zero learned embedding computations".
  - "UTF-8" and "SHA-256" were counted as numbers. That is harmless but inflates the count.
- **Framing errors with no wrong number:** all four rows in the Errors table. Slide 6's heading and the "Reader dependence" label suggest a causal story the paper leaves open. The outro's "combining several revisions" misdescribes the CR-MH task. A number check cannot see any of these.
- **Missing context:** the 8.16 pp reader effect is correct but is the largest of five strata. The tie on the other four, and the overall −0.28 pp, are absent from the deck. Only a reading of Table 6 shows this.
- **Metadata not checked:** the cover date. See Notes.

## Figure slide

- **Which figure:** `figure.svg` is the paper's Figure 1 (p. 3), "Architecture of LongMemOS". I rendered the SVG and compared it with the PDF. It has the same title strip, "LongMemOS: Decoupled Zero-LLM-Write Deterministic Memory Architecture". It has the same five boxes: the agent runtimes and UAMP data plane; the write path "0-LLM, 0-Embedding, 0-Network" with its 5 numbered items; the read path and asynchronous consolidation with its 5 items; local encrypted storage; and the isolated control plane and audit studio. It has the same arrow labels: "Ingest (0 LLM)", "Indexed Truth" and "Recall + Verify". The SVG is 650.52 × 324.864 pt, ratio 2.0024, which matches the deck's `aspectRatio`. Nothing is added or missing.
- **Caption:** "The figure shows how local ingestion, retrieval and management use separate paths." This is a fair, shortened paraphrase of the paper's caption. The paper's caption says the write path does "zero-LLM, zero-embedding local ingestion", and that "multi-path retrieval, version resolution, and isolated control-plane management operate without routing data-plane traffic through the studio". The heading "How LongMemOS stores and retrieves information" is accurate.
- **Credit:** the attribution names the right author, title, figure number and arXiv link. I could not confirm the CC BY 4.0 licence offline, because the PDF does not print a licence.
- **Honesty:** the figure is described honestly. It is an architecture diagram and the deck presents it as one, without claiming it shows results.

## Notes for a human reviewer

- **Severity calls.** The two slide-6 MINOR rows are judgement calls about framing. A lenient reviewer could treat the "Reader dependence" row as acceptable, because the paper itself says the result rules out "any general claim of reader independence" (Sec. 5.2). The rule I applied: a label should not assign a cause that the paper explicitly says is unresolved (Sec. 6, p. 7).
- **Cover date.** The deck shows 2026-12-03, the arXiv v1 stamp ("3 Dec 2026", p. 1 margin). The paper's own title page says "November 28, 2026". Neither is wrong; pick one convention for the site.
- **Licence.** The deck claims CC BY 4.0. That is not visible in the PDF and needs checking on the arXiv abstract page. I did not use the network.
- **Tension inside the paper (not a deck error).** Sec. 6 item 1 says the historical Reader dossier held all gold turns for 155 of 156 failed LoCoMo Cat 5 items. The independent replay on the same page found only 122 of 160 gold turns (76.25%) at K = 20 and 141 of 160 (88.125%) at K = 100. The paper does not say how deep the historical dossier was, so the two figures cannot be reconciled from the text. The deck repeats the 155/156 claim faithfully.
- **"One frozen engine."** The engine digest is shared across all six sets (Sec. 3 item 1). The evaluation harness commits differ per benchmark (Table 1). The LongMemEval reader ID ("deepseek-v4-1-flash-261017") also differs from the other four ("deepseek-v4.1-flash-1017"), and the paper says alias equivalence "is not separately proven". The deck's footnote speaks only of the engine, so it is correct, but "one frozen engine" should not be read as one identical setup everywhere.
- **Suggested small fixes:**
  - Rename the slide-6 heading or move the multi-hop caveat out from under it.
  - Change "Reader dependence" to something like "Reader sensitivity", and add "readers tied on the other four strata (−0.28 pp overall)".
  - Change the takeaway to "multi-hop conflict resolution (chaining an updated fact through another fact) remains a weak spot".
  - Make LongMemOS the subject of the 91/100 sentence.
- **Coverage.** I read all 10 pages of the paper as page images: the main text, Tables 1–6, Figures 1–4, and the references. There is no appendix. I also cross-checked a text extraction. No page was unreadable.
- **Shared scratch file.** No finding rested on the shared scratch text file. Every finding came from reading `paper.pdf` page images. I had used that file only to confirm exact wording and that 155 and 8.16 are present. I re-verified all of it against this folder's `paper.pdf`: pages 6–7 re-read as images, plus a fresh extraction written to my own scratch subfolder. It all comes from LongMemOS 2612.04831v1 itself.

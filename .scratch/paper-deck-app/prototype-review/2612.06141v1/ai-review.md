# AI review: USC AIHub: Design and Empirical Characterization of Shared Generative AI Infrastructure for Higher Education (2612.06141v1)

## Verdict

The deck is factually accurate. I checked all 40 numbers in evidence.json, the numbers inside the illustration, the title, the 12 authors, the date and every sentence. They match the paper in value and in context. The 7 numbers flagged as "suspicious" are all correct: the checker failed to match them, but each appears in the paper (Tables 2, 3 and 6, and the §5.2, §5.3 and §5.6 text) or is the ordinary word "one". The caveats are faithful too: provisional AI grading, cached tokens, caps rather than users, and the gateway being bypassed. No error would leave a reader believing something false about the paper's results. What remains is framing:
- The one-line summary understates how much worse the coding agent did.
- The "method diagram" shows independent workloads as a sequential pipeline.
- Two wordings are a little broader than the paper.

Counts: **SERIOUS 0 / MINOR 2 / STYLE 2**

Publishable after small fixes

## Errors

| Slide | What the deck says | What the paper says (with page or section) | Severity |
|---|---|---|---|
| Deck summary (top-level `summary`) | "benchmarks show … when a coding agent adds overhead without improving results" | The agent made results clearly worse, not merely "not better". Direct generation passed 151/164 (92.1%). Codex passed 68/164 (41.5%) in run 1 and 78/164 (47.6%) in run 2 (p. 4, §5.2 and Table 2). The abstract says direct generation is "outperforming the evaluated Codex configurations while requiring substantially less runtime" (p. 1). Slide 5's heading ("More tools, fewer passing solutions") gets this right, so only the summary is soft. Suggested fix: "adds overhead and passed fewer tasks". | MINOR |
| 2 (figure) and 3 (steps) | Slide 2 is headed "Method diagram" and slide 3 "How AIHub was tested". Four boxes are joined by downward arrows: "Route requests" → "Match the questions" → "Vary the evidence" → "Isolate the backend". | The paper describes separate workload families, not stages of one method (Abstract p. 1; §4.1–4.6, pp. 2–4). "Route requests" is the system architecture (§3.1, p. 2), not a test step. The backend load test "bypasses LiteLLM and Open WebUI" (§4.6, p. 4), so it does not follow on from the routing box as the arrow implies. The programming workload (HumanEval, direct generation vs Codex, §4.2 p. 2) is one of the paper's four workload families, but it is missing from this "how it was tested" overview (it appears later, on slide 5). | MINOR |
| 7 (limitations) | Caveat heading: "Production behavior is untested" | All of the workload benchmarks ran on the deployed service. MMLU latency "includes gateway and serving overhead" (§4.1, p. 2). What is missing is a production *load* test: "No … production gateway load test … is reported" (§7, p. 8), plus no real user arrivals and no mixed workloads. The caveat's detail text is accurate; only the heading is broader than the paper. Suggested: "Production load is untested". | STYLE |
| 8 (outro) | "Before sizing a campus service, repeat mixed-workload tests through the full stack…" | No mixed-workload or full-stack load test was run. The only load test was single-model, used fixed-length prompts and was backend-only (§4.6, p. 4; §7, p. 8). The paper lists "repeated, warmed-up full-stack and mixed-workload load tests through LiteLLM and Open WebUI" as future work (§7 "Future work", p. 8). "Repeat" can read as though such tests already exist. Suggested: "run repeated mixed-workload tests". | STYLE |

Checked and correct (no error), for the record:
- Cover: title, all 12 authors and their order (p. 1, and the PDF metadata), date 2026-12-03 (the arXiv stamp reads "3 Dec 2026"). "4 H100s … Installed in one server": "a single Lenovo server with four NVIDIA H100 80 GB accelerators" (§3.1, p. 2). "The load test covered one model backend": GPT-OSS-20B on vLLM only (§4.6, p. 4).
- Slide 3: every component role (§3.1, p. 2), the MMLU set-up and the counting of failures as unsuccessful (§4.1, p. 2), Table 1 figures (p. 4), the same Qwen model with and without retrieval (§4.3–4.4, p. 3), the vision conditions (§4.5, pp. 3–4) and the seven concurrency caps (§4.6, p. 4).
- Slide 4: every table cell (Table 3 p. 5; Table 4 p. 6; §5.3–5.4) and every footnote claim (Table 4 note; cross-document 0/12 → 1/12; latency 2.55 → 5.64 s).
- Slide 5: 151/164, 1.35 s, 68 and 78, 23.0 s (Table 2 and §5.2, p. 4); the cached-token caveat (§4.2, p. 2).
- Slide 6: 324, 14.18 ms, 5,456, 16.8×, 441.24 ms (Table 6 p. 7; §5.6 p. 6); caps are not users and the test bypassed the gateway (§4.6, p. 4).
- Slide 7: all three caveat details (§3.1, §4.3, §4.4, §7).
- Slide 8: takeaways 1 and 2 (§6 p. 7; Table 5 and §5.5, p. 6).

## Flagged numbers

| Path | Value | Verdict | Where in the paper |
|---|---|---|---|
| /slides/0/heroStat/label | one | CORRECT | Both uses of "one" in the label are supported. "Installed in one server": "hosted on a single Lenovo server with four NVIDIA H100 80 GB accelerators" (§3.1, p. 2). "The load test covered one model backend": "single-node backend load test" (§1 Contributions, p. 2) and "single-model serving … GPT-OSS-20B" against the local vLLM endpoint (§4.6, p. 4). |
| /slides/3/footnote | 2.55 | CORRECT | Table 3 (p. 5): outside-corpus baseline median 2.55 s. §5.3 (p. 4): "median latency rises from 2.55 to 5.64 s under RAG". |
| /slides/3/footnote | 5.64 | CORRECT | Same places: Table 3 (p. 5), outside-corpus RAG median 5.64 s, and §5.3 (p. 4). |
| /slides/4/before/text | 1.35 | CORRECT | Table 2 (p. 4): direct "Median generation time (s) 1.35". §5.2 (p. 4): "compared with 1.35 s for direct generation". |
| /slides/4/after/text | 23 | CORRECT | §5.2 (p. 4): "Codex's median runtime is 23.0 s". Table 2 (p. 4): 22.99 s, for the first full Codex run, as the deck says. |
| /slides/5/after/text | 441 | CORRECT | Table 6 (p. 7): c = 64, Med. TTFT 441.24 ms. §5.6 (p. 6): "Median TTFT rises from 14.18 to 441.24 ms". |
| /slides/6/caveats/0/detail | one | CORRECT | Not a numeric claim ("the effect of any one component"). The sentence is supported by §7 (p. 7): "Our model comparison is confounded by differences in model capacity, quantization or inference settings, serving engine, GPU assignment…". Also by §3.1 (p. 2): "the evaluations do not isolate hardware effects from model and serving-engine effects". |

Totals: 7 CORRECT, 0 WRONG, 0 UNVERIFIABLE. All 7 flags were false alarms.

## What the number check missed

- **No misused "supported" numbers.** I re-checked all 33 values marked "supported" in their deck context. Each is the right number attached to the right thing, and percentages agree with the underlying counts:
  - 93/99 = 93.9%, 98/99 = 99.0%, 195/201 = 97.0%
  - 14/96 = 14.6%, 51/96 = 53.1%
  - 5,455.95 / 324.33 = 16.8×
- **Several "supported" verdicts rested on unrelated passages.** The claims are right, but the checker would have passed them even if they were wrong:
  - `/summary` "four" was matched to the citation "[4]. Our SciQ study…". The real support is "four NVIDIA H100 GPUs" (Abstract, p. 1).
  - `/slides/0/heroStat/label` "one" (the second entry) was matched to "Table 1: MMLU results…".
  - `/slides/3/footnote` "1" was matched to "(1) how accuracy, answer coverage…". The real support is cross-document RAG "1 (8.3%)" (Table 4, p. 6; §5.4).
  - `/slides/4/before/label` "One" was matched to "Table 1…". The real support is "direct single-call GPT-OSS-20B code generation" (§4.2, p. 2).
  - `/slides/5/before/text` "14" was matched to "14/15 covered questions" (the SciQ section). The real support is Table 6, c = 1, Med. TTFT 14.18 ms (p. 7).
  - `/slides/3/rows/0/method` "99" was matched to the "99.0%" sentence. The real support is "99 covered questions" (§4.3, p. 3).

  The checker matches number strings, not meaning. A "supported" status from it does not show that a number is used correctly.
- **The checker does not read the illustration.** The SVG repeats slide 3's numbers (Five, 300, 92.7%, 91.3%, 0.62, two, seven). I checked them by hand and all are correct.
- **The errors the check could not catch contain no number:**
  - the summary's "without improving results" understatement
  - the implied pipeline in the method diagram, which also leaves out the HumanEval workload
  - the slide 7 heading "Production behavior is untested", broader than the paper
  - "repeat mixed-workload tests" on the outro

  All four are in the Errors table. None is SERIOUS.
- **The checker's false positives were ordinary English words** ("one" in "any one component") **and correct numbers it failed to find** (2.55, 5.64, 1.35, 23, 441). The last two are probably formatting mismatches: 23.0/22.99 in the paper vs "23" in the deck, and 441.24 vs "441".

## Figure slide

- **What it shows.** illustration.svg is four rounded text boxes stacked vertically and joined by downward arrows. Its text is word for word the same as the four step cards on slide 3: "Route requests", "Match the questions", "Vary the evidence", "Isolate the backend". It has no chart, data plot or architecture drawing.
- **Labelled as an illustration?** Yes, clearly:
  - the slide caption reads "Illustration, not from the paper. The steps are explained below."
  - `source.type` is "illustration"
  - the SVG's own `<title>` reads "How AIHub was tested. Illustration, not from the paper"

  Nothing presents it as the paper's own figure. The paper's real Figure 1 (p. 3) is a different system-architecture diagram.
- **Numbers and claims.** Every number in it (Five, 300, 92.7%, 91.3%, 0.62 seconds, two, seven) and every component name (Open WebUI, LiteLLM, Ollama, vLLM, Knowledge presets) is supported by the paper (§3.1, §4.1, §4.5, §4.6; Table 1). It contains nothing the paper does not support.
- **Match to the paper's content.** It partly misrepresents the structure, and this is counted as a MINOR error above:
  - The arrows imply a four-stage method in which routing feeds the question tests, which feed the evidence tests, which feed the backend test.
  - In the paper these are independent workload families, the first box is the system architecture rather than a test, and the backend test explicitly bypasses the routing layer (§4.6).
  - The HumanEval/Codex workload is missing from a figure titled "How AIHub was tested".
- **Value to the reader.** The figure repeats the next slide's text and adds no visual information. That is an editorial matter, not an accuracy one. A drawing of the real architecture (browser/API → LiteLLM/Open WebUI → Ollama/vLLM on GPUs 0–2), or four parallel workload boxes with no arrows, would fit the paper better.

## Notes for a human reviewer

- **Covered-SciQ retrieval gain.** Slide 4's heading "Retrieval helped where documents mattered" and the 93.9% → 99.0% row match the paper's own abstract ("RAG improves task success…"), so I did not count them as an error. But the paper also says "the five-question covered-set gain has not been established as statistically significant". It adds that the result "cannot isolate the causal contribution of retrieval because Qwen has strong pretrained science knowledge" (§5.3, pp. 4–5). The deck carries half of this caveat on slide 7 ("retrieving a passage does not prove the model used it") but not the significance point. A reviewer may want "small gain, not tested for significance" next to that row.
- **Whose documents.** The "Recent university documents" in the paper come from other institutions, not USC: UCLA, the University of Colorado, George Washington University, Columbia Law School, Princeton and Old Dominion (§4.4, p. 3). The deck's wording is accurate, but readers may assume they are USC's own documents.
- **"Nemotron led".** Nemotron leads on task success (92.7%), which is what the deck says. Qwen has the highest answer accuracy (95.6%) (Table 1, §5.1). Not an error, but the deck does not mention that the two metrics rank the models differently, and the paper's first takeaway rests on exactly that difference.
- **The 4 GPUs.** The evaluated configuration uses GPUs 0–2. GPU 3 hosted an image-generation stack that has been removed, and "No throughput or utilization claim is made for GPU 3" (§3.1, p. 2). The hero label's "Installed in one server" is accurate, so this is not counted.
- **Order of the vision conditions.** Slide 3 says the two vision models "saw original and modified images, then faced no-image conditions". The paper does not state the order in which the conditions ran (§4.5). This is trivial and not counted.
- **Coverage of the paper.** All 8 pages were read, including Tables 1–6 and Figures 1–5. The paper has no appendix. No pages were unreadable.

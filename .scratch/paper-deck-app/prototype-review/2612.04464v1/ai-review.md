# AI review: ORGWorld: Benchmarking AI Agents as Collaborative Coworkers in Realistic Company Environments (2612.04464v1)

## Verdict

The deck is accurate on every number. All 37 checked numbers match the paper, including the 8 the automatic check marked "suspicious". The results table, the concurrency comparison, the 17-of-56 failed workdays and the 40.8% / 14.8% unannounced-work split all trace to the paper's tables and text. The only problems are on the limitations slide (slide 6). It adds a caveat the paper does not state ("The scores do not establish readiness for real deployments"). It also lists the minimal agent loop as something the benchmark leaves out, without saying that the paper tested other scaffolds and found none reliably better. Two wording slips on slides 3 and 6 do not change the meaning. Nothing in the deck would leave a reader believing something false about the paper's results.

Counts: **SERIOUS 0 / MINOR 2 / STYLE 2**

Publishable after small fixes

## Errors

| Slide | What the deck says | What the paper says (with page or section) | Severity |
|---|---|---|---|
| 6 (limitations, "English-only simulation") | "the tools, handbook, and communication were simulated or English-only. The scores do not establish readiness for real deployments." | The paper's Limitations paragraph (p. 17, §5) lists three things: fixed colleague scripts, one run per environment, and "The handbook and all communication are in English." It never says the scores fail to establish deployment readiness, and it does not list simulated tools as a limitation. (The systems are simulated: p. 23, App. B, "No tool has side effects outside the simulation.") The paper's own conclusion points the other way: the results "reveal a substantial gap between current frontier agents and the reliability required" (abstract, p. 1). The added sentence is a reasonable inference, but the slide's heading presents it as something the paper says. | MINOR |
| 6 (limitations, "One run per workday") | "The main experiment used a common minimal agent loop and each model's default reasoning effort." It sits under the heading "What the benchmark leaves out". | Both facts are correct (p. 10, §4.1). But the paper does not list the minimal loop as a limitation. Section 4.4 and Table 7 (pp. 15–16) test planning tools, a reduced tool set, Hermes Agent and CUGA, and conclude that "neither additional scaffolding nor a narrower tool set reliably improves performance". The paper also reports some repeated runs (App. H, p. 33: Claude Fable 5.1 passes 50%, 40%, 40% across three repetitions; Tables 6–7 use three runs). The slide therefore implies a gap that the paper partly addresses. Reasoning effort was not varied, so that half of the caveat stands. | MINOR |
| 6 (limitations, "Scripted coworkers") | "Fixed responses make timing reproducible" | p. 17, §5: "This makes results reproducible and difficulty controllable". The paper says results, not timing. The agent's own timing runs on a simulated clock tied to wall-clock time (p. 8, §3.3), so "timing" is the slightly wrong word. The rest of the caveat ("test a defined coordination protocol") matches "the coordination track tests coordination under a fixed protocol". | STYLE |
| 3 (steps, "Start at 9 a.m.") | "The agent gets a company handbook and 106 tools … It gets no task list or worked examples." | The agent is not handed the handbook. It "is told only that the handbook exists in the 'Company Handbook' folder" (p. 5, §3.1; system prompt p. 24, App. B.1) and must read it with tools. The paper's wording is "No in-context examples, chain-of-thought instructions, or task-specific guidance are provided" (p. 10, §4.1). The CEO's project brief, which arrives early (09:06 in env. 101), does list the project's subtasks (p. 26, App. D). So "no task list" is true of the system prompt but not of the whole morning. The meaning mostly survives. | STYLE |

Claims checked and found correct (no error): the summary sentence; the cover hero stat (69.6%, p. 1 abstract and Table 3 p. 11); the authors (they match the PDF metadata and the Contributors section on p. 17; the printed byline is "ORGWorld Team"); the date 2026-12-02 (arXiv stamp on p. 1); 09:00–18:00 (p. 6, §3.2); 106 tools across nine systems (p. 5, Table 2); new rows and due dates as unannounced work (p. 3, p. 6); assign, follow up and relay in the coordination track (p. 7); the scoring rule, including action order, violations and unrequested changes (p. 9, §3.4); every value in the results table (Table 3, p. 11); "Thirteen models" below 20% (p. 3, and Table 3, which shows 13 models below 20.0); one run per model on 56 workdays (p. 10, §4.1); 42.2% → 30.6% for assistance, six models, ten workdays, three repetitions, coordination "barely changes" 48.9% vs 48.3% (p. 15, §4.3(d), Table 6, App. H p. 33); experts verified all 56 environments (p. 9, §3.5); 98.2% of checks and 17 of 56 workdays failed (Table 3; p. 16, §5; Table 11 p. 34); 40.8% of failures from 14.8% of checks (p. 13, §4.3(a); p. 17).

## Flagged numbers

| Path | Value | Verdict | Where in the paper |
|---|---|---|---|
| /slides/3/rows/0/values/1 | 98.2% | CORRECT | Table 3 (p. 11), Claude Fable 5.2, "Checks Passed (%) – Workday" = 98.2 |
| /slides/3/rows/1/values/1 | 95.8% | CORRECT | Table 3 (p. 11), Gemini 4 Carbon, Checks Passed Workday = 95.8 |
| /slides/3/rows/2/values/1 | 92.9% | CORRECT | Table 3 (p. 11), Claude Fable 5.1, Checks Passed Workday = 92.9 |
| /slides/3/rows/3/values/1 | 93.2% | CORRECT | Table 3 (p. 11), Kimi-K3.1-Pro, Checks Passed Workday = 93.2 |
| /slides/4/takeaway | ten | CORRECT | p. 15, §4.3(d): "on the same 10 workdays"; Table 6 caption "ablation on 10 environments"; App. H p. 33: "We randomly select 10 of the 56 environments" |
| /slides/4/takeaway | three | CORRECT | p. 15, §4.3(d): "six models with three repetitions per condition"; Table 6 caption "averaged over three runs" |
| /slides/6/takeaways/0 | 98.2% | CORRECT | Table 3 (p. 11), Claude Fable 5.2 checks passed (workday) |
| /slides/6/takeaways/1 | 40.8% | CORRECT | p. 13, §4.3(a): unannounced updates and due dates "account for only 14.8% of assistance-track requirement checks but 40.8% of their failures"; repeated on p. 17, §5 |

Result: 8 CORRECT, 0 WRONG, 0 UNVERIFIABLE. All eight flags are false positives. The four table values appear in Table 3 without a "%" sign. "ten" appears in the paper as "10". The checker found 14.8% in the same sentence as 40.8% but missed 40.8%, which points to a text-extraction or matching glitch, not a deck error.

## What the number check missed

- **Correct values backed by the wrong passage.** Each of these values is right, but the evidence the checker cites does not support it:
  - `/slides/2/steps/0/title` "9" (9 a.m.) was matched to "nine-hour workday". The real support is "09:00 to 18:00" (p. 6, §3.2) and "A simulated clock starts at 09:00" (p. 8, §3.3).
  - `/slides/2/steps/3/body` "6" (6 p.m.) was matched to "Figure 6". The real support is "A check that first holds after 18:00 fails" (p. 9, §3.4).
  - `/slides/6/takeaways/0` "17" (17 of 56 failed workdays) was matched to "(17). For the remaining 10 task types", which counts new-record task types. The real support is "Even the best model leaves 17 of 56 workdays unsolved" (p. 16, §5) and Table 11 (p. 34, Failed Workdays = 17).
  - `/slides/3/rows/3/values/0` (Kimi-K3.1-Pro 48.2%) was matched to "48.2% · $409.45", which is Claude Fable 5.1's label in Figure 1. Kimi's label is "48.2% · $194.29". The value is still right (Table 3).
  - `/slides/3/footnote` "one" and `/slides/5/caveats/1/*` "One" were matched to a Table 3 caption fragment about passing "in the same run". The real support for one run per model is p. 10, §4.1(4): "We score one run per model in each of the 56 environments", and p. 17: "Each model runs each environment once".
- **Supported numbers that are misused:** none found. Every "supported" value is attached to the right model, metric and setting.
- **Version numbers counted as statistics.** Model-name versions ("5.2", "5.1", "4" in Gemini 4 Carbon) were checked as numbers. They are harmless here but inflate the count of checked numbers.
- **Wrong or unsupported statements with no number.** A number check cannot catch these. All of them are on slides 3 and 6 and are listed in the Errors table: the added "do not establish readiness for real deployments" caveat; the minimal loop framed as left out without the scaffold comparison; "timing reproducible"; "gets a company handbook … no task list".

## Figure slide

- **Match.** figure.png is the paper's Figure 2 (p. 3), cropped to the artwork without the printed caption. The content is identical: the office illustration with the CEO and seven departments, the Assistant, the "106 Tools" bar with the nine systems (Gmail, Slack, Sheets, Drive, Salesforce, Zendesk, Asana, QuickBooks, BambooHR), and the "At 13:39, the Assistant" panel with the assistance example (Meridian Interiors quote, 20% discount, $3,128) and the coordination example (pitch-deck inputs). The `figureReference: "Figure 2"` is correct.
- **Caption.** "The company assistant handles routine tasks and coordinates work that depends on colleagues." This is a faithful, shortened paraphrase of the paper's caption ("…carries out routine responsibilities, and coordinates work that only colleagues can complete"). It leaves out "full nine-hour workday" and the hidden checks on outcomes, prohibited actions, order and deadlines. That is acceptable for a slide.
- **Honesty of presentation.** The deck labels the image a paper figure (`source.type: "paper"`), and the rendered page says "From the paper" with full attribution and a link. The image is a schematic illustration (cartoon office plus an example chat log), not a data plot. The deck does not claim it shows results, so it is described honestly.
- **Licence.** The deck cites CC BY 4.0. The PDF carries no licence statement, so I could not confirm this from the paper. run.json says the licence was checked against an allowlist.
- **Minor, not accuracy.** The image's alt text in index.html is just "Figure 2", which tells a screen-reader user nothing about the picture.

## Notes for a human reviewer

- **Coverage.** I read all 45 pages of paper.pdf (pp. 1–45, including references and Appendices A–N, Tables 1–12 and Figures 1–16). No page was unreadable. The dense per-environment grid in Figure 9 (p. 32) was only legible in outline, but the deck does not use it.
- **Concurrency slide (slide 5).** The 42.2% → 30.6% drop is pooled over six models and is not uniform. In Table 6 (p. 15), Kimi-K3.1-Pro's assistance score rises (5.3 → 6.0), MiMo-V2.6-Pro is unchanged, and MiniMax-M3 drops most (5.0 → 0.7). The paper says the effect persists after excluding MiniMax-M3. The deck's pooled statement is accurate and scoped ("six models, ten workdays"). Decide whether a published deck should say the effect varies by model.
- **Results-table order (slide 4).** Claude Fable 5.1 and Kimi-K3.1-Pro tie at 48.2% workday pass. The deck lists Fable 5.1 first even though Kimi has the higher check rate (93.2 vs 92.9). The paper's Table 3 puts them in separate closed- and open-weight groups, and Figure 5 lists Kimi first. This is cosmetic, and the numbers are right.
- **Licence.** CC BY 4.0 for Figure 2 could not be checked without the network. It needs a look at the arXiv abstract page.
- **Authors and date.** The printed byline is "ORGWorld Team". The deck's 14 names match the PDF metadata and the Contributors section (p. 17). The deck date 2026-12-02 matches the arXiv stamp; the PDF footer says December 3, 2026. Both are fine, but worth knowing if dates are cross-checked.
- **Model names.** Names such as "Claude Fable 5.2" and "Gemini 4 Carbon" match the paper exactly. I did not check them against any outside source.

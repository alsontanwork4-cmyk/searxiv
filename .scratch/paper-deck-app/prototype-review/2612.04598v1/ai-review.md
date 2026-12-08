# AI review: AudioAgentBench: Evaluating Multi-Turn Voice Agents on Real-World Tasks (2612.04598v1)

Slide numbers below follow the deck's `number` field (1 to 8). JSON paths in `evidence.json` count from zero, so `/slides/4` is slide 5. Page numbers are the paper's printed page numbers (the PDF has 19 pages).

## Verdict

The deck is accurate. Every number in it matches the paper, including all 12 that the automatic check flagged as "suspicious": they are the per-model values from Table 3 (p. 7), which the checker could not match because the table prints them without a "%" sign and next to "±" intervals. The method steps, the ablation caveat (it did not test realignment or absorption), the halves comparison, the 3.15x cascade figure (correctly tied to the grocery task) and the limitations all match the paper. Model names, authors, date and arXiv ID are right. I found no statement that would leave a reader believing something false about the paper. What remains is three wording issues: the figure slide repeats the next slide word for word, the label "quiet turns" is vague jargon, and one footnote leaves the number of runs per system unclear.

- SERIOUS: 0
- MINOR: 0
- STYLE: 3

Publishable as is

## Errors

| Slide | What the deck says | What the paper says (with page or section) | Severity |
|---|---|---|---|
| 2 (figure) | Caption: "Illustration, not from the paper. The steps are explained below." The SVG contains the four step texts of slide 3 word for word, in four boxes joined by arrows. | The content is correct (Sec. 3 p. 4, Sec. 4.1 to 4.3 pp. 5 to 6). The issue is presentation only: slide 3 repeats the illustration's text instead of explaining it, so "explained below" is not quite true and the reader sees the same text twice. | STYLE |
| 4 | Label: "Count quiet turns as passes" | The naive policy "treats no-action turns as tool use passes" (Sec. 5.7 p. 8); no-action means no call was expected and none was made (Sec. 4.2 p. 5). "Quiet" could be read as turns where the agent says nothing. The body text right below gives the correct definition ("turns with no expected or actual call"), so nobody is misled for long. | STYLE |
| 5 | Footnote: "Overall scores average run-level pass rates across 420 sessions. Tool-use scores use applicable turns from 408 sessions..." | Each system's overall score is the mean over its own 60 runs; 420 is the total for all seven systems (Table 3 caption p. 7; Sec. 5.1 p. 6). Likewise 408 is the total diagnostic subset, not a per-system count. The wording can be read as "each system ran 420 sessions". Suggested fix: "60 sessions per system (420 in total)". | STYLE |

No SERIOUS or MINOR errors found.

## Flagged numbers

All 12 numbers flagged "suspicious" are in Table 3 (p. 7), "Run-level overall scores and per-dimension pass rates". The "Overall pass rate" column in the deck is Table 3's "All-run overall" column (mean over 60 runs per system); the "Tool-use pass rate" column is Table 3's "Tool use" column (408-run diagnostic subset).

| Path | Value | Verdict | Where in the paper |
|---|---|---|---|
| /slides/4/rows/0/values/1 | 60.2% | CORRECT | Table 3, p. 7: Ultravox v0.7, Tool use 60.2 |
| /slides/4/rows/1/values/0 | 78.2% | CORRECT | Table 3, p. 7: Gemini 2.5 Flash, All-run overall 78.2 ± 2.1 |
| /slides/4/rows/1/values/1 | 56.2% | CORRECT | Table 3, p. 7: Gemini 2.5 Flash, Tool use 56.2 |
| /slides/4/rows/2/values/0 | 78.1% | CORRECT | Table 3, p. 7: Grok Realtime, All-run overall 78.1 ± 2.4 |
| /slides/4/rows/2/values/1 | 47.9% | CORRECT | Table 3, p. 7: Grok Realtime, Tool use 47.9 |
| /slides/4/rows/3/values/0 | 77.1% | CORRECT | Table 3, p. 7: GPT Realtime, All-run overall 77.1 ± 2.6 |
| /slides/4/rows/4/values/0 | 73.9% | CORRECT | Table 3, p. 7: Gemini 3.1 Flash, All-run overall 73.9 ± 3.3 |
| /slides/4/rows/4/values/1 | 55.8% | CORRECT | Table 3, p. 7: Gemini 3.1 Flash, Tool use 55.8 |
| /slides/4/rows/5/values/0 | 60.8% | CORRECT | Table 3, p. 7: Nova Sonic 2, All-run overall 60.8 ± 2.8 |
| /slides/4/rows/5/values/1 | 44.1% | CORRECT | Table 3, p. 7: Nova Sonic 2, Tool use 44.1 |
| /slides/4/rows/6/values/0 | 39.4% | CORRECT | Table 3, p. 7: GLM Realtime Flash, All-run overall 39.4 ± 2.7 |
| /slides/4/rows/6/values/1 | 19.3% | CORRECT | Table 3, p. 7: GLM Realtime Flash, Tool use 19.3 |

Totals: 12 CORRECT, 0 WRONG, 0 UNVERIFIABLE.

Why they were flagged: the checker looks for the value as written ("60.2%"), but Table 3 prints bare numbers ("60.2", "78.2 ± 2.1"). The two Table 3 values that did pass (80.3% and 61.4%) passed only because they also appear with "%" in the abstract. This is a checker blind spot for tables, not a deck problem.

## What the number check missed

**No misused "supported" number.** I checked each "supported" value against its context in the deck, not only against the passage the checker matched:

- 61.4% (cover and GPT Realtime row): the best action-bearing tool-use rate, GPT Realtime (Abstract p. 1; Sec. 5.3 p. 7; Table 3). Correct.
- 32.3%: mean tool use across models on AppointmentBench, the dental-office task (Sec. 5.3 p. 7; Appendix C p. 14). Correct, and correctly described as an average across systems.
- 22 to 44 percentage points: inflation of tool use under the naive policy, same 408-run traces (Sec. 5.7 pp. 8 to 9). Correct.
- 11.5 and 40.5: tool-use change between first and last halves, ConversationBench (75 turns) and GroceryBench (30 turns), averaged across models (Table 4 p. 8). Correct.
- 3.15: cascade lift on GroceryBench, 79.9% / 25.4% (Table 5 p. 8; Sec. 5.5 p. 8; Discussion p. 10). The checker matched the abstract's "up to 3.15x in stateful tasks", which does not name the grocery task; the real support is Table 5. The deck's wording ("the next turn was 3.15 times as likely to fail after a failure as after a pass") is the paper's definition of lift. Correct.
- 420, 408, 14,907, "top four" CIs overlap, "no system led on more than two tasks": Sec. 5.1 p. 6, Sec. 5.2 p. 6, Table 3, Figure 3 p. 7. Correct.
- 100-turn human audit: Sec. 4.4 p. 6; Appendix M and Table 14 pp. 17 to 18. Correct.

**Weak passage matches (deck still right):**

- `/slides/5/takeaway` "one": not a quantity ("one failure caused the next"); the checker matched an unrelated sentence about realignment. Nothing to verify.
- `/slides/6/caveats/0/detail` "two": the deck means the two audio tracks (TTS and human-recorded); the checker matched "two replay modes", a different thing. The deck is right: Sec. 3 "Audio" p. 4 and Sec. 5.6 p. 8 describe the two tracks, which "differ in speaker, prosody, device, and environment".
- `/slides/4/rows/1/method` "2.5", `/slides/4/rows/4/method` "3.1", `/slides/4/rows/5/method` "2": version numbers inside model names, all match Sec. 5.1 p. 6.

**Statements without numbers.** I checked every one; none is wrong. The ones most worth confirming:

- "Tool use was the weakest core dimension for every system" (summary, slide 4): Sec. 5.3 p. 7, and Table 3 shows it for all seven (smallest gap 13.6 points, GLM).
- "Overall and tool-use leaders differ" (slide 5): Ultravox leads overall (80.3), GPT Realtime leads tool use (61.4), Table 3.
- Method steps (slide 3): turn schema (Sec. 3 p. 4), real-time streaming with mock results in continuous sessions (Sec. 4.1 p. 5), tool use scored only on action-bearing turns and extended dimensions only on tagged turns (Sec. 4.2 p. 5), late-call realignment, "no record found" absorption and fabrication still failing (Sec. 4.3 p. 5; Figure 2 p. 6; Appendix M.1 p. 18).
- "The ablation held judge labels fixed; it did not separately test the rules for late calls or downstream penalties" (slide 4): nearly verbatim from Sec. 5.7 p. 9.
- "Most questions use a static schedule" and "Repeated edits change the same cart" (slide 6): Sec. 5.4 p. 7.
- Limitations (slide 7): English-only, limited speakers, no barge-in or user adaptation (Limitations p. 10); tracks do not isolate one acoustic factor (Sec. 5.6 p. 8; Appendix O p. 19); human pilot agreement higher on tool use than on state tracking (Table 14 p. 18: 79.3% vs 55.9%); closed APIs hide where an error began (Sec. 4.1 p. 5); text baselines also weakest on tool use but not matched controls (Sec. 5.8 p. 9; Limitations p. 10; Appendix B p. 14).
- Outro takeaways: match the Discussion (p. 10): "sound correct while failing to act", target state dependencies "rather than simply lengthening conversations", "recovery should be a primary metric".
- Authors, date (2 Dec 2026), title and arXiv ID match p. 1.

## Figure slide

- **What it shows:** `illustration.svg` (720 x 1072) is four stacked rounded boxes joined by down arrows: "Script the tasks", "Run full sessions", "Judge each turn", "Review the sequence". Each box holds exactly the body text of the matching step on slide 3. It has no chart, no data and no numbers other than "six" and "221", both correct (Abstract p. 1; Table 2 p. 4).
- **Matches the caption and the paper:** yes. The four-step flow matches the paper's pipeline (Figure 1 p. 2; Sec. 4.1 p. 5) and the judge's two phases, per-turn scoring then a review of the whole conversation for realignment and absorption (Sec. 4.3 p. 5). It does not claim to reproduce the paper's Figure 1 or Figure 2.
- **Clearly marked as an illustration:** yes. The slide caption says "Illustration, not from the paper", the source type is "illustration", and the SVG's own `<title>` says "Illustration, not from the paper". The heading "Method diagram" alone could suggest the paper's own figure, but the caption settles it.
- **Issue (STYLE, listed above):** the figure is a text copy of slide 3, so the reader sees the same four paragraphs twice and the picture adds nothing visual. The `alt` text ("Method diagram based on the paper text") does not describe the content, though the full text is on the next slide anyway.

## Notes for a human reviewer

1. **How the paper was read.** The Read tool could not open the PDF directly (its PDF renderer was not found), so I extracted the text of all 19 pages with `pdftotext -layout` and read all of it, including the appendices A to O and Tables 1 to 15. I also rendered pages 2, 6, 7, 8 and 9 as images to check Figures 1 to 5 and Tables 3 to 5 by eye. I did not view pages 1, 3 to 5 and 10 to 19 as images, but their text, including Tables 1, 2 and 6 to 15, came through cleanly. No page went unread.
2. **The paper contradicts itself on the ablation numbers (not a deck error).** Figure 5 (p. 9) shows protocol tool-use rates of 59, 64, 58, 57, 45, 42, 18 (Ultravox, GPT, Gemini 2.5, Gemini 3.1, Grok, Nova, GLM). Table 3 gives 60.2, 61.4, 56.2, 55.8, 47.9, 44.1, 19.3. Figure 5 also labels GPT's inflation "+21", while the text says "+22.4" and the range "22–44". The deck follows Table 3 and the text, which is the defensible choice, but someone reading the figure could see "21–44".
3. **"Overall and tool-use leaders differ" (slide 5) rests on point estimates.** The paper says ranking among the top four on overall score is "fragile" (Sec. 5.2 p. 6), and the deck's footnote says so. For tool use, GPT Realtime (61.4) leads Ultravox (60.2) by 1.2 points and the paper reports no interval for tool use. The paper itself calls GPT "the strongest model on this metric", so I did not count this as an error.
4. **The causal caveat on slide 6 is the deck's own.** "Adjacent failures cluster, but that ratio alone does not show that one failure caused the next" is sound, and the paper does phrase the lift as "associated with" (Sec. 5.5). But the paper is titled "Errors Cascade in Stateful Tasks" and offers supporting evidence beyond the ratio: rehydrated runs, which reset to the correct prior context, gain most on the high-lift tasks (Appendix F pp. 14 to 15). The deck's word "alone" keeps it accurate; a reviewer may want to mention Appendix F.
5. **"All seven systems tested" (summary).** The main cohort is seven realtime systems, but the paper also ran Step-Audio-2-mini (60 runs) and three text/ASR baselines (270 runs). Tool use is also their weakest dimension (Sec. 5.8 p. 9; Table 12 p. 17), so the claim is not undermined. Only the count of systems tested is incomplete.
6. **"Not certifying readiness for live deployment" (slide 7) is the deck's framing.** The paper calls itself "diagnostics for voice agents before deployment" and lists fixed traces, limited speakers and a snapshot of evolving APIs as limitations. The two views do not conflict, but the wording is the deck writer's.
7. **Human-audit strength.** "Stronger agreement on tool use" is relative: the tool-use Cohen's kappa in the human pilot is only 0.39 (Table 14 p. 18), which is modest, though agreement (79.3%) and AC1 (0.69) are the highest of the dimensions.
8. **"Without resetting the agent's state" (slide 3).** This is right for continuous-session runs (Sec. 4.1). Appendix B notes "session rotation" or "reconnection hooks" for Nova Sonic 2, GLM and Gemini 2.5, and the paper does not say how context is carried across a rotation. Not a deck error, just a detail the paper leaves open.
9. **Outside the deck (index.html only, background).** The "Paper abstract" block in `index.html` is a shorter rewording, not the PDF abstract word for word (probably the arXiv listing). Its numbers match the paper.

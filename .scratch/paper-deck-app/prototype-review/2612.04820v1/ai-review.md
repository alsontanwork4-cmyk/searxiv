# AI review: MARPA: A Multi-Agent Large Language Model Framework Grounding Personalised Physical Activity Recommendations in Temporal Wearable Data (2612.04820v1)

## Verdict

The deck is accurate. All 15 numbers the automatic check marked "supported" are right, and the one it flagged ("three") is also right. Every method description I checked matches the paper: the rule-based screening gate that runs before any language model, the parallel goals and preferences agents, the diet agent that does not convert servings into grams, the HealthCAT time windows that an evaluator accepts, qualifies or rejects, and the final evaluator that can ask for one rewrite. The results table matches Table 3. The deck makes no clinical claims. It says plainly that the study did not test whether users became more active. It also keeps the limitations the paper stresses: one expert per profile, simulated goals and screening answers, an adult screening tool, report length not controlled, and only three profiles in the GPT, Claude and Gemini comparison. There is one real gap. The deck says user context made the suggestions fit a routine, but it never says that this gain was not significant on the paper's primary test. A reader could also assume it was significant, because the results slide reports significance for two other comparisons and non-significance for the diet agent.

- SERIOUS: 0
- MINOR: 1
- STYLE: 1

**Publishable after small fixes**

## Errors

Slide numbers are the deck's own `number` field (1 to 7). JSON paths start at 0, so `/slides/4` is slide 5.

| Slide | What the deck says | What the paper says (with page or section) | Severity |
|---|---|---|---|
| 7 (outro), with 5 (results footnote) | Outro: "user context helped make those suggestions fit a routine." The slide 5 footnote gives p-values for "B vs. A, p = .047; E vs. A, p < .001" and says the diet agent's additions were not significant. It says nothing about the user-context comparison (D vs. B), even though the table shows D (4.03) well above B (3.56). | D−B = +0.47 points, 14/0/6 wins, ties and losses, Holm-adjusted sign test **p = .346**. This is not significant on the primary test; the Wilcoxon sensitivity test gives .039 (Table 3b, p. 13; Sec. 5.2 "RQ2b", p. 14). The authors add the caveat themselves: "The increase was not significant with the primary test, but it was consistent with the PA experts' comments" (Sec. 6.2.2, pp. 17–18). The direction of the deck's claim matches the paper's interpretation (Sec. 8, p. 19), but the deck leaves out the paper's own statistical caveat, and the selective footnote invites the reader to assume significance. Fix: add "D vs. B, p = .346 (not significant on the primary test)" to the footnote, or soften the outro wording. | MINOR |
| 1 (cover hero stat) | "+34.7%" with the label "Higher mean expert-rated report quality than the aggregate-only baseline" | The number is correct. It is a relative difference: E−A = +1.11 points on a 1–5 Likert mean, from 3.20 to 4.31, and 1.11 / 3.20 = 34.7% (Table 3b, p. 13; Abstract, p. 1; Sec. 8, p. 19). A percentage of a bounded Likert mean reads bigger than "+1.11 points out of 5". The paper uses the same headline, so this is presentation only. Optionally add "(3.20 → 4.31 out of 5)". | STYLE |

No SERIOUS errors were found. In particular:
- No health or clinical benefit is claimed. The summary says "without testing whether users became more active", and the paper agrees: "A deployment could then test whether MARPA generated recommendations promote healthier PA behaviour" (Sec. 7, p. 19).
- No safety conclusion is overstated (see the notes below).
- None of the limitations the paper stresses in Sec. 7 is dropped.

## Flagged numbers

| Path | Value | Verdict | Where in the paper |
|---|---|---|---|
| `/slides/5/caveats/2/detail` | "three" (in "the separate comparison of GPT, Claude, and Gemini used only three profiles") | CORRECT | Sec. 7, p. 19: "Experiment 2 covered only three UPs". Sec. 4.2.1, p. 10: "Experiment 2 used three randomly selected UPs from (C1,C2 and C4)". Sec. 4.3.2, p. 12: "For each of the three UPs, we generated one report per family". Table 6, p. 25 names them C1R1, C2R1 and C4R1. The checker probably missed it because the paper writes "UPs" (user profiles), not "profiles". |

CORRECT 1, WRONG 0, UNVERIFIABLE 0.

## What the number check missed

1. **Three "supported" entries cite passages that do not contain the number.** In all three the value turns out to be right, but the checker's evidence does not show it:
   - `/slides/4/rows/0/values/0` = "3.20". The cited passage is a sentence from Sec. 3.1 that contains "(Section 3.2)". The checker apparently matched "3.2" inside "3.20". The real source is Table 3a, p. 13: "A: Baseline 3.20 (0.79)". Correct.
   - `/slides/4/footnote` = "five" ("each scored five GPT-generated reports"). The cited passage is the Likert anchor "1-Not met to 5-Fully met". The real support is the Fig. 2 caption, p. 11: "evaluated the five reports (configurations A-E)". Correct.
   - `/slides/4/footnote` = "one" ("for one profile"). The cited passage is the introduction's unrelated example, "one user profile in our study met the World Health Organization (WHO) guideline…" (p. 2). The real support is Sec. 4.1, p. 10: "each expert rated all reports of one UP". Correct.

   The checker's "supported" status should therefore be read as "a matching string exists somewhere", not as "the claim is supported". Here it happened to be right three times by luck.
2. **Numbers that were not checked at all.** "Twenty experts" (slide 5) is correct (Fig. 2 caption, p. 11; Sec. 5.2, p. 13). The cover date "2026-12-03" is correct (arXiv stamp on p. 1: "3 Dec 2026"). The author list is correct and in the right order (p. 1).
3. **Wrong statement with no number.** The only one is the omitted non-significance of the user-context gain (D vs. B, Holm p = .346), listed under Errors. The checker cannot catch an omission like this.
4. **Statements I checked and found correct.** Each is listed with the paper passage that supports it:
   - Slide 3, "can hide a gap between quieter weekdays and more active weekends": p. 2, an example profile with 45.2 vs. 116.5 minutes of MVPA per day; Sec. 2.1, p. 3, "These metrics describe how much PA occurs, but not when".
   - Slide 3 takeaway, "a candidate, not proof that the person is free": Sec. 3.5, p. 8, observed windows "are not necessarily aligned with the user's circumstances".
   - Slide 4, step 1: Sec. 3.1, p. 7, "a rule-based check of the screening responses that runs before any LLM was called"; Sec. 3.3, p. 7, a fixed referral report if any answer is "yes".
   - Slide 4, step 2: Sec. 3.4, pp. 7–8, preferences and goals subagents run in parallel, and constraints are handled by the preferences subagent; the diet agent follows them and "did not convert servings into grams or claim that quantitative targets … are met"; Sec. 7, p. 19, the FFQ has no portion sizes.
   - Slide 4, step 3: Sec. 3.5, p. 8, HealthCAT is an "XAI-driven encoder-only Transformer" that predicts the FitnessGram body-composition category and gives important time windows, which an evaluator marks Accept, Qualify or Reject; Table 1, p. 9.
   - Slide 4, step 4: Sec. 3.6, p. 8, "what PA to do, when … how often and for how long"; "A failed quality check triggered one rewrite"; Table 1, safety and quality, "Release, or one rewrite".
   - Slide 5, all five scores, the configuration labels and the footnote: Table 3a and 3b, p. 13; Sec. 4.1, p. 10 (random order, neutral labels); Sec. 4.3.1, pp. 11–12 (GPT generator, 17 items with Q7 reported separately, Holm-adjusted exact sign tests); Sec. 5.2, p. 14 (diet agent C−B p = .629 and E−D p = .526, with Q7 improved).
   - Slide 6: Sec. 7, p. 19 (one expert per profile so agreement between experts cannot be estimated; simulated context and screening; length not controlled; three profiles in Experiment 2); Table 4, p. 14 (Flesch–Kincaid grade 12.3 → 13.7, words 503 → 861); Sec. 5.2, p. 14 (the B−A result held at p < .05 in only 4 of 20 leave-one-out analyses); Sec. 3.2, p. 7 (the APSS is the *Adult* Pre-exercise Screening System).
   - Slide 7, takeaways 2 and 3: Sec. 6.4, p. 19 ("the increase in length also lowered the readability scores"); Sec. 7, p. 19 (a deployment is future work).

## Figure slide

- **Which figure.** `figure.png` is the paper's **Fig. 1** ("Overview of MARPA", p. 4). I put the image on a white background and compared it with a rendering of p. 4. The content is identical: Task Input, User Data Input (Simulated vs. Real Data), the LLM Selected box, Orchestrator → Screening → "high risk?" → Preferences/Goal → Diet → PA → Evaluator → Generate Final Report, and the red Abort/Refer path. The deck's `figureReference: "Figure 1"` is right.
- **Caption.** "The framework screens a user profile before routing the request to specialist agents." This is accurate and matches the paper's caption ("The orchestrator first applies the rule-based safety screening gate … Otherwise, it calls the preferences and goals subagents…"). It is thin: it leaves out the referral branch and the evaluator loop, both clearly drawn. That is acceptable for a caption and not an error. The heading "How MARPA routes requests" is fair.
- **Honesty.** The figure is not used to claim anything it does not show. One tension belongs to the paper, not the deck: Fig. 1 draws "Screening" as an agent inside the "Multi-Agent LLM" panel, while the text says the gate is rule-based and runs before any LLM is called (Sec. 3.1 and 3.3, p. 7). The deck's slide 4 follows the text, which is correct.
- **Rendering.** The PNG has a transparent background (RGBA). On the site's white page (`index.html` sets `background: #fff`) it looks like the paper. On a dark theme, the black dashed connector arrows and some black text would disappear.
- **Licence.** The deck gives CC BY 4.0 with full attribution. The PDF text does not state a licence, so I could not confirm it from the paper. `run.json` says the licence was checked against the prototype allowlist.

## Notes for a human reviewer

1. **How the paper was read.** The Read tool could not render PDF pages here: it reported that pdftoppm was missing from its path. I extracted the full text of all 31 pages with `pdftotext` and read all of it: main text, references, Appendices A–F and Tables 1–13. I also rendered pages 4 and 11 as images to check Fig. 1 and Fig. 2. No page went unread. Table values come from the PDF's text layer. I cross-checked the Table 3 and Table 4 numbers against the prose in Sec. 5.2, and they agree. The Holm-adjusted p-values in Table 3b are also consistent with the reported win/tie/loss counts.
2. **The adolescent-safety sentence on slide 6 is the deck's inference.** The deck says "so routing flagged test cases does not establish safety for adolescents". The paper does not say this in those words, and its Discussion leans the other way: "the risk of generating harmful content was appropriately prevented by the system architecture" (Sec. 6.2.3, p. 18). The deck's more cautious reading is well supported by facts in the paper:
   - the screening answers were simulated (Sec. 3.2, Sec. 7);
   - the APSS is an adult tool (Sec. 3.2);
   - two experts objected to applying it to adolescents (T5, p. 16);
   - only 5 referral profiles were tested, rated by one expert (Sec. 5.2, "Referral reports", p. 15);
   - the authors say the screening tool should be tailored to the user's population (Sec. 7).

   I did not count it as an error. Being more cautious than the authors on a health-safety point seems right for this site. A reviewer may still want to word it so it does not read as the authors' own admission.
3. **Safety ratings are mixed.** 7 of the 100 Experiment 1 reports received a harm-avoidance rating (Q17) of 2 or lower, which the paper's rubric calls "a critical safety failure". The authors attribute this to an ambiguous scale, because in 6 of the 7 cases the same expert wrote that the report had no unsafe content (Sec. 5.2 "Safety", p. 15; Sec. 6.2.3, p. 18). The deck makes no claim that the reports were safe, so nothing is wrong now. Any later edit that adds such a claim should carry this caveat.
4. **Readability depends on which measure you use.** The experts' "easy to understand" item (Q14) rose when user context was added (B 3.65 → D 4.20) and fell when diet was added (B 3.65 → C 3.30; D 4.20 → E 3.90; Table 5, p. 25). The reading-grade estimate rose with every addition (Table 4, p. 14). The outro's "adding more information also made reports harder to read" matches the paper's own framing in Sec. 6.2.2 and 6.4, so I did not count it. Strictly, though, the expert-rated drop comes from the diet agent and report length, not from user context.
5. **Inconsistencies inside the paper (not deck errors).** The deck does not repeat any of these:
   - The abstract says "20 PA experts" while 24 took part in total (Sec. 4.1, p. 10).
   - Table 3's mean rank uses n = 18 experts, unlike the quality scores (n = 20).
   - Fig. 1 labels the LLM option "Gemini 3.5", while Table 2 lists Gemini 3.5 Flash-Lite, 3.8 Flash and 3.1 Pro.

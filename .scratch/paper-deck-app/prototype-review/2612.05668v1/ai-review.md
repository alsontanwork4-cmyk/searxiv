# AI review: Spiked-Wishart Predictive QDA with Empirical-Bayes Prototype Projection for Exemplar-Free Class-Incremental Learning (2612.05668v1)

## Verdict

The deck is accurate. All 34 numbers the checker looked at have the right values, including the 4 it flagged as suspicious. All 12 results-table cells match Table 1 and Table 3 of the paper. The method description matches Sections 3.1 to 3.3. The caveats are careful and in places more careful than the paper: the deck says the effective-dimension step is an approximation, and that the lead over AnaCP across all 12 benchmarks is not significant at benchmark level. The problems are small. One caveat places the MoCo-v3 losses to AnaCP under the heading "The predictive score is approximate", which suggests a cause the paper does not give. Two theorem conditions are left out: fixed sample order inside each class for Proposition 1, and the flat prior for Lemma 1. There are also two wording issues. The deck has no equation slide (see "Equation slide" below).

- SERIOUS: 0
- MINOR: 3
- STYLE: 2

**Publishable after small fixes**

## Errors

| Slide | What the deck says | What the paper says (with page or section) | Severity |
|---|---|---|---|
| 6 (limitations, caveat "The predictive score is approximate") | "...replacing the ambient dimension with an effective dimension is an approximation. SW-EBP trails AnaCP on some MoCo-v3 settings, including Cars and ImageNet-A." | The loss figures are right (Table 1, p.7: Cars/MoCo-v3 78.60 vs 79.13; IN-A/MoCo-v3 35.37 vs 36.04). But the paper blames these losses on weak embeddings that leave few BBP spikes: "low-nc MoCo-v3 (Cars/m −0.53%, IN-A/m −0.67%) reflects BBP rank sparsity" (§4.2, p.8) and "weak embeddings yield only r̄c≈2–4 BBP spikes" (Limitations, p.9). It does not blame the effective-dimension approximation. The ablation actually shows predictive marginalisation *helping* on IN-A/MoCo-v3 by +1.65 points (Fig. 3a caption and §4.3, p.8; Table 4 rows 2→3, p.14: 31.96 → 33.61). Putting the losses under this heading suggests a cause the paper contradicts. | MINOR |
| 6 (limitations, caveat "Order invariance is conditional") | "the classifier is order-invariant in exact arithmetic for fixed features and intact, disjoint class blocks." | Proposition 1 (§3.1, p.4) holds "Under Assumption 1 (fixed ϕptm **and intra-class sample ordering within each task block**)". The deck leaves out the sample-order condition. It matters for classes with nc > 64. Their factor Bc comes from a Halko–Martinsson–Tropp sketch Ωc ∈ R^{nc×q} seeded by class ID (§3.1; App. A.1 item 3, p.12), so shuffling samples inside a class changes the sketch product. The other conditions (fixed features, disjoint classes, each class in one block, exact arithmetic vs fp32) are stated correctly. | MINOR |
| 6 (limitations, caveat "The predictive score is approximate") | "Mean marginalization is exact for the stated Gaussian model with covariance treated as fixed" | Lemma 1 (§3.2.2, p.5; proof in App. A.2, p.12) is exact "Under Assumption 2 **with flat prior on µc**". The deck states the "covariance treated as fixed" condition correctly (Assumption 2 uses the shrunk Σ̂c as the true covariance) but drops the flat (improper) prior. With any other prior the predictive distribution N(µ̂c, (1+1/nc)Σ̂c) does not hold. | MINOR |
| 2 (figure caption) | "combines two predictive components" | Figure 1(b) (p.3) and its caption describe a **generative** branch (BBP-DGJ predictive spiked-QDA, §3.2) and a **discriminative** branch (Empirical-Bayes prototype Wiener filter, §3.3), calibrated by β*. In this paper "predictive" is a technical term (Bayesian predictive marginalisation) that applies only to the first branch. The count of two is right. | STYLE |
| 5 (results table, first column label) | "Standard 10: final top-1 (%)", with a footnote that mentions "10 tasks" | The "10" in the label means 10 benchmarks (5 standard datasets × 2 backbones, the paper's "10-Off.", Table 1 caption, p.7), not the 10 tasks of the footnote. The numbers are right, but the same "10" is used for two different things. | STYLE |

Everything else in the deck matches the paper. Checked and correct:
- Summary sentence.
- Cover: hero stat 83.99%; label "five standard datasets and two ViT backbones"; author Jia-Rui Chen; date 2026-12-03 (arXiv stamp "3 Dec 2026").
- Contrast slide: shared covariance misses class shapes; nc ≪ D makes per-class covariances rank-deficient (§2.2, p.3); shared baseline plus class-specific spikes; prototype filter "without stochastic replay" (§3.3, p.5).
- All four steps (see "Equation slide" below).
- All 12 table cells (Table 1, p.7; Table 3, p.14).
- Footnote: 3 seeds; aper features; T=10; top-1 without task IDs; 10-Off. excludes ImageNet-A; 12/12 wins over default LR-RGDA (Table 1; App. C gives the default config); benchmark-level p-values vs AnaCP across 12 benchmarks of pt=0.1178 and pW=0.1294 (§4.2, p.7).
- Caveat 1: drift test details (Fig. 4b, p.9).
- Caveat 3: 1.66×, 55%, seed 0, RTX A6000, excludes feature extraction and Task-0 FSA (Fig. 4a caption, p.9; App. C, p.16).
- All three takeaways.

## Flagged numbers

| Path | Value | Verdict | Where in the paper |
|---|---|---|---|
| /slides/4/footnote | Top-1 | CORRECT | §4.1, p.6: "Let At be top-1 accuracy over all classes seen through task t (without task IDs)". The deck's "Top-1 is measured over all classes seen so far, without task IDs" restates this. "Top-1" is a metric name, not a number. |
| /slides/5/caveats/0/detail | four | CORRECT | Figure 4(b), p.9: the drift chart has four benchmarks on its x-axis (CUB/m, Cars/m, IN-R/m, C100/m), all MoCo-v3. The text never writes "four", which is why the checker missed it. |
| /slides/5/caveats/0/detail | 0.017 | CORRECT | Abstract p.1 "(≤ 0.017%)"; Prop. 1 proof sketch p.4 "fp32 rounding ≤ 0.017%"; Fig. 4(b) bar for IN-R/m = 0.017% and caption; §4.3, p.9. The paper writes "%". The deck's "percentage points" is the natural reading, since drift here is a difference between two accuracy percentages. |
| /slides/5/caveats/2/detail | 55% | CORRECT | The paper writes "0.55× persistent state" (p.2 contributions "0.55×-state"; Fig. 4(a) caption and §4.3, p.9). 52.0M / 93.8M (Compact vs AnaCP persistent floats) = 0.554. The deck turned 0.55× into 55%, which is right. |

Result: 4 CORRECT, 0 WRONG, 0 UNVERIFIABLE.

## What the number check missed

- **No "supported" number is misused.** I checked all 30 against the paper and every value is right in context.
- **Several "supported" verdicts rest on unrelated passages.** The values happen to be right, but the checker matched tokens rather than claims:
  - cover label "two" (backbones) is matched to "Table 2: Left (a)...";
  - figure caption "two" is matched to "Lemma 1 ... Under Assumption 2";
  - caveat "one" (seed) is matched to "Table 1: Main 3-seed...";
  - footnote "10" (tasks) is matched to the "10-Off." passage, which is about 10 benchmarks;
  - three "-1" entries are matched to the "Sd−1" / "top-1" text.

  The correct sources are: two backbones, DINO-v2 and MoCo-v3 (§4.1, p.6); seed 0 (Fig. 4 caption, p.9); T=10 tasks (§4.1, p.6). A "supported" label should not be read as proof.
- **Unit conversions are invisible to the checker.** "0.55×" became "55%" and "0.017%" became "0.017 percentage points". Both are right here, but the checker cannot tell a correct conversion from a wrong one.
- **The statistical claim was not evaluated.** "its lead over AnaCP was not statistically significant in benchmark-level tests across all 12" is the deck's own inference from pt=0.1178 and pW=0.1294 (§4.2, p.7). It is correct at the usual 0.05 level, and the paper calls benchmark-level tests "primary" (§4.1, p.6). The paper never says "not significant" itself. Its run-level test (n=36) gives pW=0.0039.
- **Comparators and conditions around supported numbers were not checked by the tool.** "1.66× faster than AnaCP" is supported by its passage, but the comparator (AnaCP, 11.61s vs 6.98s) and the conditions (seed 0, excluding feature extraction and Task-0 FSA) come from the Fig. 4 caption (p.9) and App. C (p.16). I checked them and they are right.
- **All three MINOR and both STYLE problems contain no wrong number.** No number check could have caught them.

## Equation slide

**The deck has no equation slide.** deck.json has seven slides of types cover, figure, contrast, steps, results_table, limitations and outro, and index.html shows no displayed formula. There is no equation to check symbol by symbol, and no equation is misattributed.

The only formulas on screen are inside the reproduced Figure 1:
- β* = tr(QB)/tr(BᵀQB);
- T_EB = K_proto(K_proto + τ²I)⁻¹;
- B = A_ridge·T_EB;
- ℓ̃c,j > λ+,c → η*c,j;
- the factor nc/(nc+1);
- ℓ_c^pred + β*·s_W, summed over h = 1..H to give ŷ(x).

They are the paper's own figure, unchanged, and they match Eqs. (4)–(7) on pp.5–6.

The deck does describe the mathematics in words, mostly on slides 4 and 6. Each mathematical sentence is checked below against the paper's symbols.

| Deck wording | Paper source and symbols | Check |
|---|---|---|
| "Shrink the pooled covariance to get a stable baseline." (slide 4, step 2) | Eq. (1), p.4: Σ0 = (1−ρ_OAS)·Σ̂_W + ρ_OAS·σ̄²·I_D, with Σ̂_W = S_W/ν, ν = max(N−C, 1), σ̄² = tr(Σ̂_W)/D, ρ_OAS clipped to [0.005, 0.95]; S0 = Σ0⁻¹. | Correct. The paper uses closed-form OAS shrinkage with no per-dataset tuning, which is what "stable baseline" means here. |
| "In whitened features, keep class covariance directions above a random-matrix noise threshold" (step 2) | §3.2.2, p.4: Gc = Bcᵀ·S0·Bc (whitened by S0); normalised eigenvalues ℓ̃c,j = ℓc,j/s_null, with s_null = d_eff,2/d_eff (Eq. 2); kept if ℓ̃c,j > λ+,c = (1+√γc)², where γc = d_mp/max(nc−1, 1) is the BBP/Marchenko–Pastur edge. | Correct. The threshold differs by class through nc, which the deck does not say (fine for a summary). The deck does not present the BBP edge as exact. It is an asymptotic result (App. A.4, p.13: "converging almost surely"), so the deck is correct not to. |
| "...and shrink their strengths." (step 2) | Eq. (3) and line after, pp.4–5: θc,j from BBP inversion; c²c,j = (1−γc/θ²)/(1+γc/θ); η*c,j = θ·c²/(1+θ(1−c²)), the DGJ L_ent shrinker. | Correct. η* ≤ θ·c² ≤ θ, so the kept spike strengths are shrunk. Sub-threshold modes get η* = 0. |
| "Keep class counts, means, pooled scatter and low-rank covariance factors, not images." (step 1) | §3.1, p.4: per head nc, µ̂c, S_W and Bc ∈ R^{D×r_max} (top-r_max scatter square-root factor); in input space µ_x,c and S_W,x. | Correct. |
| "Average over the unknown class mean in a Gaussian model. This broadens the predictive distribution more for classes with fewer examples" (step 3) | Assumption 2 and Lemma 1, p.5; App. A.2, p.12: z ∼ N(µc, Σ̂c), µ̂c given µc ∼ N(µc, Σ̂c/nc), flat prior on µc, which gives z given µ̂c ∼ N(µ̂c, (1 + 1/nc)·Σ̂c). | Correct. The variance factor (1 + 1/nc) is larger for small nc. In Eq. (4) the quadratic term is scaled by nc/(nc+1), which the deck does not mention (fine). The flat prior is not stated on this slide (see the MINOR row about slide 6). |
| "the score uses an effective dimension for its normalization penalty" (step 3) | Eq. (4), p.5: the last term is −(d_eff/2)·log(1 + 1/nc), with d_eff = tr(S0·Σ̂_W) (Eq. 2) replacing the ambient D of Eq. (8) (App. A.2). | Correct. This term comes from the Gaussian normalising constant (log-determinant) and penalises small-nc classes. |
| "Mean marginalization is exact for the stated Gaussian model with covariance treated as fixed, but replacing the ambient dimension with an effective dimension is an approximation." (slide 6) | Lemma 1, p.5: "the exact D-dimensional predictive distribution" under Assumption 2 *with flat prior*. The d_eff substitution rests on "tr(S0·Σc) ≈ d_eff" (Assumption 2) and a "moment-matched effective dimension" (App. A.2, pp.12–13). | Exact vs approximate is split correctly. The paper's own wording ("establishing Equation (4)") makes the substitution sound firmer than it is, and the deck is the more accurate of the two. One condition is missing: the flat prior (MINOR, see Errors). |
| "Build a Wiener filter from similarities between class prototypes." (step 4) | Eq. (5), p.5: T_EB(τ²) = K_proto·(K_proto + τ²·I_C)⁻¹, K_proto = P·Pᵀ (Gram of normalised Fisher-precision prototypes), τ² = 5.0; B = A_ridge·T_EB, A_ridge = (I_C + Q/C)⁻¹. | Correct. The deck leaves out the A_ridge factor (simplification, not an error). |
| "Calibrate its score against a shared-covariance discriminant" (step 4) | Prop. 2 and Eq. (6), p.5; App. A.3, p.13: β* = tr(QB)/tr(BᵀQB) minimises Σ_c ‖β·(UB)_{:,c} − U_{:,c}‖²_{Σ0}, where U = S0·Mᵀ are the canonical LDA (shared-covariance) weights. Non-degeneracy QB ≠ 0, tr(QB) > 0 is assumed. | Correct. The deck makes no uniqueness or exactness claim, so leaving out the non-degeneracy condition does no harm. |
| "add it to the predictive score in each head, and pick the class with the highest total" (step 4) | Eq. (7), p.6: ŷ(x) = argmax over c of Σ_{h=1..H} [ ℓ^pred_{h,c}(φh(x)) + β*_h·(φh(x)ᵀ·Uh·Bh)_c ]. | Correct: a 1:1 sum inside each head, summed over heads, then argmax. |
| "order-invariant in exact arithmetic for fixed features and intact, disjoint class blocks" (slide 6); "statistics that do not depend on task order in exact arithmetic" (slide 7) | Assumption 1 and Prop. 1, p.4; App. A.1, p.12: algebraic invariance to any permutation of task order, given fixed φ_ptm, disjoint classes, each class in one block, and fixed intra-class sample order. In fp32 the drift is ≤ 0.017%. | Correct, except that the intra-class sample-order condition is missing (MINOR, see Errors). "Changing which task is used to adapt the backbone can change the features" is correct (p.4: "Under Task-0 FSA, ϕptm depends on Task 0"). |

Asymptotic vs exact: the deck never presents an asymptotic result as exact, and never presents an exact result as approximate.

## Figure slide

- **It is the right figure.** figure.svg is the paper's **Figure 1** ("Overview of SW-EBP", p.3), both panels with their subcaptions:
  - (a) "Additive Statistics (Zero Replay)", titled "Order-Invariant Incremental Accumulation";
  - (b) "Dual-Branch Predictive QDA & Wiener Fusion", titled "Closed-Form Dual-Branch Analytic Classifier (Per Head h)".

  The paper's caption line "Figure 1: Overview of SW-EBP..." is not part of the SVG. The SVG's text is drawn as glyph outlines, so I rendered it with macOS Quick Look and compared it with page 3 by eye. Box contents, formulas and colours match. The SVG viewBox (311.22 × 145.19) gives the deck's aspectRatio of 2.1436.
- **The deck's figureReference "Figure 1" is correct.** The attribution (author, title, arXiv link) is correct.
- **The caption is honest but loose.** "The architecture accumulates statistics from each task and combines two predictive components":
  - The first half matches panel (a): strictly additive statistics in input space and H GELU heads, canonical class-ID order, zero exemplars.
  - The second half matches panel (b) in substance. But the two parts are a generative branch and a discriminative branch, and only the first is "predictive" in the paper's sense (STYLE, see Errors).
  - The heading "How SW-EBP updates its classifier" is fair: panel (a) shows the update and panel (b) shows the scoring.
- The licence "CC BY 4.0" does not appear anywhere in the PDF, so I could not check it from the paper (see Notes).

## Notes for a human reviewer

- **The brief says the deck has an equation slide. It does not.** Neither deck.json nor index.html contains one. If the pipeline is meant to always emit one, it was not produced for this paper. That is a pipeline issue, not an accuracy error, and I did not count it as one.
- **The licence was not checked.** The figure's licence (CC BY 4.0) and run.json's "licence is on the prototype allowlist" cannot be confirmed from paper.pdf, which states no licence. Check the arXiv abstract page (I did not use the network).
- **"Percentage points" vs "%".** The paper reports drift as "≤ 0.017%" and never defines drift formally. The y-axis "Max Task-Order Drift (%)" and the AnaCP values (0.12–0.36%) make an absolute accuracy difference the obvious reading. If the authors meant relative drift, the deck's "percentage points" would be slightly off.
- **"Not statistically significant" is the deck's own inference.** It follows from the paper's p-values (pt=0.1178, pW=0.1294, N=12). It is correct at α = 0.05, but the paper itself never says so. The paper also reports a significant run-level test (pW=0.0039, n=36). The deck says "benchmark-level", so it is precise. Decide whether this editorial framing is wanted.
- **The drift test is narrow.** It covers only MoCo-v3 pairings, seed 0 and 3 permutations (Fig. 4b). The deck says "four pairings" and "three permutations" correctly but does not name the backbone. This is not an error.
- **The deck has the "intact" condition right.** "Intact, disjoint class blocks" covers Assumption 1 (every sample of a class arrives in one task). Only the intra-class order part of Prop. 1 is missing. Some reviewers may treat that MINOR row as too strict.
- **Coverage.** I read all 16 pages of paper.pdf: main text pp.1–9, references pp.9–11, App. A proofs pp.12–13, Tables 3–6 pp.14–15, App. C p.16. I read them as page images and as extracted text, and I could read every page.

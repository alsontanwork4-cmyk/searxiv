# Figure sources for searxiv

**Start with arXiv HTML for reuse-approved paper figures.** Keep LaTeX as the fallback when HTML fails, omits the figure, or renders it poorly. A reviewer can crop a PDF at high resolution when both routes miss. When reuse is denied or unknown, use a text-grounded illustration.

HTML and LaTeX each yielded candidates for **9 of 10 papers**. HTML preserved the connection between a browser-ready asset and a numbered figure or panel. It produced all three paper figures selected for the review decks. LaTeX exposed the original assets, including 120 graphics in PDF containers, which need conversion and a check against the rendered paper before use. PDF extraction alone found raster objects in eight papers. Manual PDF crops recovered the complete plots in the other two.

## Results

| Source | Papers with a measured candidate | Measured assets | Resolution and quality |
| --- | ---: | ---: | --- |
| LaTeX archive | 9/10 (90%) | 149 | 120 PDF, 1 EPS and 28 PNG. 25 of 28 PNGs were at least 800 px wide. PDF and EPS sizes are in points. Their contents may include raster material. An asset can be one panel of a larger figure. |
| arXiv HTML | 9/10 (90%) | 25 of 122 links discovered | 13 SVG and 12 PNG. 11 of 12 PNGs were at least 800 px wide. All nine papers with a candidate had at least one SVG or a raster that met the width target within the sample. |
| PDF embedded raster extraction | 8/10 (80%) | 78 of 81 objects found | 58 PNG, 12 JPEG 2000 and 8 JPEG. 37 of 78 were at least 800 px wide. A raster object can be one panel, a decorative image or part of a composite. Three objects from the Llama 3 report hit decoder limits. |
| PDF manual crop | 2/2 targeted misses | 2 | Both plots were intact and readable when opened at full size. The Adam crop was 1,180 × 571 px and the ResNet crop was 811 × 278 px. This was a manual check on the two raster misses. |

The 800 px width is a proxy for approximately 2× density at a 400 px display width. The dimensions describe the recovered bytes. Labels in dense or multipanel figures can still require zoom. SVG dimensions are viewBox units. The CSV contains each measured item’s format, dimensions and byte size, with a row for each empty result. [Candidate measurements](figures-experiment-measurements.csv)

| Paper version | Recorded licence | Reuse allowed | LaTeX files | HTML measured / linked | PDF rasters | Review slide |
| --- | --- | --- | ---: | ---: | ---: | --- |
| [1412.6980v9](https://arxiv.org/abs/1412.6980v9) Adam | arXiv non-exclusive | No | 0 | 0 / 0 | 0 | Illustration |
| [1512.03385v1](https://arxiv.org/abs/1512.03385v1) ResNet | arXiv non-exclusive | No | 7 | 3 / 7 | 0 | Illustration |
| [1706.03762v7](https://arxiv.org/abs/1706.03762v7) Transformer | arXiv non-exclusive | No | 8 | 3 / 8 | 3 | Illustration |
| [2407.10671v4](https://arxiv.org/abs/2407.10671v4) Qwen2 | arXiv non-exclusive | No | 1 | 1 / 1 | 6 | Illustration |
| [2407.21783v3](https://arxiv.org/abs/2407.21783v3) Llama 3 | arXiv non-exclusive | No | 62 | 3 / 38 | 5 | Illustration |
| [2412.19437v2](https://arxiv.org/abs/2412.19437v2) DeepSeek-V3 | arXiv non-exclusive | No | 15 | 3 / 15 | 23 | Illustration |
| [2501.12948v2](https://arxiv.org/abs/2501.12948v2) DeepSeek-R1 | arXiv non-exclusive | No | 20 | 3 / 20 | 3 | Illustration |
| [2612.04555v1](https://arxiv.org/abs/2612.04555v1) GPA | CC BY 4.0 | Yes | 8 | 3 / 5 | 15 | Figure 3 (SVG) |
| [2612.06101v1](https://arxiv.org/abs/2612.06101v1) Latent Actions Across Worlds | CC BY 4.0 | Yes | 18 | 3 / 18 | 19 | Figure 1 (1,207 × 556 PNG) |
| [2612.06285v1](https://arxiv.org/abs/2612.06285v1) FireAnt | CC BY 4.0 | Yes | 10 | 3 / 10 | 4 | Figure 1 (4,042 × 1,746 PNG) |

## Method and review

The ten-paper cohort combines established papers with three papers from the recent AI listing. The pipeline read the licence and latest version from each arXiv OAI record and pinned the three source requests to that version. Every source returned bytes in this cohort. The Adam archive wraps a PDF, and the HTML conversion of that wrapper exposes zero figures. This sample gives a comparison for the owner’s review. A broader sample with PDF-only submissions would test how often the fallback is needed.

The archive pass inspected graphics referenced from LaTeX figure environments without compiling the source. The HTML pass found image and SVG objects inside converted figure blocks and verified up to the first three distinct asset URLs per paper. The PDF pass enumerated embedded raster objects per page. A paper counted toward the success rate when at least one candidate decoded, even if a reviewer would reject that candidate. The two manual crops used `pdftoppm` at 240 DPI, with page and pixel bounds `6, 389, 327, 1180, 571` for Adam and `1, 1019, 734, 811, 278` for ResNet. [Poppler crop options](https://manpages.debian.org/unstable/poppler-utils/pdftoppm.1.en.html)

The prototype allowlist includes CC BY 4.0 pending legal review. A paper figure also needs an explicit asset selection after checking the caption and figure credits. The three selected assets were kept byte-for-byte and the slides credit the paper authors, versioned paper and licence. The remaining seven slides use original SVG diagrams drawn from paper sections listed in the review notes. Each is labelled “Illustration, not from the paper.” The experiment made one model-list request and no generation requests. [Prototype allowlist](../pipeline/figure_licences.toml) · [Review notes](figures-experiment-choices.json) · [arXiv licences](https://info.arxiv.org/help/license/index.html#licenses-available) · [CC BY 4.0 conditions](https://creativecommons.org/licenses/by/4.0/)

All ten decks passed the Python and web deck contract checkers. Chromium opened every review page at 390 px width offline and displayed its image and source label. In the experiment worktree, the recorded run is under `.claude/cache/figures-experiment/issue-08/`. Open `review/<version>/index.html` for a preview or `measurements.json` for the full run. Paper images and the two manual crops remain in ignored storage. The repository carries the text notes and measurements.

To run against current arXiv responses from the repository root after `make setup`:

```sh
uv run --locked --no-sync python -m pipeline.figures_experiment \
  --choices docs/figures-experiment-choices.json
```

The command creates a new ignored run directory. If a paper version changes, update its notes for the new version before generating review slides. Pass `--licences PATH` to try a different allowlist.

# Prototype paper selection

The first scoring method looks for AI papers with material a reviewer could turn into a deck about methods, results and limitations. Each paper starts with zero points and can earn up to six.

| Points | What earns them |
| --- | --- |
| 2 | arXiv lists Artificial Intelligence (`cs.AI`) as the primary category. |
| 2 | The abstract uses “benchmark” or “baseline”, including their plurals. |
| 1 | The abstract includes a number written as a percentage, such as 12.5%. |
| 1 | The abstract uses “limitation” or “limitations”. |

Each rule pays out once. The pipeline ranks papers by score, highest first, then by arXiv ID in ascending text order to break ties. It picks the first ten by default and reports what earned points and where each paper ranked relative to the cutoff. The same inputs and limit give the same report. The licence is recorded for review and carries zero points.

For example, paper `2612.04464` has AI as its primary category, mentions a benchmark and includes a percentage. It earns five points and ranks fourth in the 4 December 2026 listing. A paper can mention a benchmark or percentage without giving a meaningful result. The method also favours experiments and may rank theoretical or qualitative papers lower. The prototype review can judge whether those trade-offs produce a useful shortlist.

## Run a listing

Use a date as shown on arXiv's recent `cs.AI` page. The pipeline takes the new submissions and cross-listings shown for that day and joins them to the latest versions and licences available from arXiv's metadata feed. A missing licence is recorded as `null`. A weekend returns an empty report, and a weekday outside the recent listing window returns an error. Save the JSON output to keep a report after the date rolls out of the window. [Recent AI listings](https://arxiv.org/list/cs.AI/recent) · [arXiv metadata feed](https://info.arxiv.org/help/oa/index.html)

```sh
uv run --locked --no-sync python -m pipeline.listing YYYY-MM-DD > selection.json
uv run --locked --no-sync python -m pipeline.listing YYYY-MM-DD --limit 5
```

Use `--limit 0` to score the whole listing with zero picks. Scoring uses zero AI calls.

## Offline replay

`pipeline/tests/fixtures` records the 285 new and cross-listed papers from Friday, 4 December 2026, along with arXiv's metadata and licence responses. The recording retains the listing IDs, versions, dates, categories, licences and abstract phrases used for scoring. It redacts author names and trims unrelated prose and records.

```sh
uv run --locked --no-sync python -m unittest discover -s pipeline/tests -v
```

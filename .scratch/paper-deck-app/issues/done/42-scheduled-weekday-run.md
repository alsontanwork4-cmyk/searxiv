# 42: Scheduled weekday run

**What to build:** Each weekday the review queue fills with new decks without anyone starting anything: listing, selection, deck writing and number checking run in order and the results are submitted for review.

**Blocked by:** 04 (First deploy); 09 (Owner: prototype review); 37 (Ingest)

**Status:** complete

**Spec reference:** 90 (user story numbers unless stated)

- [x] The pipeline runs every weekday on a schedule, where the prototype review decided it should run
- [x] Selected papers arrive in the review queue as decks in review, with evidence and cost
- [x] At weekends the run finds nothing new and does not fail
- [x] Running the same day twice does not create duplicates
- [x] arXiv's rate limit is respected
- [x] Each run's outcome is reported to the web app
- [x] A test replays a full recorded day end to end and passes without network

## Release update, 13 December 2026

The Ubuntu timer is enabled for 13:23 Malaysia time on weekdays. The server matched all 260 papers in the Friday listing to live metadata. The [recorded replay](https://github.com/alsontanwork4-cmyk/searxiv/actions/runs/49076650808) passed on GitHub Actions. The first scheduled run is due on 14 December.

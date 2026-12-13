# 46: Production figures

**What to build:** Decks from the scheduled run carry figures under the agreed rule: the paper's own only where its licence allows, labelled illustrations otherwise.

**Blocked by:** 09 (Owner: prototype review); 10 (Owner: legal view); 42 (Scheduled weekday run)

**Status:** ready-for-agent

**Spec reference:** 19, 93 (user story numbers unless stated)

- [ ] Figures come from the source chosen in the prototype review
- [x] Each paper's licence is read and recorded
- [ ] A paper's own figures are used only under a licence on the list from the legal view, with licence and attribution shown
- [x] Otherwise an illustration is generated from the paper's content and labelled as not from the paper
- [x] Figures are converted to a web-friendly format and kept in file storage
- [x] A paper without a reuse licence never produces a paper-figure slide; a test proves it
- [x] A test replays a recorded arXiv listing or paper and recorded AI responses, needs no network, and passes

## Release update, 13 December 2026

The pipeline stores original, labelled PNG diagrams in R2. Listing licences are recorded. Unknown or mismatched versions cannot authorize reuse. Source approval and clearance for paper figures remain open.

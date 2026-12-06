# 08: Prototype: figures experiment

**What to build:** For about ten sample papers, try each way of obtaining figures (the LaTeX source, arXiv's HTML version, and the PDF), read each paper's licence, and for papers whose licence does not allow reuse produce an illustration instead. The outcome is a comparison the owner uses to choose the figure source.

**Blocked by:** 05 (Prototype: one paper in, one deck out)

**Status:** ready-for-agent

**Spec reference:** 19, 93 (user story numbers unless stated)

- [ ] Figure extraction is attempted from every available source for each sample paper
- [ ] For each source the success rate and image quality are recorded
- [ ] Each paper's licence is read and classified as reuse allowed or not, from a configurable list (a placeholder list until the legal view lands)
- [ ] For a paper without a reuse licence, an illustration is generated from what the paper says (method, steps, numbers), not from the look of its figures
- [ ] Resulting figure slides satisfy the deck contract, with the source field set correctly and illustrations labelled
- [ ] A comparison with a recommended source is ready for the owner's prototype review

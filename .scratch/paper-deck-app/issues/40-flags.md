# 40: Flags

**What to build:** A reader reports a slide as inaccurate, and enough reports bring the deck back to a reviewer.

**Blocked by:** 27 (Write protection); 38 (Review queue and approval)

**Status:** ready-for-agent

**Spec reference:** 50, 85, 86 (user story numbers unless stated)

- [ ] A reader flags a slide with a reason and an optional note
- [ ] A visitor can flag a given slide once, and flagging is rate-limited
- [ ] Three flags from different visitors return a published deck to the queue; it stays public unless a reviewer unpublishes it
- [ ] The threshold is a setting
- [ ] The reviewer sees what each flag said and which slide it concerned
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass

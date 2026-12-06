# 16: Feed tabs, sort and filter

**What to build:** The reader chooses how papers are picked and ordered, and the choice lives in the page address so it can be shared and restored.

**Blocked by:** 15 (Feed)

**Status:** ready-for-agent

**Spec reference:** 8, 10, 11, 12, 14 (user story numbers unless stated)

- [ ] Four tabs: For you, Trending, Fresh and Topics, with proper tab roles
- [ ] Until reading data exists, For you is a blend of newest and most-liked and Trending is ordered by recent likes
- [ ] Sort by newest, most trending, shortest or longest
- [ ] Limit to today, 7 days, 30 days or all time
- [ ] A filter shows only papers with code
- [ ] Tab, sort, window and filter are in the page address; reloading or sharing restores them and the back button works
- [ ] An empty result shows a clear message
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass

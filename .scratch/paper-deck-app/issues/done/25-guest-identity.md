# 25: Guest identity

**What to build:** Every visitor is a guest from their first request, with a generated name they can change and preferences that are remembered.

**Blocked by:** 03 (Walking skeleton)

**Status:** complete

**Spec reference:** 45, 66 (user story numbers unless stated)

- [x] A first visit creates a guest and sets a long-lived cookie that scripts cannot read
- [x] The guest has a generated display name and can change it in Settings
- [x] The same cookie is the same guest on later visits
- [x] Preferences are saved and returned with the profile
- [x] Settings shows the display name and preferences
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass

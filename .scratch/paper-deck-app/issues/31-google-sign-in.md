# 31: Google sign-in

**What to build:** A guest becomes an account holder with Google in one step, keeps everything they did as a guest, and can sign out. Built directly, with no third-party identity service.

**Blocked by:** 02 (Owner: accounts and credentials); 25 (Guest identity)

**Status:** ready-for-agent

**Spec reference:** 54, 56, 62 (user story numbers unless stated)

- [ ] 'Continue with Google' signs a visitor in in one step
- [ ] A first sign-in creates an account, and the guest's likes, comments, history and preferences move to it
- [ ] Signing in on a second device shows the same account
- [ ] Signing out returns the browser to a fresh guest
- [ ] Sessions use secure cookies and the sign-in is protected against forged requests
- [ ] Tests stand in for Google at the edge only
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass

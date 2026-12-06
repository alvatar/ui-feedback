# AGENT RULES

- `SPEC.md` is the source of truth. Build what it states, and nothing more. If it is silent or wrong, ask the owner before building; the change goes to `SPEC.md` first.
- No AI attribution anywhere: no "Generated with" footers, no `Co-Authored-By` lines, no session links, in commits, PR bodies, comments or docs.
- No runtime dependency. The library is plain ES modules for the browser with no build step; the service and the tool use Node's standard library only. `@playwright/test` is the only development dependency.
- Small modules with clear boundaries, each file named for its responsibility. No giant files. No unjustified repeated code.
- Red/green: write the test, watch it fail for the right reason, then implement. Never change a test to make it pass.
- Tests check behaviour with independent expected values, never a copy of the implementation. Browser tests act as a user does and check what the user sees.
- Tests wait on conditions, never on fixed sleeps.
- Comments only where a reader needs them. Each exported function has a short doc comment.
- Commit each meaningful block of work, with a message that says what changed.
- `work/` is never committed: scratch only.

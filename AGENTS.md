# Rules for agents working on Journeys First

This repo holds the journey and run formats, the rules a run must pass, the runner and recorder, the review page, the publish client and protocol, and the skills. MIT.

Read first: [README.md](README.md), [CONTRIBUTING.md](CONTRIBUTING.md), [spec/journey-format-v1.md](spec/journey-format-v1.md), [spec/run-results-v1.md](spec/run-results-v1.md), [docs/how-it-fits.md](docs/how-it-fits.md).

## Checks before a pull request

```bash
npm install
npm test                    # unit tests, plus the example run end to end
npm run check:names
npm run types -w packages/core && git diff --exit-code packages/core/types
```

Run them on the final change and read the results. Fix failures your change caused. Say in the pull request which checks you could not run, and why.

## Where things live

- `src/format/format.js` and `src/format/runfile.js` own what a journey and a run are. The runner, recorder, review page, dev server and publish client all call them. Never check a rule a second time somewhere else.
  - Reading and checking files: `src/format/` (`format.js`, `runfile.js`, `run-check.js`).
  - Writing runs: `src/runner/` (`recorder.js`, `playwright.js`).
  - Showing runs: `src/review/review.js`, and `src/shared/display.js` (browser-safe).
  - Sending runs: `src/publish/` (`publish.js`, `publish-handler.js`).
- Skills are in `skills/` at the repo root. The format specs are in `spec/`. The docs are in `docs/`. `prepack` copies `skills/`, `spec/` and `docs/` into the package, so `npx journeysfirst init` can copy the skills from `node_modules`, and an agent can read `node_modules/journeysfirst/spec` and `node_modules/journeysfirst/docs`.
- Which folder may import which: the table in [docs/how-it-fits.md](docs/how-it-fits.md). `test/layers.test.js` enforces it.

## Rules for changes

- A change to the formats keeps every existing v1 journey and run valid, unless the pull request says why not. Change the spec, the validator and the tests together.
- A behavior change comes with a test for the new behavior. Extend the existing file in `packages/core/test/`.
- Never skip or delete a failing test to make CI pass. If a test fails, say whether the change meant to change that behavior or broke it.
- Fix the cause of a bug, not where it shows up. Before adding an `if`, a default or a `try`/`catch` to hide a failure, find what produced the bad state and fix it there.
- Keep it simple. If two pieces of code do the same job, delete one.
- The core imports only Node built-ins, `yaml` and `@playwright/test`. `npm run check:names` checks this.

## Code

- Plain JavaScript (ES modules) with JSDoc types. `checkJs` is on, so `npm run types -w packages/core` must pass and the committed `types/` must match it.
- JSDoc types on every exported function.
- Imports at the top of the file.
- `camelCase` functions, `PascalCase` classes and types.
- Files under 600 lines. CI checks this.
- Functions over classes. Classes only for stateful services (`RunRecorder`) and APIs that need one (the Playwright reporter).
- Comments say why, not what the code already says.

## Writing

Docs, skills, errors and CLI output use plain, simple words.

- Start with what a thing is or does.
- One fact per sentence. No clever phrasing.
- No em dashes. Use a period, colon, comma or parentheses.
- An error says what to do next.

## Pull requests

Use the three headings in [CONTRIBUTING.md](CONTRIBUTING.md): Problem, How, Verification. A change to the review page or the dev server needs screenshots at desktop width and at 375px.

## Reviewing PRs for a person

Use this when a person asks you to review, go through or explain open PRs, or asks what a PR does or whether it is verified. It is the report you give them in chat or in a room. Review bots that comment on a PR follow `REVIEW.md` instead.

The person may not read code. They decide from your report alone, so it has to say what goes wrong, why, what each PR changes and what was proven.

### Before you write

- Run every check first: CI, the tests, a test merge on main, and a read of the diff against this repo's rules for a PR (and `docs/ai-mistakes.md` and `docs/agentic-design-principles.md` where the repo has them). Confirm each key claim in the code or a test result yourself. Never report a PR as checked from its description alone.
- Group the PRs by the problem they fix. One problem is one cluster, even when it has several PRs.
- Find which PRs make another obsolete, which conflict, and which must merge or be verified together. PRs that must be verified together should become 1 PR.
- Review only the person's PRs and their agents' PRs. Leave teammates' PRs alone unless the person names them.
- Drop any point that goes against something the person already decided.

### Format

Show 1 cluster at a time. Pick the order yourself. Wait for the person before the next one.

```
## Problem: <plain name>

**Verified?** <1 line: yes, no or partly, and what is missing>

**Decisions for you**
- #N: merge
- #M: send back for fixes

**Problem.** What goes wrong, for whom, with a real example and where it was seen.
**Cause.** Why it happens.

**How the PRs split the fix**
| PR | Part of the fix | From |

### #N: <its part>
**Fix.** What changes compared to main today. Say if the PR grew past its problem.
**Issues**
- [tag] One problem per line, with a file:line link.
**Verified:** what was run, and its result.
**Not verified:** what was not run, and why.
**Risk:** migration, CLI release, conflicts, merge order.

(repeat for each PR)

**Left after all:** what the cluster still does not fix.
```

Tag each issue with what it breaks:

- `[patch]`: hides a symptom instead of fixing the cause.
- `[AI mistake]`: a known agent mistake, such as a stale description, a bundled unrelated change or a hidden failure.
- `[principle]`: breaks a design principle or a rule this repo already settled.
- `[gap]`: part of the problem is still not fixed or not checked.
- `[bug]`: it breaks something that worked.

"From" names the real author: a GitHub login, Devin, Claude in Slack, Codex. Add where the ask came from (a room message, a Slack thread, an issue). Never write "I" or "my agent".

### Example

```
## Problem: the same bot shows up as 3 agents

**Verified?** #12 yes. #14 is tested, but its migration would never run.

**Decisions for you**
- #12: merge
- #14: send back for fixes

**Problem.** The person's bot showed up as 3 agents, 1 per room. A message to it went to 2 copies. Merging the copies by hand failed. (Seen in the design room, msg 17241.)
**Cause.** The server did not know which agent the bot was, so every room made a new one.

**How the PRs split the fix**
| PR | Part of the fix | From |
| #12 | Stop new copies across rooms | Claude in Slack, asked in msg 17241 |
| #14 | Merging copies no longer fails | Devin, after the manual merge failed |

### #12: stop new copies across rooms
**Fix.** The session is linked to 1 agent, used in every room.
**Issues**
- [gap] A second folder still makes a second agent (sessions.ts:19).
**Verified:** CI passes. The new journey case fails on main and passes on the branch.
**Not verified:** "0 split sessions in prod". No query was run.
**Risk:** has a migration.

### #14: merging copies no longer fails
**Fix.** A merge drops the duplicate webhook.
**Issues**
- [gap] The migration is dated before the last one on main, so the deploy skips it.
- [AI mistake] It fixes `webhook remove`, but `webhook list` still cannot show the webhook, so nobody can find its id.
**Verified:** the new test fails on main and passes on the branch.
**Not verified:** the journey case on main.
**Risk:** has a migration.

**Left after all:** a bot in a second folder is still a second agent.
```

### What to avoid

- A verdict table or audit list before the problem. The person cannot judge a verdict before they know the problem, the PR and the fix. Bad: `PASS, cause found before fixing`.
- Listing passes. List only problems. Bad: `- PASS, no second copy of code`.
- The same issue under 2 checks. Use 1 issues list with tags.
- The decision at the end of a long reply. It goes at the top, 1 line per PR. Bad: a reply that ends with "Should I ask the owner to cut it back?"
- A fix that is already true on main. Say what changes now. Bad: "Every name now shows its id" when an earlier PR already did that.
- A sentence with no clear actor. Bad: "You can list and remove a webhook on any agent you own." Who is "you": the person or the agent?
- Terms the person has not seen. Bad: "drops the source's webhook when the keeper has the same URL." Say what the person sees.
- "Verified" with nothing behind it. Bad: `**Verified:** yes`. Good: "The new test fails on main and passes on the branch."
- Code. A file:line link is fine. The sentence must make sense without opening it.
- Several clusters in 1 reply. When the person says "slow down", go back to 1 cluster in this format. The problem is the structure, not the length.
- If the person asks how something works, explain the flow in a few short steps first, then come back to the format.

# Reviewing PRs for a person

This is the review you write when a person asks you to go through PRs. They decide from it alone, often without reading the code. It says what goes wrong, what main does today, what is wrong with the PR, and what was proven.

## When to write it

- The person asks you to review, go through or explain open PRs, or 1 PR.
- They ask "is this verified?", "what does #N do?" or "explain #N in our format".
- You hand a PR to them to merge or hold.

Review bots that comment on a PR follow `REVIEW.md` instead. PR descriptions follow the PR rules in `AGENTS.md`.

If the person asks how something works, explain the flow in a few short steps first. Then come back to the format.

## Before you write

- Run the checks first: CI, the tests, the journeys, and a test merge on main.
- Read the diff against this repo's rules: `AGENTS.md`, and `docs/ai-mistakes.md` and `docs/agentic-design-principles.md` where the repo has them.
- Confirm each claim yourself, in the code or a test result. A PR description is not evidence.
- Group the PRs by the problem they fix. 1 problem is 1 cluster, even when it has several PRs.
- Find which PRs make another obsolete, which conflict, and which must merge or be verified together. PRs that must be verified together should be 1 PR.
- Review only the PRs of the person you work for and their agents, unless they name others.
- Drop any point that goes against something the person already decided.

## Format

1 cluster per reply. Pick the order yourself. Wait for the person before the next one.

```
**Problem:** <the problem in plain words> ([#N](<PR link>))

**Verified?** <Yes, No or Partly.> <What ran, on which commit, and the result: journey cases by name, CI counts.> Not run: <what, and why>.

**Decision for you:** <1 line: the choice, and what each option leads to.>

**Problem.** <What goes wrong for the person, with a real example and where it was seen. Then why it happens.>

**Where main is today:**
- ❌ <something needed that main does not do>
- ✅ <something main already does>

**Issues with #N as it stands:**
- [tag] <1 problem per line, with a file:line link when it helps>

**My proposal:** <the next step, and who takes it>

---

Root fix vs patch, for each AI mistake in [#N](<PR link>):
- **<the mistake>.** Root fix: <what changed, and what caused the mistake>.
- **<the mistake>.** Patch: <what it hides>. The root fix is <what>, in <which PR>.
```

When a cluster has more than 1 PR:

- "Decision for you" gets 1 line per PR, such as `#12: merge` and `#14: send back`.
- Add this table after "Where main is today":

  ```
  **How the PRs split the fix:**
  | PR | Part of the fix | From |
  ```

- Each PR gets its own "Issues with #N as it stands" list.

### Each part

- **Problem line:** the problem, not the PR title. Link every PR number.
- **Verified?:** first, because it is the person's first question. Name the journey cases, the commit and the counts. List what did not run, and why.
- **Decision for you:** 1 line, near the top. The person must not have to find it.
- **Where main is today:** behaviors, not checks. The ✅ lines show what is already true, so the review never claims it as new.
- **Issues:** only problems, each with 1 tag:
  - `[gap]`: part of the problem is not fixed or not checked.
  - `[bug]`: it breaks something that worked.
  - `[regression risk]`: a large or shared change. Say the files, the lines added and removed, the migrations, and what else it touches.
  - `[AI mistake]`: a known agent mistake, such as a stale description, a bundled unrelated change, a hidden failure or a reviewer finding wrongly dismissed.
  - `[patch]`: it hides a symptom instead of fixing the cause.
  - `[principle]`: it goes against a design principle or a rule the repo settled.
- **Root fix vs patch:** 1 line for each AI mistake. Leave the section out when there is none.
- **Authors:** name the real author (a GitHub login, Devin, Claude in Slack, Codex) and where the ask came from. Write "I" only for your own work.

## Example

Made up, to show the shape.

```
**Problem:** a reminder fires twice when a list is shared ([#120](https://github.com/example/notes/pull/120))

**Verified?** Partly. The new journey case "A shared reminder fires once for each person" passes locally on 4f2c9a1. CI on 4f2c9a1: 14 passed, 0 failed. Not run: the case on a phone, because the test phone is offline until tomorrow.

**Decision for you:** send #120 back so Codex adds the cleanup for old lists, or merge it now and leave old lists firing twice.

**Problem.** Sam shares a grocery list with Ana. At 6pm Ana gets the reminder twice, 1 for her copy and 1 for Sam's. Seen in issue #88. It happens because each copy of a shared list keeps its own reminder.

**Where main is today:**
- ❌ A shared list has 1 reminder for each person
- ❌ 1 person turning off a reminder on a shared list
- ✅ A list only 1 person uses fires once

**Issues with #120 as it stands:**
- [gap] A list shared before this change keeps both reminders. Nothing cleans up old lists (reminders.js:42).
- [regression risk] 12 files, +310/−95. It changes every reminder, not just shared ones, and ships 1 migration.
- [AI mistake] The description says "reminders sync instantly". Nothing in the diff changes sync.
- [AI mistake] A reviewer found that a deleted list could still fire. It is handled, with a test.

**My proposal:** send it back. Codex adds the old-list cleanup to #120 today, then I run the phone case tomorrow.

---

Root fix vs patch, for each AI mistake in [#120](https://github.com/example/notes/pull/120):
- **The description claimed a sync change.** Root fix: the line is gone. The description was written before the scope was cut.
- **A deleted list could still fire.** Patch: the app skips deleted lists when it fires, but their reminders stay saved. The root fix is to delete the reminders with the list, in #120 with the cleanup.
```

## What to avoid

- A verdict table or audit list before the problem. The person cannot judge a verdict before they know the problem. Bad: `| #120 | root fix | PASS |`
- Listing passes. Bad: `- PASS: no second copy of the code`
- The decision at the end of a long reply. Bad: a review that ends with "Should I ask the author to cut it back?"
- "Verified" with nothing behind it. Bad: `**Verified?** Yes.` Good: `Yes. CI on 4f2c9a1: 14 passed, 0 failed.`
- A change that is already true on main. Bad: "Every name now shows its id", when an earlier PR did that. Put it under "Where main is today" as a ✅ line.
- A sentence with no clear actor. Bad: "You can remove a webhook on any agent you own." Is "you" the person or the agent?
- Words the person has not seen. Bad: "drops the source's webhook when the keeper has the same URL." Say what the person sees.
- Code. A file:line link is fine. The sentence must make sense without opening it.
- The same issue twice under 2 headings. Use 1 issues list with tags.
- A patch with no root fix named. Bad: `Patch: the app skips deleted lists.` Say what the root fix is and where it lands.
- Several clusters in 1 reply. When the person says "slow down", go back to 1 cluster in this format. The problem is the structure, not the length.

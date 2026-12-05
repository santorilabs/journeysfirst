// A run before a change compared with a run after it, of the same journey: what each user lost or pays for, from measurements only.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readRunJson } from "../src/format/run-folder.js";
import { compareFolders, compareReport, compareRuns } from "../src/review/compare.js";
import { PNG } from "./helpers.js";

const control = (name) => ({ name, in: "main", left: 0, top: 0, width: 200, height: 40 });
const screen = (controls = [], text = "a1") => ({ width: 1280, pageWidth: 1280, text, spacing: {}, type: {}, fonts: {}, radius: {}, effects: {}, controls: controls.map(control), cut: [] });
const measure = (controls, actions = [], text) => ({ url: "http://localhost:4000/claims/1042", wide: screen(controls, text), actions });
const click = (name, ms = 20) => ({ name, ms, changed: "something" });
const CODE = 'input "Billing code"';

/** A claims journey: you open a claim, see its billing code, and the agent files it. */
function run(over = {}, verdicts = {}) {
  const check = (id, text, by) => ({ check: text, id, by, verdict: verdicts[id] ?? "passed", proof: "Read the screen.", evidence: [{ source: "page", login: by, url: "http://localhost:4000/", saw: "it" }], ...(verdicts[id] === "failed" ? { reason: "The billing code is not there." } : {}) });
  return {
    format: "journeysfirst-run/v1", id: "pr-1", journey: { name: "review-a-claim", version: "v1", case: null }, result: "passed", started_at: "2026-11-26T10:00:00Z", finished_at: "2026-11-26T10:00:09Z",
    ran_by: { agent: "test" }, repos: [{ repo: "acme/claims", commit: "bbb2222", branch: "move-billing" }], users: { you: "pat@example.test", agent: null },
    steps: [
      { says: "Open claim 1042.", by: "you", status: "done", screenshots: ["step-1.png"] },
      check("sees-billing-code", "You see the billing code.", "you"),
      { says: "The agent files the claim.", by: "agent", status: "done" },
      check("claim-filed", "The agent sees the claim is filed.", "agent"),
    ],
    ...over,
  };
}
const side = (measures, over, verdicts, calls = new Map()) => ({ run: run(over, verdicts), measures: new Map(measures), calls });
const BEFORE = () => side([[1, measure([CODE, 'button "Approve"'], [click("Claim 1042")])], [2, measure([CODE, 'button "Approve"'])]], { id: "before-1", started_at: "2026-11-25T10:00:00Z", repos: [{ repo: "acme/claims", commit: "aaa1111", branch: "main" }] });
/** The planted change: the billing code is under Details, then Billing. Every check still passes. */
const MOVED = (over, verdicts) => side([[1, measure(['button "Approve"', 'button "Details"'], [click("Claim 1042")], "b2")], [2, measure([CODE, 'button "Approve"', 'button "Details"'], [click("Details"), click("Billing")], "c3")]], over, verdicts);
const outcome = (result, user) => result.users.find((u) => u.user === user);

test("a line that names no one is yours, so a check nobody did is never same", () => {
  const steps = run().steps.map(({ by, ...step }) => (step.id === "sees-billing-code" ? { ...step, verdict: "not_run" } : { ...step, by }));
  assert.equal(outcome(compareRuns(BEFORE(), side([...BEFORE().measures], { steps })), "you").outcome, "not_verified");
});

test("the same clicks and screens as before is same, and no step is listed", () => {
  const result = compareRuns(BEFORE(), side([...BEFORE().measures]));
  assert.equal(outcome(result, "you").outcome, "same");
  assert.deepEqual([result.items, result.steps.filter((s) => s.items.length), result.same], [[], [], 2], "the 2 measured steps are the same");
});

test("a control that was on screen when it opened and is now 2 clicks down is got worse, while every check still passes", () => {
  const result = compareRuns(BEFORE(), MOVED());
  const you = outcome(result, "you");
  assert.equal(you.outcome, "worse");
  assert.match(you.says, /Billing code/);
  assert.match(you.says, /2 clicks/);
  assert.match(you.says, /checks? still pass/);
  const moved = result.items.find((item) => item.criterion === "compare-moved");
  assert.deepEqual([moved.kind, moved.step, moved.by, moved.measured.clicks, moved.measured.at], ["worse", 1, "you", 2, 2], "visible on open before, 2 clicks deep now, first seen at step 2");
  assert.match(you.says, /Before, it was/, "the run before is called before");
  assert.ok(result.items.some((item) => item.criterion === "compare-more-steps" && item.step === 2 && item.kind === "worse"), "the extra clicks are their own measured cost");
  assert.deepEqual(result.steps.filter((s) => s.items.length).map((s) => s.n), [1, 2], "the changed steps carry what differs");
  assert.deepEqual(result.steps.map((s) => s.measured), [true, true, false, false], "every step is listed, measured or not");
  assert.equal(result.same, 0);
  assert.deepEqual(result.steps[1].after.actions.map((a) => a.name), ["Details", "Billing"], "each side has the clicks it took");
  assert.ok(result.after.run.steps.filter((s) => s.check).every((s) => s.verdict === "passed"), "got worse never changes a verdict");
});

test("a control that no screen in the run shows is got worse, and a new control or new words is only changed", () => {
  const gone = compareRuns(BEFORE(), side([[1, measure(['button "Approve"'], [click("Claim 1042")])], [2, measure(['button "Approve"'])]]));
  assert.equal(outcome(gone, "you").outcome, "worse");
  assert.equal(gone.items.filter((item) => item.criterion === "compare-gone").length, 1, "said once, at the first screen it left");
  const both = (controls) => side([[1, measure(controls, [click("Claim 1042")])], [2, measure(controls)], [3, measure(controls)], [4, measure(controls)]]);
  const lost = compareRuns(both(['button "Print"']), both([]));
  assert.deepEqual(lost.users.map((u) => [u.user, u.outcome]), [["you", "worse"], ["agent", "worse"]], "each user who lost it is told");
  const added = compareRuns(BEFORE(), side([[1, measure([CODE, 'button "Approve"', 'button "Print"'], [click("Claim 1042")], "z9")], [2, measure([CODE, 'button "Approve"'])]]));
  assert.equal(outcome(added, "you").outcome, "changed");
  assert.deepEqual(added.items.map((item) => item.kind), ["changed"]);
});

test("a click that crosses 1 second, or stops changing the screen, is got worse", () => {
  const slow = compareRuns(BEFORE(), side([[1, measure([CODE, 'button "Approve"'], [click("Claim 1042", 1400)])], [2, BEFORE().measures.get(2)]]));
  assert.deepEqual(slow.items.map((item) => [item.criterion, item.kind, item.step]), [["compare-slow", "worse", 1]]);
  const quick = compareRuns(BEFORE(), side([[1, measure([CODE, 'button "Approve"'], [click("Claim 1042", 400)])], [2, BEFORE().measures.get(2)]]));
  assert.deepEqual(quick.items, [], "slower but under 1 second is not said");
  const dead = compareRuns(BEFORE(), side([[1, measure([CODE, 'button "Approve"'], [{ name: "Claim 1042", ms: null }])], [2, BEFORE().measures.get(2)]]));
  assert.deepEqual(dead.items.map((item) => item.criterion), ["compare-slow"]);
  const twice = compareRuns(side([[1, measure([], [click("Save"), click("Save")])]]), side([[1, measure([], [{ name: "Save", ms: null }, { name: "Save", ms: null }])]]));
  assert.deepEqual(twice.items.map((item) => item.criterion), ["compare-slow"], "2 clicks that measure the same are said once");
});

test("a failed check is broke, whatever was measured, and a check that was not decided is not verified", () => {
  const broke = compareRuns(BEFORE(), MOVED({}, { "sees-billing-code": "failed" }));
  assert.equal(outcome(broke, "you").outcome, "broke");
  assert.match(outcome(broke, "you").says, /billing code/i);
  assert.equal(outcome(compareRuns(BEFORE(), MOVED({}, { "sees-billing-code": "blocked" })), "you").outcome, "not_verified");
  assert.deepEqual(broke.users.map((u) => u.outcome), ["broke", "not_compared"], "the worst is first");
});

test("with a changed journey, or nothing measured, a user is not compared, never same", () => {
  const reworded = compareRuns(side([...BEFORE().measures], { journey: { name: "review-a-claim", version: "v0", case: null } }), MOVED());
  assert.deepEqual(reworded.users.map((u) => u.outcome), ["not_compared", "not_compared"]);
  assert.match(reworded.why, /journey/);
  const result = compareRuns(BEFORE(), side([...BEFORE().measures]));
  assert.equal(outcome(result, "agent").outcome, "not_compared", "the agent's lines were not measured on either side");
  assert.match(outcome(result, "agent").says, /measure/i);
});

test("a click is timed against the same click of the same name before, by its place, so a repeated click is not compared with the first one", () => {
  const next = (first, second) => side([[1, measure([], [click("Next", first), click("Next", second)])]]);
  assert.deepEqual(compareRuns(next(100, 1200), next(100, 1200)).items, [], "a fast then slow Next compared with itself says nothing");
  const slower = compareRuns(next(100, 400), next(100, 1200)).items;
  assert.deepEqual(slower.map((item) => item.criterion), ["compare-slow"]);
  assert.match(slower[0].says, /shows nothing for 1200 ms\. Before, it took 400 ms/, "the second click is named against the second click before");
});

test("a check that failed for 1 user does not hide what got worse for another", () => {
  const result = compareRuns(BEFORE(), MOVED({ result: "failed" }, { "claim-filed": "failed" }));
  assert.equal(outcome(result, "agent").outcome, "broke");
  assert.equal(outcome(result, "you").outcome, "worse", "your checks passed, and the billing code moved");
});

test("an after run that did not pass is never same, and each run's own result is shown where the runs are named", () => {
  const aborted = side([...BEFORE().measures], { result: "not_fully_checked", attempt: { status: "aborted", reason: "The agent exited with code 3." } });
  const you = outcome(compareRuns(BEFORE(), aborted), "you");
  assert.equal(you.outcome, "not_verified", "every check passed, but the run aborted");
  assert.match(you.says, /not fully checked/i);
  assert.match(you.says, /exited with code 3/);
  assert.doesNotMatch(you.says, /still pass/);
  const dir = mkdtempSync(join(tmpdir(), "jf-compare-"));
  const before = folderOf(join(dir, "a"), BEFORE());
  const after = folderOf(join(dir, "b"), aborted);
  const text = cli(before, after).stdout;
  assert.match(text, /before\s+\S+\s+Passed/);
  assert.match(text, /after\s+\S+\s+Not fully checked/);
  const out = join(dir, "page");
  cli(before, after, "--out", out);
  assert.match(readFileSync(join(out, "index.html"), "utf8"), /after: move-billing @ bbb2222, [^<]*Not fully checked/, "the strip says how the run after ended");
});

test("a first tool error is new when the run before has the transcript with no tool call", () => {
  const dir = mkdtempSync(join(tmpdir(), "jf-compare-"));
  const rows = (list) => list.map((row) => JSON.stringify(row)).join("\n") + "\n";
  const discovery = [{ kind: "request", text: "client tools/list" }, { kind: "response", request: 1, ms: 5, text: "Result returned" }];
  const transcript = (raw) => ({ ...raw, media: [{ file: "calendar.txt", kind: "transcript" }] });
  const agentRun = (over) => ({ run: transcript(run(over)), measures: new Map() });
  const before = folderOf(join(dir, "a"), agentRun({ id: "before-1" }), { "calendar.txt": rows(discovery) });
  const after = folderOf(join(dir, "b"), agentRun({}), { "calendar.txt": rows([...discovery, { kind: "request", text: "client tools/call calendar.create" }, { kind: "response", request: 3, ms: 30, error: true, text: "Not Authorized" }]) });
  const c = compareFolders(before, after);
  assert.deepEqual(c.items.map((item) => item.criterion), ["compare-error", "compare-more-calls"]);
  const missing = folderOf(join(dir, "c"), agentRun({ id: "missing" }));
  assert.deepEqual(compareFolders(missing, after).items, [], "with no transcript before, nothing is known about the calls before");
});

const call = (tool, over = {}) => ({ tool, ms: 40, reply: 2, ...over });

test("an agent is compared by its tool calls: a new error or a call that crosses 1 second is got worse, more calls is changed", () => {
  const calls = (list) => new Map([["claims.txt", list]]);
  const before = () => ({ ...BEFORE(), calls: calls([call("claims.file")]) });
  const same = compareRuns(before(), side([...BEFORE().measures], {}, {}, calls([call("claims.file")])));
  assert.equal(outcome(same, "agent").outcome, "same");
  const worse = compareRuns(before(), side([...BEFORE().measures], {}, {}, calls([call("claims.file", { error: true, says: "No billing code." }), call("claims.file", { ms: 2100, reply: 4 })])));
  assert.equal(outcome(worse, "agent").outcome, "worse");
  assert.deepEqual(worse.items.map((item) => [item.criterion, item.kind, item.by]), [["compare-error", "worse", "agent"], ["compare-slow", "worse", "agent"], ["compare-more-calls", "changed", "agent"]]);
  assert.equal(outcome(worse, "you").outcome, "same", "one user's loss is not another's");
  assert.match(worse.items[0].says, /No billing code/);
  assert.doesNotMatch(compareRuns(before(), worse.after, { replies: false }).items[0].says, /No billing code/, "a page shared without transcripts leaves a tool's reply out");
  const more = compareRuns(before(), side([...BEFORE().measures], {}, {}, calls([call("claims.read"), call("claims.file", { reply: 4 })])));
  assert.equal(outcome(more, "agent").outcome, "changed", "an agent takes a different path each run, so a count alone needs no person");
});

/** Write a side as a run folder. */
function folderOf(dir, { run: raw, measures }, files = {}) {
  const folder = join(dir, raw.journey.name, raw.id);
  mkdirSync(folder, { recursive: true });
  const media = [...(raw.media ?? []), ...[...measures.keys()].map((n) => ({ file: `measure-${n}.txt`, kind: "capture", tags: { user: raw.steps[n - 1].by } }))];
  writeFileSync(join(folder, "run.json"), JSON.stringify({ ...raw, verified: raw.steps.filter((s) => s.check).map((s) => s.check), media }));
  for (const [n, m] of measures) writeFileSync(join(folder, `measure-${n}.txt`), JSON.stringify(m));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(folder, name), body);
  return folder;
}

const CLI = new URL("../bin/journeysfirst.js", import.meta.url).pathname;
/** @param {string[]} args */
const cli = (...args) => spawnSync(process.execPath, [CLI, "compare", ...args], { encoding: "utf8" });

test("compare takes the 2 runs it is given, and says plainly when they are not of the same journey and case", () => {
  const dir = mkdtempSync(join(tmpdir(), "jf-compare-"));
  const before = folderOf(join(dir, "a"), BEFORE(), { "step-1.png": PNG });
  const after = folderOf(join(dir, "b"), MOVED(), { "step-1.png": PNG });
  const c = compareFolders(before, after);
  assert.deepEqual([c.before.folder, c.after.folder, outcome(c, "you").outcome], [before, after, "worse"]);
  const text = compareReport(c);
  assert.match(text, /before\s+.*\/a\/review-a-claim\/before-1/);
  assert.match(text, /after\s+.*\/b\/review-a-claim\/pr-1/);
  assert.match(text, /you\s+got worse/);
  assert.doesNotMatch(text + compareReport(c, { markdown: true }), /\bmain\b|earlier run|this change/, "the sides are before and after");

  const other = folderOf(join(dir, "c"), side([...BEFORE().measures], { id: "other", journey: { name: "file-a-claim", version: "v1", case: null } }));
  assert.throws(() => compareFolders(before, other), /different journeys or cases.*review-a-claim.*file-a-claim/);
  const cased = folderOf(join(dir, "d"), side([...BEFORE().measures], { id: "cased", journey: { name: "review-a-claim", version: "v1", case: "denied" } }));
  assert.throws(() => compareFolders(before, cased), /different journeys or cases.*case denied/);
  const failed = cli(before, other);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /different journeys or cases/);
  for (const args of [[], [after], [before, after, after]]) {
    const wrong = cli(...args);
    assert.equal(wrong.status, 1, `${args.length} runs`);
    assert.match(wrong.stdout, /journeysfirst compare <run before> <run after>/, "any other number of runs prints the usage");
  }
});

test("--markdown prints a table, and compare writes nothing into either run", () => {
  const dir = mkdtempSync(join(tmpdir(), "jf-compare-"));
  const before = folderOf(join(dir, "a"), BEFORE());
  const after = folderOf(join(dir, "b"), MOVED());
  const was = [readFileSync(join(before, "run.json"), "utf8"), readFileSync(join(after, "run.json"), "utf8")];
  const markdown = cli(before, after, "--markdown");
  assert.equal(markdown.status, 0, markdown.stderr);
  assert.match(markdown.stdout, /\| Journey \| User \| Outcome \| What changed \|/);
  assert.match(markdown.stdout, /\| review-a-claim \| you \| Got worse \|/);
  assert.deepEqual([readFileSync(join(before, "run.json"), "utf8"), readFileSync(join(after, "run.json"), "utf8")], was);
});

test("runs with no measure files still show every step with both screenshots, and a step only 1 run has says so", () => {
  const dir = mkdtempSync(join(tmpdir(), "jf-compare-"));
  const shots = { "step-1.png": PNG };
  const before = folderOf(join(dir, "a"), side([], { id: "before-1" }), shots);
  // The run after failed at step 3 and stopped, so it has no step 4.
  const stopped = run({}, { "sees-billing-code": "failed" }).steps.slice(0, 3);
  const after = folderOf(join(dir, "b"), side([], { steps: stopped, result: "failed" }), shots);
  const c = compareFolders(before, after);
  assert.deepEqual(c.users.map((u) => [u.user, u.outcome]), [["you", "broke"], ["agent", "not_compared"]], "broke comes from the checks, with no measures");
  assert.match(outcome(c, "agent").says, /Nothing was measured/);
  assert.deepEqual([c.steps.length, c.steps.some((s) => s.measured), c.same], [4, false, 0]);
  const out = join(dir, "page");
  assert.equal(cli(before, after, "--out", out).status, 0);
  const page = readFileSync(join(out, "index.html"), "utf8");
  assert.equal((page.match(/<section class="step-card"/g) ?? []).length, 4, "every step has a card");
  assert.equal((page.match(/Not measured in both runs/g) ?? []).length, 4);
  assert.match(page, />Findings</, "with nothing measured the third tab is the plain Findings");
  assert.match(page, /src="before\/step-1\.png"/);
  assert.match(page, /src="after\/step-1\.png"/);
  assert.match(page, /The run after has no screenshot for this step/);
});

test("--out writes a page for the 2 runs, with the screenshots of both, that opens from disk", () => {
  const dir = mkdtempSync(join(tmpdir(), "jf-compare-"));
  const before = folderOf(join(dir, "a"), BEFORE(), { "step-1.png": PNG });
  const after = folderOf(join(dir, "b"), MOVED({ tags: { planted: "The billing code moved." } }), { "step-1.png": PNG });
  const out = join(dir, "page");
  const done = cli(before, after, "--out", out);
  assert.equal(done.status, 0, done.stderr);
  assert.match(done.stdout, /you\s+got worse/);
  assert.ok(existsSync(join(out, "before", "step-1.png")) && existsSync(join(out, "after", "step-1.png")));
  const page = readFileSync(join(out, "index.html"), "utf8");
  assert.match(page, /Got worse/);
  assert.match(page, /The billing code moved/, "the run details show the planted tag");
  assert.match(page, /before: main @ aaa1111/, "each side shows its own commit");
  assert.match(page, /after: move-billing @ bbb2222/);
  assert.match(page, /class="run-player"/, "it is the run page's player");
  assert.match(page, /Got worse 2</, "the third tab is named for what was found");
  assert.match(page, /<span class="step-status wait">Got worse<\/span>/, "a measured line says how it compares");
  assert.match(page, /<b>Got worse\.<\/b> input &quot;Billing code&quot; is not on this screen/, "the open step's card says what differs");
  assert.match(page, /src="before\/step-1\.png"/);
  assert.match(page, /src="after\/step-1\.png"/);
  assert.ok(page.indexOf('<figure data-side="before"') < page.indexOf('<figure data-side="after"'), "with scripts off both screens show, before first");
  assert.match(page, /<noscript><div class="sides">/, "with scripts off each card has both screens");
  assert.deepEqual([...page.matchAll(/data-tab="(\w+)"/g)].slice(0, 3).map((m) => m[1]), ["after", "before", "both"], "one switch: after first, then before, then side by side");
  assert.doesNotMatch(page, /<script[^>]+src=/, "the switch needs nothing but the page");
  assert.doesNotMatch(page, /(?:href|src)="\//, "the page opens from a folder, with no server");
  assert.doesNotMatch(page, new RegExp(dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), "no path on this machine is in the page");
  assert.doesNotMatch(page.replace(/<\/?main>/g, ""), /this change|earlier run|accepted/, "the sides are before and after");
  assert.equal(cli(before, after, "--out", out).status, 1, "--out takes a new folder");
});

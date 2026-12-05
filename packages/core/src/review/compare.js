// A run before a change compared with a run after it, of the same journey:
// what each user lost or now pays for. The caller names both runs. Code decides,
// from what both runs measured. A model's view of a screenshot is never used.
//   worse: a control gone from a screen the user walks, or further away; a line
//     that takes more clicks or fields; a click or a tool call that crosses 1
//     second; a tool call that newly returns an error.
//   changed: something new on a screen, new words or a new look, fewer clicks,
//     a different number of tool calls.
// A failed check is "broke" and a check nobody decided is "not verified",
// whatever was measured. With a changed journey, or nothing measured, a user is
// "not compared", never "same". Compare writes nothing into either run and
// never changes a verdict.
import { checkRun } from "../format/run-check.js";
import { readRunJson } from "../format/run-folder.js";
import { LABELS, isCheck } from "../shared/display.js";
import { SLOW_MS, clicksOf, fieldsOf, outline, readMeasures } from "./measured.js";
import { count, readToolCalls, seconds } from "./tool-calls.js";

/** Every outcome a user can have, worst first, with what a page calls it. */
export const OUTCOMES = { broke: "Broke", worse: "Got worse", not_verified: "Not verified", not_compared: "Not compared", changed: "Changed", same: "Same" };
const ORDER = Object.keys(OUTCOMES);

/**
 * @typedef {import("../format/runfile.js").Run} Run
 * @typedef {import("./measured.js").Measure} Measure
 * @typedef {import("./tool-calls.js").ToolCall} ToolCall
 * @typedef {{run: Run, measures: Map<number, Measure>, calls: Map<string, ToolCall[]>, folder?: string}} Side one run:
 *   the run as the rules settle it, its measure files by line, and its tool calls by transcript.
 * @typedef {{criterion: string, says: string, step?: number, kind: "worse" | "changed", by: string, measured: Record<string, any>}} Item
 *   one measured difference, and whose it is
 * @typedef {{user: string, outcome: keyof typeof OUTCOMES, says: string}} UserLine
 * @typedef {{n: number, text: string, by?: string, isCheck: boolean, state?: string, items: Item[], measured: boolean,
 *   before: {actions: import("../runner/measure.js").ActionTime[]}, after: {actions: import("../runner/measure.js").ActionTime[]}}} StepPair
 *   a line of either run, with each side's actions. measured: both runs measured it.
 * @typedef {{why: string|null, users: UserLine[], items: Item[], steps: StepPair[], same: number, before: Side, after: Side}} Comparison
 *   why: why nothing was compared. steps: every line of the longer run. same: how many measured lines do not differ.
 */

/** @param {Measure|undefined} measure */
const names = (measure) => new Set((measure?.wide?.controls ?? []).map((c) => c.name));
/** @param {Measure|undefined} measure */
const took = (measure) => `${count(clicksOf(measure).length, "click")} and ${count(fieldsOf(measure).length, "field")}`;
/** @param {string} user */
const their = (user) => (user === "you" ? "your" : `the ${user}'s`);
/** Who a line belongs to. A line that names no one is yours. @param {{by?: string}} step */
const byOf = (step) => step.by || "you";
/** @param {any} a a stored run.json @param {any} b */
const sameCase = (a, b) => (a?.journey?.case ?? null) === (b?.journey?.case ?? null);
/** A run's result in the words the run page uses, like "Not fully checked". @param {Run} run */
export const resultOf = (run) => LABELS[/** @type {keyof typeof LABELS} */ (run.result)] ?? run.result;
/** A draft 0 run has no users to compare. @param {any} raw a stored run.json */
const isLegacy = (raw) => Array.isArray(raw?.outcomes);

/**
 * @param {Side} before the run before the change
 * @param {Side} after the run after it
 * @param {{replies?: boolean}} [options] replies: false leaves a tool's reply text out, for a page shared without transcripts.
 * @returns {Comparison}
 */
export function compareRuns(before, after, { replies = true } = {}) {
  const steps = after.run.steps;
  const users = [...new Set(steps.map(byOf))];
  const why = before.run.journey?.version !== after.run.journey?.version ? "The journey's lines changed between the 2 runs, so they are not the same journey." : null;
  /** @type {Item[]} */
  const items = [];
  /** @type {Set<string>} */
  const measured = new Set();
  /** @type {Set<string>} */
  const keys = new Set();
  /** @param {Item} item */
  const add = (item) => {
    // The same measurement twice, like 2 clicks on one button that both show nothing, is said once.
    const key = JSON.stringify([item.criterion, item.step, item.by, item.measured]);
    if (!keys.has(key)) items.push(item);
    keys.add(key);
  };
  if (!why) {
    /** @type {Set<string>} */
    const said = new Set();
    steps.forEach((step, i) => {
      const n = i + 1;
      const by = byOf(step);
      const [was, now] = [before.measures.get(n), after.measures.get(n)];
      if (!was || !now) return;
      measured.add(by);
      const found = items.length;
      for (const name of names(was)) {
        if (names(now).has(name) || said.has(`${by} gone ${name}`)) continue;
        said.add(`${by} gone ${name}`);
        const later = steps.findIndex((s, j) => j > i && byOf(s) === by && names(after.measures.get(j + 1)).has(name)) + 1;
        const between = steps.flatMap((s, j) => (j > i && j < later && byOf(s) === by ? clicksOf(after.measures.get(j + 1)) : []));
        if (later) add({ criterion: "compare-moved", kind: "worse", by, step: n, says: `${name} is not on this screen. Before, it was. It first shows at step ${later}${between.length ? `, ${count(between.length, "click")} later (${between.map((a) => a.name).join(", ")})` : ""}.`, measured: { control: name, at: later, clicks: between.length } });
        else add({ criterion: "compare-gone", kind: "worse", by, step: n, says: `${name} is not on any screen this run walked. Before, it was on this one.`, measured: { control: name } });
      }
      const [paid, paidBefore] = [clicksOf(now).length + fieldsOf(now).length, clicksOf(was).length + fieldsOf(was).length];
      if (paid !== paidBefore) add({ criterion: paid > paidBefore ? "compare-more-steps" : "compare-fewer-steps", kind: paid > paidBefore ? "worse" : "changed", by, step: n, says: `This line takes ${took(now)}. Before, it took ${took(was)}.`, measured: { after: now.actions.map((a) => a.name), before: was.actions.map((a) => a.name) } });
      clicksOf(now).forEach((a, k, list) => {
        // A click is paired with the click of the same name at the same place before, so a repeated click is not timed against the first one.
        const earlier = clicksOf(was).filter((b) => b.name === a.name)[list.slice(0, k).filter((b) => b.name === a.name).length];
        const slow = a.ms === null || /** @type {number} */ (a.ms) >= SLOW_MS;
        if (!earlier || earlier.ms === null || /** @type {number} */ (earlier.ms) >= SLOW_MS || !slow) return;
        add({ criterion: "compare-slow", kind: "worse", by, step: n, says: a.ms === null ? `Nothing on the screen changes after "${a.name}". Before, it changed in ${earlier.ms} ms.` : `"${a.name}" shows nothing for ${a.ms} ms. Before, it took ${earlier.ms} ms.`, measured: { click: a.name, ms: a.ms, before: earlier.ms } });
      });
      const fresh = [...names(now)].filter((name) => !names(was).has(name) && !said.has(`${by} new ${name}`));
      for (const name of fresh) said.add(`${by} new ${name}`);
      if (fresh.length) add({ criterion: "compare-new", kind: "changed", by, step: n, says: `New on this screen: ${fresh.join(", ")}.`, measured: { new: fresh } });
      // A screen that only carries a difference already said, like a button that stays, is not said again.
      else if (items.length === found && outline(now) !== outline(was) && ![...names(now), ...names(was)].some((name) => said.has(`${by} gone ${name}`) || said.has(`${by} new ${name}`))) add({ criterion: "compare-differs", kind: "changed", by, step: n, says: `This screen's words or look differ. Before, they were not these.`, measured: {} });
    });
    // An agent's calls are not tied to a line, so they are compared for the whole run.
    const caller = users.includes("agent") ? "agent" : users[0];
    for (const [file, calls] of after.calls) {
      const was = before.calls.get(file);
      if (!was) continue;
      measured.add(caller);
      for (const call of calls.filter((c) => c.error && !was.some((b) => b.tool === c.tool && b.error))) {
        add({ criterion: "compare-error", kind: "worse", by: caller, says: `${call.tool} returned an error${replies && call.says ? `: ${call.says}` : "."} Before, no ${call.tool} call did.`, measured: { tool: call.tool, reply: call.reply } });
      }
      for (const call of calls) {
        const slowest = Math.max(-1, ...was.filter((b) => b.tool === call.tool && b.ms !== undefined).map((b) => /** @type {number} */ (b.ms)));
        if (call.ms === undefined || call.ms < SLOW_MS || slowest < 0 || slowest >= SLOW_MS) continue;
        add({ criterion: "compare-slow", kind: "worse", by: caller, says: `${call.tool} took ${seconds(call.ms)}. Before, it took ${seconds(slowest)}.`, measured: { tool: call.tool, reply: call.reply, ms: call.ms, before: slowest } });
      }
      if (calls.length !== was.length) add({ criterion: calls.length > was.length ? "compare-more-calls" : "compare-fewer-calls", kind: "changed", by: caller, says: `The agent made ${count(calls.length, "tool call")}. Before, it made ${was.length}.`, measured: { calls: calls.length, before: was.length } });
    }
  }
  const lines = users.map((user) => userLine(user, after.run, items.filter((item) => item.by === user), why ?? (measured.has(user) ? null : `Nothing was measured for ${user === "you" ? "you" : `the ${user}`} in both runs: no measure files and no tool calls to compare.`)));
  // A failed run can stop early, so the pairs follow the longer run.
  const pairs = (steps.length >= before.run.steps.length ? steps : before.run.steps).map((_, i) => {
    const step = steps[i] ?? before.run.steps[i];
    const n = i + 1;
    return { n, text: String(isCheck(step) ? step.check : step.says), by: byOf(step), isCheck: isCheck(step), state: steps[i] ? (isCheck(step) ? step.verdict : step.status) : undefined,
      items: items.filter((item) => item.step === n), measured: !why && before.measures.has(n) && after.measures.has(n),
      before: { actions: before.measures.get(n)?.actions ?? [] }, after: { actions: after.measures.get(n)?.actions ?? [] } };
  });
  return { why, users: lines.sort((a, b) => ORDER.indexOf(a.outcome) - ORDER.indexOf(b.outcome)), items, steps: pairs, same: pairs.filter((p) => p.measured && !p.items.length).length, before, after };
}

/**
 * One user's outcome and the sentence that says it.
 * @param {string} user @param {Run} run the run after @param {Item[]} items the user's items
 * @param {string|null} notCompared why this user could not be compared
 * @returns {UserLine}
 */
function userLine(user, run, items, notCompared) {
  const mine = run.steps.filter((s) => byOf(s) === user);
  const checks = mine.filter(isCheck);
  const failed = /** @type {any} */ (mine.find((s) => (isCheck(s) ? s.verdict : s.status) === "failed"));
  if (failed) return { user, outcome: "broke", says: `${failed.check ?? failed.says} ${failed.reason ?? ""}`.trim() };
  const open = checks.filter((s) => s.verdict !== "passed");
  if (open.length) return { user, outcome: "not_verified", says: `${open.length} of ${count(checks.length, "check")} ${open.length === 1 ? "was" : "were"} not verified: ${open[0].check}` };
  if (notCompared) return { user, outcome: "not_compared", says: notCompared };
  // A run that aborted after its checks passed is not verified, whatever was measured.
  if (run.attempt?.status === "aborted") return { user, outcome: "not_verified", says: `The run after's result is "${resultOf(run)}".${run.attempt?.reason ? ` ${run.attempt.reason}` : ""}` };
  const pass = checks.length ? ` ${checks.length === 1 ? "The 1 check" : `All ${checks.length} checks`} still pass${checks.length === 1 ? "es" : ""}.` : "";
  for (const kind of /** @type {const} */ (["worse", "changed"])) {
    const found = items.filter((item) => item.kind === kind);
    const first = found.find((item) => item.criterion === "compare-moved") ?? found[0];
    if (first) return { user, outcome: kind, says: `${first.step ? `Step ${first.step}: ` : ""}${first.says}${found.length > 1 ? ` And ${count(found.length - 1, "more change")}.` : ""}${pass}` };
  }
  return { user, outcome: "same", says: `Nothing measured differs from before in ${their(user)} lines.${pass}` };
}

/**
 * A run folder as one side of a comparison.
 * @param {string} folder
 * @returns {Side}
 */
function readSide(folder) {
  const raw = readRunJson(folder);
  if (isLegacy(raw)) throw new Error(`${folder} is a draft 0 run. Run the journey again to write a v1 run, then compare.`);
  return { folder, run: checkRun(raw).run, measures: readMeasures(folder), calls: readToolCalls(folder, { empty: true }) };
}

/**
 * Compare 2 run folders of the same journey and case.
 * @param {string} before the run folder before the change
 * @param {string} after the run folder after it
 * @param {{replies?: boolean}} [options]
 * @returns {Comparison}
 */
export function compareFolders(before, after, options = {}) {
  const [was, now] = [readSide(before), readSide(after)];
  const named = (/** @type {Side} */ side) => `${side.run.journey.name}${side.run.journey.case ? ` (case ${side.run.journey.case})` : ""}`;
  if (was.run.journey.name !== now.run.journey.name || !sameCase(was.run, now.run)) {
    throw new Error(`These runs are of different journeys or cases, so they cannot be compared. Before: ${named(was)}. After: ${named(now)}.`);
  }
  return compareRuns(was, now, options);
}

/**
 * What `journeysfirst compare` prints: the journey and both runs, then one line for each user.
 * @param {Comparison} c
 * @param {{markdown?: boolean}} [options] markdown: a table for a pull request
 */
export function compareReport(c, { markdown = false } = {}) {
  const { journey } = c.after.run;
  const name = `${journey.name}${journey.case ? ` (${journey.case})` : ""}`;
  if (markdown) {
    const cell = (/** @type {string} */ text) => text.replace(/\r?\n/g, " ").replace(/\|/g, "\\|");
    const rows = c.users.map((u) => `| ${cell(name)} | ${cell(u.user)} | ${OUTCOMES[u.outcome]} | ${cell(u.says)} |`);
    return `| Journey | User | Outcome | What changed |\n| --- | --- | --- | --- |\n${rows.join("\n")}\n`;
  }
  const wide = Math.max(...c.users.map((u) => u.user.length));
  return [name, `  before  ${c.before.folder}  ${resultOf(c.before.run)}`, `  after   ${c.after.folder}  ${resultOf(c.after.run)}`,
    ...c.users.map((u) => `  ${u.user.padEnd(wide)}  ${OUTCOMES[u.outcome].toLowerCase().padEnd(12)}  ${u.says}`)].join("\n");
}

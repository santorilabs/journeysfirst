// The compare page for 2 runs of a journey: one sentence for each user, then each
// line of the runs. A measured line that does not differ is folded. Each line has the
// clicks each run took, when measured, then one screen at the full width of the page
// with a switch between after, before and side by side. One at a time, they sit in the
// same box at the same scale, so flipping shows only what differs. Side by side is the
// two next to each other, or stacked on a phone. What differs is written under it in
// words. compare.js decides everything shown here.
import { copyFileSync, lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { FILE_NAME } from "../format/runfile.js";
import { readRunJson } from "../format/run-folder.js";
import { esc, isCheck, runTitle, screenshotFile } from "../shared/display.js";
import { OUTCOMES, compareFolders } from "./compare.js";
import { badge, tabs } from "./primitives.js";
import { forDisplay, layout } from "./review.js";
import { roleName } from "./run-player.js";
import { count, seconds } from "./tool-calls.js";

/**
 * @typedef {import("./compare.js").Comparison} Comparison
 * @typedef {import("./compare.js").Side} Side
 * @typedef {{before: (name: string | undefined) => string | undefined, after: (name: string | undefined) => string | undefined, shown?: Shown}} Links
 *   before, after: the address of a screenshot of each run. shown: the run with its journey's title and promise, when known.
 * @typedef {{journey?: {name?: string, title?: string}, promise?: string}} Shown
 */

/** A side by name, with the branch and commit it tested and when it ran, when the run has them. @param {Side} side @param {string} name */
const tested = (side, name) => {
  const { branch, commit } = side.run.repos?.[0] ?? {};
  const at = side.run.started_at;
  return `${name}${branch ? `: ${branch}` : ""}${commit ? ` @ ${String(commit).slice(0, 7)}` : ""}${at ? `, ${new Date(at).toLocaleString()}` : ""}`;
};

/** One sentence for each user, worst first. @param {Comparison} c */
const userRows = (c) => c.users.map((u) => `<div class="row"><span class="title">${badge(u.outcome, OUTCOMES[u.outcome])} ${esc(roleName(u.user))}</span><span class="summary">${esc(u.says)}</span></div>`).join("");

/** How many users have each outcome, as tags. @param {Comparison} c */
const tally = (c) => Object.entries(OUTCOMES).map(([outcome, label]) => [c.users.filter((u) => u.outcome === outcome).length, outcome, label]).filter(([n]) => n)
  .map(([n, outcome, label]) => badge(String(outcome), `${n} ${String(label).toLowerCase()}`)).join(" ");

/**
 * The compare page for 2 runs.
 * @param {Comparison} c
 * @param {Links} links
 */
export function comparePage(c, links) {
  const { run } = c.after;
  const planted = typeof run.tags?.planted === "string" ? `<section class="problems cmp-callout"><p><b>Planted for a demo.</b> ${esc(run.tags.planted)}</p></section>` : "";
  const pairs = c.steps.map((pair) => {
    const same = pair.measured && !pair.items.length;
    const shot = (/** @type {string} */ side, /** @type {string | undefined} */ src) => `<figure data-side="${side}"><figcaption class="line-kind">${side}</figcaption>${src ? `<img src="${esc(src)}" alt="The screen after step ${pair.n}, ${side}">` : `<p class="empty">The run ${side} has no screenshot for this step.</p>`}</figure>`;
    const file = (/** @type {Side} */ side) => screenshotFile(side.run.steps[pair.n - 1]?.screenshots?.[0]);
    const column = (/** @type {string} */ name, /** @type {typeof pair.before} */ { actions }) => `<div class="cmp-side"><p class="line-kind">${name}</p>
      ${actions.length ? `<ol class="cmp-actions">${actions.map((a) => `<li>${a.field ? "fill" : a.name.startsWith("open ") ? "" : "click"} ${esc(a.name)}${typeof a.ms === "number" && !a.field ? ` <span class="how">${esc(a.ms)} ms</span>` : ""}</li>`).join("")}</ol>` : '<p class="how">No click or field.</p>'}</div>`;
    const head = `<p class="line-kind">Step ${pair.n} · ${pair.isCheck ? "Check" : "Action"}${pair.by ? ` · ${esc(roleName(pair.by))}` : ""} · ${badge(pair.state)}${same ? " · same as before" : ""}</p><h2>${esc(pair.text)}</h2>`;
    const body = `${pair.before.actions.length || pair.after.actions.length ? `<div class="cmp-cols">${column("before", pair.before)}${column("after", pair.after)}</div>` : ""}
      <div class="cmp-flip">${tabs(`Which screen at step ${pair.n}`, CHOICES)}
        <div class="cmp-frame">${shot("before", links.before(file(c.before)))}${shot("after", links.after(file(c.after)))}</div></div>
      ${pair.items.length ? `<ul class="findings">${pair.items.map(itemHtml).join("")}</ul>` : ""}`;
    // A measured step with nothing different is folded, so the steps that differ stand out.
    return same ? `<details class="cmp-step" id="step-${pair.n}"><summary>${head}</summary>${body}</details>` : `<section class="cmp-step" id="step-${pair.n}">${head}${body}</section>`;
  });
  const whole = c.items.filter((item) => item.step === undefined);
  const sides = /** @type {Array<[string, Side]>} */ ([["before", c.before], ["after", c.after]]);
  const calls = whole.length ? `<section class="cmp-step"><p class="line-kind">The whole run · Agent</p><h2>The agent's tool calls</h2>
    <div class="cmp-cols">${sides.map(([name, side]) => `<div class="cmp-side"><p class="line-kind">${name}</p><ol class="cmp-actions">${[...side.calls.values()].flat().map((call) => `<li>${esc(call.tool)} <span class="${call.error ? "error" : "how"}">${call.error ? "error" : call.ms === undefined ? "" : esc(seconds(call.ms))}</span></li>`).join("")}</ol></div>`).join("")}</div>
    <ul class="findings">${whole.map(itemHtml).join("")}</ul></section>` : "";
  const checks = run.steps.filter(isCheck);
  const differ = c.steps.filter((pair) => pair.items.length).length;
  const measured = c.steps.some((pair) => pair.measured);
  const name = `${runTitle(links.shown ?? run)}${run.journey.case ? ` (${run.journey.case})` : ""}`;
  const facts = [tested(c.before, "before"), tested(c.after, "after")];
  return layout(`${name}: before and after`, `<section class="strip cmp-strip">
      <p class="verdict-row">${tally(c)}</p>
      <h1>${esc(links.shown?.promise ?? name)}</h1>
      <ul class="facts cmp-runs">${facts.map((fact) => `<li>${esc(fact)}</li>`).join("")}</ul>
    </section>
    <div class="cmp-body">${planted}${c.why ? `<section class="problems cmp-callout"><p><b>Not compared.</b> ${esc(c.why)}</p></section>` : ""}
    <div class="rows">${userRows(c)}</div>
    ${pairs.length > 1 ? `<div class="cmp-all"><span class="line-kind">Every step</span>${tabs("Which screen in every step", CHOICES)}</div>` : ""}
    <p class="how cmp-note">${c.why ? "" : measured ? `${differ} of ${count(c.steps.length, "step")} differ from before. ${c.same} measured the same and ${c.same === 1 ? "is" : "are"} folded. ` : "The 2 runs were not both measured, so only the screenshots are shown. "}${checks.filter((s) => s.verdict === "passed").length} of ${count(checks.length, "check")} passed after. A change that makes a user's work harder never fails a check.</p>
    ${pairs.join("")}${calls}${PRIVATE}</div>${pairs.length ? `<script>${FLIP_SCRIPT}</script>` : ""}`, [{ text: "Compare" }, { text: name }]);
}

const PRIVATE = '<p class="how cmp-note">This page is a file on your machine. Nobody else sees it until you put it somewhere.</p>';

/**
 * Write the compare page for 2 run folders into a new folder, with the screenshots it shows
 * from both runs, so it opens from disk. A tool's reply text is left out.
 * @param {string} before the run folder before the change
 * @param {string} after the run folder after it
 * @param {string} out a new folder
 * @returns {string} the page's path
 */
export function writeComparePage(before, after, out) {
  const c = compareFolders(before, after, { replies: false });
  const target = resolve(out);
  mkdirSync(target);
  /** @param {"before" | "after"} side @returns {(name: string | undefined) => string | undefined} */
  const copy = (side) => (name) => {
    const from = join(side === "before" ? before : after, name ?? "");
    if (!name || !FILE_NAME.test(name) || !/\.(png|jpe?g|gif|webp|avif)$/i.test(name) || !lstatSync(from, { throwIfNoEntry: false })?.isFile()) return undefined;
    mkdirSync(join(target, side), { recursive: true });
    copyFileSync(from, join(target, side, name));
    return `${side}/${name}`;
  };
  const page = join(target, "index.html");
  writeFileSync(page, comparePage(c, { before: copy("before"), after: copy("after"), shown: forDisplay(readRunJson(after)) }));
  return page;
}

/** One measured change, in words. @param {import("./compare.js").Item} item */
const itemHtml = (item) => `<li><p class="says">${badge(item.kind, OUTCOMES[item.kind])} ${esc(item.says)}</p></li>`;

/** The choices of a screen switch. After shows first. */
const CHOICES = [{ name: "after", label: "after" }, { name: "before", label: "before" }, { name: "both", label: "side by side" }];

/**
 * The switch between the screen after, the screen before and side by side.
 * Without it, a page shows both, before first. With it, one is shown in the box the two
 * share, or both next to each other. After is shown first. An arrow key on a switch
 * steps through its choices. The switch at the top sets every step's.
 */
const FLIP_SCRIPT = `const flips = [...document.querySelectorAll(".cmp-flip")];
const choose = (box, side, focus) => {
  for (const tab of box.querySelectorAll(".tab")) {
    const on = tab.dataset.tab === side;
    tab.setAttribute("aria-selected", String(on));
    tab.tabIndex = on ? 0 : -1;
    if (on && focus) tab.focus();
  }
};
const show = (flip, side, focus) => {
  choose(flip, side, focus);
  flip.classList.toggle("both", side === "both");
  flip.querySelector(".cmp-frame").classList.toggle("cmp-cols", side === "both");
  for (const figure of flip.querySelectorAll("figure")) figure.classList.toggle("shown", figure.dataset.side === side);
};
const wire = (box, pick) => {
  box.classList.add("on");
  pick("after");
  box.addEventListener("click", (e) => { const tab = e.target.closest(".tab"); if (tab) pick(tab.dataset.tab); });
  box.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const tabs = [...box.querySelectorAll(".tab")];
    pick(tabs[(tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true") + step + tabs.length) % tabs.length].dataset.tab, true);
  });
};
for (const flip of flips) wire(flip, (side, focus) => show(flip, side, focus));
for (const all of document.querySelectorAll(".cmp-all")) wire(all, (side, focus) => { choose(all, side, focus); for (const flip of flips) show(flip, side); });`;

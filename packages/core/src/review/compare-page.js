// The compare page: the run page, given 2 runs. The run player shows each step's
// screenshot from the run before or after, or both side by side, chosen with one
// switch under the strip. Each step's line says whether it got worse, changed or
// stayed the same when both runs measured it. Its card says what differs. The
// third tab has one sentence for each user. compare.js decides everything shown here.
import { copyFileSync, lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { FILE_NAME } from "../format/runfile.js";
import { readRunJson } from "../format/run-folder.js";
import { esc, runTitle, screenshotFile, stepState } from "../shared/display.js";
import { OUTCOMES, compareFolders, resultOf } from "./compare.js";
import { badge, tabs } from "./primitives.js";
import { checkSummary, forDisplay, layout, runDetails, stripHtml } from "./review.js";
import { RUN_PLAYER_SCRIPT, roleName, runPlayerHtml } from "./run-player.js";

/**
 * @typedef {import("./compare.js").Comparison} Comparison
 * @typedef {import("./compare.js").Side} Side
 * @typedef {import("./compare.js").Item} Item
 * @typedef {{before: (name: string | undefined) => string | undefined, after: (name: string | undefined) => string | undefined, shown?: Shown}} Links
 *   before, after: the address of a screenshot of each run. shown: the run with its journey's title and promise, when known.
 * @typedef {{journey?: {name?: string, title?: string}, promise?: string}} Shown
 */

/** A side by name, with the branch and commit it tested and when it ran, when the run has them, and its result. @param {Side} side @param {string} name */
const tested = (side, name) => {
  const { branch, commit } = side.run.repos?.[0] ?? {};
  const at = side.run.started_at;
  return `${name}: ${[branch && `${branch}${commit ? ` @ ${String(commit).slice(0, 7)}` : ""}`, at && new Date(at).toLocaleString(), resultOf(side.run)].filter(Boolean).join(", ")}`;
};

/** One measured change, in words. @param {Item} item */
const said = (item) => `<p><b>${OUTCOMES[item.kind]}.</b> ${esc(item.says)}</p>`;

/** The clicks and fields of one side of a line. @param {string} name @param {import("../runner/measure.js").ActionTime[]} actions */
const clicks = (name, actions) => `<p class="how">${name}: ${actions.length ? actions.map((a) => `${a.field ? "fill" : a.name.startsWith("open ") ? "" : "click"} ${a.name}`.trim()).map(esc).join(", ") : "no click or field"}.</p>`;

/** What the switch offers. After shows first. */
const CHOICES = [{ name: "after", label: "after" }, { name: "before", label: "before" }, { name: "both", label: "side by side" }];
const SWITCH = "Which run to show";

/**
 * The compare page for 2 runs.
 * @param {Comparison} c
 * @param {Links} links
 */
export function comparePage(c, links) {
  const { run } = c.after;
  const steps = c.steps.map((pair) => {
    const shot = (/** @type {"before" | "after"} */ side) => {
      const src = links[side](screenshotFile(c[side].run.steps[pair.n - 1]?.screenshots?.[0]));
      return `<figure data-side="${side}"><figcaption class="line-kind">${side}</figcaption>${src ? `<img src="${esc(src)}" alt="The screen at step ${pair.n}, ${side}">` : `<p class="empty">The run ${side} has no screenshot for this step.</p>`}</figure>`;
    };
    const figures = `<div class="sides">${shot("before")}${shot("after")}</div>`;
    const card = pair.measured
      ? `${pair.items.map(said).join("")}${clicks("Before", pair.before.actions)}${clicks("After", pair.after.actions)}`
      : '<p class="how">Not measured in both runs.</p>';
    const kind = pair.items.some((item) => item.kind === "worse") ? "worse" : pair.items.length ? "changed" : "same";
    const step = c.after.run.steps[pair.n - 1];
    return { n: pair.n, text: pair.text, isCheck: pair.isCheck, by: pair.by, state: pair.measured ? kind : step && stepState(step), label: pair.measured ? OUTCOMES[kind] : undefined,
      card: `${card}<noscript>${figures}</noscript>`, shot: `${figures}<p class="caption">Step ${pair.n}: ${esc(pair.text)}</p>` };
  });
  const worse = c.items.filter((item) => item.kind === "worse").length;
  const found = c.steps.some((pair) => pair.measured) || c.items.length ? (worse ? `Got worse ${worse}` : `Changes ${c.items.length}`) : "Findings";
  const users = `<section class="start" aria-label="Each user"><h2>Each user</h2><ul class="findings">${c.users.map((u) => `<li><p class="says">${badge(u.outcome, OUTCOMES[u.outcome])} ${esc(roleName(u.user))}</p><p>${esc(u.says)}</p></li>`).join("")}</ul>
    ${c.why ? `<p class="how">${esc(c.why)}</p>` : ""}${c.items.filter((item) => item.step === undefined).map(said).join("")}</section>`;
  const details = ["before", "after"].map((side) => `<section class="start"><h2>${side}</h2>${runDetails(/** @type {any} */ (c[/** @type {"before" | "after"} */ (side)].run))}</section>`).join("");
  const tally = Object.entries(OUTCOMES).map(([outcome, label]) => [c.users.filter((u) => u.outcome === outcome).length, outcome, label]).filter(([n]) => n)
    .map(([n, outcome, label]) => badge(String(outcome), `${n} ${String(label).toLowerCase()}`)).join(" ");
  const name = `${runTitle(links.shown ?? run)}${run.journey.case ? ` (${run.journey.case})` : ""}`;
  const open = c.steps.find((pair) => pair.items.some((item) => item.kind === "worse")) ?? c.steps.find((pair) => pair.items.length) ?? c.steps[0];
  return layout(name, `${stripHtml(tally, checkSummary(/** @type {any} */ (run)), [tested(c.before, "before"), tested(c.after, "after")], links.shown?.promise ?? name)}
     ${tabs(SWITCH, CHOICES)}
     ${runPlayerHtml({ steps, videos: [], openAt: open?.n ?? 1, stills: true, panels: [{ name: "found", label: found, html: users }, { name: "details", label: "Run details", html: details }] })}
     <script>${RUN_PLAYER_SCRIPT}</script><script>${SWITCH_SCRIPT}</script>`,
    [{ text: "Compare" }, { text: name }, { text: "before and after" }], true);
}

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

/**
 * The switch between after, before and side by side, for the whole page. It sets
 * which figures the stage shows. Without it, both show, each labelled. A click or
 * the left and right arrow keys choose.
 */
const SWITCH_SCRIPT = `{
  const player = document.querySelector(".run-player"), box = document.querySelector('.tabs[aria-label="${SWITCH}"]');
  const show = (side, focus) => {
    player.dataset.side = side;
    for (const tab of box.querySelectorAll(".tab")) {
      const on = tab.dataset.tab === side;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on && focus) tab.focus();
    }
  };
  box.addEventListener("click", (e) => { const tab = e.target.closest(".tab"); if (tab) show(tab.dataset.tab); });
  box.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const tabs = [...box.querySelectorAll(".tab")];
    show(tabs[(tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true") + step + tabs.length) % tabs.length].dataset.tab, true);
  });
  show("after");
}`;

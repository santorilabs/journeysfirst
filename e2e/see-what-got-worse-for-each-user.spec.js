import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "journeysfirst/playwright";
import { REPO, markTime, playwrightOf, run, sayIfFailed, show } from "./support.js";

const EXAMPLE = join(REPO, "examples/claims-review");
const CLI = join(REPO, "packages/core/bin/journeysfirst.js");

test.journey("journeys/see-what-got-worse-for-each-user.journey.yaml", { measure: false }, async ({ journey }) => {
  test.setTimeout(180_000);
  const started = Date.now();
  try {
    const agent = await journey.page("agent");
    const you = await journey.page("you");
    const dir = mkdtempSync(join(tmpdir(), "jf-compare-"));
    const runs = join(dir, "journey-runs");
    /** @param {Record<string, string>} env */
    const play = (env) => run(EXAMPLE, process.execPath, [playwrightOf(EXAMPLE), "test", "--output", join(dir, "test-results")], { ...env, JOURNEYSFIRST_RUNS_DIR: runs });
    /** @param {{output: string} | undefined} played */
    const written = (played) => {
      const made = /wrote (.+)\/run\.json/.exec(played?.output ?? "")?.[1];
      return made ? { folder: made, run: JSON.parse(readFileSync(join(made, "run.json"), "utf8")) } : null;
    };
    /** @type {{before?: {status: number | null, output: string}, after?: {status: number | null, output: string}}} */
    const played = {};

    await journey.step("The agent runs the journey before the change and with the change.", { by: "agent", caption: "The agent runs the journey before the change and with the change." }, async () => {
      played.before = play({});
      // The planted change: the billing code is under Details, then Billing.
      played.after = play({ DEMO_MOVED_FIELD: "1" });
      sayIfFailed("before the change", played.before);
      sayIfFailed("the change", played.after);
      await show(agent, "The agent runs the journey before the change and with the change", `${played.before.output}\n${played.after.output}`);
    });

    const [onEarlier, onChange] = [written(played.before), written(played.after)];
    await journey.check("both-runs-pass", { by: "agent", caption: "Checking that every check passed in both runs." }, async () => {
      const results = [onEarlier?.run.result, onChange?.run.result];
      const passed = results.every((result) => result === "passed");
      return { passed, proof: "Read the result of each run.", evidence: [{ source: "page", url: "http://127.0.0.1:9/", login: "agent", saw: `before ${results[0]}, after ${results[1]}` }], reason: "A run did not pass, so there is nothing to compare.", caption: passed ? "every check passed in both runs." : "a run did not pass." };
    });

    let printed = "";
    const page = join(dir, "compare");
    await journey.step("The agent compares the run before with the run after and writes the compare page.", { by: "agent", caption: "The agent compares the 2 runs and writes the compare page." }, async () => {
      printed = run(REPO, process.execPath, [CLI, "compare", onEarlier?.folder ?? "none", onChange?.folder ?? "none", "--out", page]).output;
      await show(agent, "journeysfirst compare", printed);
    });

    await journey.check("agent-reads-got-worse", { by: "agent", caption: "Checking what the agent reads about you." }, async () => {
      const line = printed.split("\n").find((text) => /^\s*you\s/.test(text)) ?? "";
      const passed = /got worse/i.test(line) && /billing code/i.test(line) && /2 clicks/.test(line);
      return { passed, proof: "Read the line for you in what compare printed.", evidence: [{ source: "page", url: "http://127.0.0.1:9/", login: "agent", saw: line.trim() || "no line for you" }], reason: "Compare did not say that your work got worse.", caption: passed ? "the agent reads that the billing code is 2 clicks further." : "compare did not say what got worse." };
    });

    await journey.step("You open the compare page.", { by: "you", caption: "You open the compare page." }, async () => {
      await you.goto(pathToFileURL(join(page, "index.html")).href);
    });
    const seen = (/** @type {string} */ saw) => [{ source: "page", url: you.url(), login: "you", saw }];

    await journey.check("you-see-got-worse", { by: "you", caption: "Checking what the page says about you." }, async () => {
      const top = (await you.locator(".strip").innerText()).replace(/\s+/g, " ");
      const line = (await you.locator('.line[data-step="1"]').innerText()).replace(/\s+/g, " ");
      const passed = /got worse/i.test(top) && /2 of 2 checks passed/i.test(top) && /got worse/i.test(line) && !(await you.locator(".verdict.failed, .verdict.broke").count());
      return { passed, proof: "Read the strip at the top and the line of step 1.", evidence: seen(`${top} | ${line}`), reason: "The page does not say that your work got worse while the checks pass.", caption: passed ? "you got worse, and every check still passes." : "the page does not say what got worse." };
    });

    /** The screens the stage shows now: whose each is, its address and its box in the stage. */
    const showing = () => you.locator(".shot:not([hidden]) figure").evaluateAll((list) => list.filter((f) => getComputedStyle(f).display !== "none").map((f) => {
      const img = f.querySelector("img");
      const [box, stage] = [img?.getBoundingClientRect(), /** @type {Element} */ (f.closest(".rp-main")).getBoundingClientRect()];
      return { side: f.dataset.side, src: img?.getAttribute("src") ?? "", box: box ? [box.left - stage.left, box.top - stage.top, box.width].map(Math.round) : [] };
    }));
    const card = (/** @type {number} */ n) => you.locator(`.step-card[data-step="${n}"]`);

    await journey.check("you-see-what-differs", { by: "you", caption: "Checking the open step." }, async () => {
      const said = (await card(1).innerText()).replace(/\s+/g, " ");
      const shown = await showing();
      const passed = /billing code/i.test(said) && /2 clicks later/.test(said) && shown.length === 1 && shown[0].side === "after";
      return { passed, proof: "Read the card of the open step and looked at the stage.", evidence: seen(`${said} | stage: ${shown.map((s) => s.side).join(", ") || "nothing"}`), reason: "The open step does not say the billing code is 2 clicks further, with the screen after on the stage.", caption: passed ? "the billing code is 2 clicks further, and the stage shows after." : "the open step does not say what differs." };
    });

    const after = (await showing())[0];
    const sides = you.getByRole("tablist", { name: "Which run to show" });
    /** @type {Awaited<ReturnType<typeof showing>>} */
    let flipped = [];
    await journey.step("Show the run before.", { by: "you", caption: "You show the run before." }, async () => {
      await sides.getByRole("tab", { name: "before" }).click();
      flipped = await showing();
    });

    await journey.check("you-flip-to-before", { by: "you", caption: "Checking that the screen flips in place." }, async () => {
      await sides.getByRole("tab", { selected: true }).press("ArrowLeft");
      const back = await showing();
      const inPlace = flipped.length === 1 && flipped[0].side === "before" && flipped[0].src !== after?.src && String(flipped[0].box) === String(after?.box);
      const passed = inPlace && back.length === 1 && back[0].src === after?.src;
      return { passed, proof: "Chose before with a click, and went back with an arrow key.", evidence: seen(`the screen before ${inPlace ? "in the same place" : "not in the same place"}, then ${back[0]?.side === "after" ? "the screen after again" : "no screen after"}`), reason: "The screen does not flip to before in place and back.", caption: passed ? "the screen before shows in the same place, then the screen after again." : "the screen does not flip in place." };
    });

    await journey.step("Show both side by side.", { by: "you", caption: "You choose side by side." }, async () => {
      await sides.getByRole("tab", { name: "side by side" }).click();
    });

    await journey.check("you-see-side-by-side", { by: "you", caption: "Checking that both screens show at once." }, async () => {
      const shown = await showing();
      const passed = shown.length === 2 && shown[0].side === "before" && shown[1].side === "after" && shown[0].src !== shown[1].src && shown[0].box[2] === shown[1].box[2];
      return { passed, proof: "Chose side by side and looked at the stage.", evidence: seen(`${shown.length} screens showing: ${shown.map((s) => s.side).join(", ") || "none"}`), reason: "The page does not show the screens before and after at once.", caption: passed ? "the screens before and after show at once, at the same size." : "the two screens do not show at once." };
    });

    await journey.step("Choose step 2.", { by: "you", caption: "You choose step 2." }, async () => {
      await you.locator('.line[data-step="2"]').click();
    });

    await journey.check("you-see-step-2", { by: "you", caption: "Checking that the page moved to step 2." }, async () => {
      const shown = await showing();
      const said = (await card(2).innerText()).replace(/\s+/g, " ");
      const passed = shown.length === 2 && shown.every((s) => /step-2\.png$/.test(s.src)) && /2 clicks/.test(said) && /Details, click Billing/.test(said);
      return { passed, proof: "Chose step 2 in the list, then looked at the stage and the card.", evidence: seen(`${shown.map((s) => s.src).join(", ")} | ${said}`), reason: "The stage or the card did not move to step 2.", caption: passed ? "both screens of step 2 show, and its card says the 2 extra clicks." : "the page did not move to step 2." };
    });

    await journey.check("you-see-it-was-planted", { by: "you", caption: "Checking that the page says the change was planted." }, async () => {
      await you.locator(".steps-panel").getByRole("tab", { name: "Run details" }).click();
      const shown = await you.locator('.panel[data-panel="details"]').innerText();
      const passed = /planted/i.test(shown);
      return { passed, proof: "Read the run details of both runs.", evidence: seen(passed ? "the run after says the change was planted" : "no word that it was planted"), reason: "The page does not say the change was planted.", caption: passed ? "the page says the change was planted." : "the page does not say it was planted." };
    });
  } finally {
    markTime("see-what-got-worse-for-each-user pass", Date.now() - started);
  }
});

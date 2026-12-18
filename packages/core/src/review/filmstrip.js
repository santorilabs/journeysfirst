// The screenshots on a run's row in the run list: a few of the run's steps,
// in order, so a person sees what the run walked before opening it. A step
// that failed is always one of them, and is marked.
import { esc, screenshotFile, stepState } from "../shared/display.js";

/** The most screenshots one row shows. */
const MOST = 6;

/**
 * @typedef {{n: number, file: string, failed: boolean}} RowShot n: the step, counted from 1. file: its first screenshot.
 */

/**
 * The steps a row shows: at most `most` of the steps that have a screenshot,
 * spread evenly from the first to the last. A step that failed takes the place
 * of the nearest one that did not.
 * @param {Array<{screenshots?: import("../shared/display.js").Screenshot[]}>} steps
 * @param {number} [most]
 * @returns {RowShot[]}
 */
export function pickShots(steps, most = MOST) {
  const shots = steps.flatMap((step, i) => {
    const file = screenshotFile(step.screenshots?.[0]);
    return file ? [{ n: i + 1, file, failed: stepState(/** @type {any} */ (step)) === "failed" }] : [];
  });
  if (shots.length <= most) return shots;
  const picked = new Set(Array.from({ length: most }, (_, i) => Math.round((i * (shots.length - 1)) / (most - 1))));
  shots.forEach((shot, i) => {
    if (!shot.failed || picked.has(i)) return;
    const nearest = [...picked].filter((p) => !shots[p].failed).sort((a, b) => Math.abs(a - i) - Math.abs(b - i))[0];
    if (nearest === undefined) return;
    picked.delete(nearest);
    picked.add(i);
  });
  return [...picked].sort((a, b) => a - b).map((i) => shots[i]);
}

/**
 * A row's screenshots, as HTML. Empty when the run has none that can be shown.
 * It sits inside the row's link, so it holds no link of its own.
 * @param {Array<{screenshots?: import("../shared/display.js").Screenshot[]}>} steps
 * @param {(name: string) => string | undefined} url the address of a file in the run's folder, when it can be shown
 */
export function filmstripHtml(steps, url) {
  const thumbs = pickShots(steps)
    .map((shot) => {
      const src = url(shot.file);
      return src ? `<span class="thumb${shot.failed ? " bad" : ""}"><img src="${esc(src)}" alt="Step ${shot.n}${shot.failed ? ", which failed" : ""}" loading="lazy" decoding="async"><span class="thumb-n">${shot.n}</span></span>` : "";
    })
    .join("");
  return thumbs ? `<span class="thumbs">${thumbs}</span>` : "";
}

/** Styles for filmstripHtml. */
export const FILMSTRIP_CSS = `.row .thumbs{grid-column:1/-1;display:flex;gap:var(--s-sm);margin-top:var(--s-sm);overflow-x:auto}
/* 6 screenshots of a 16:10 screen fit the row. A wider screen's scroll sideways. */
.row{container-type:inline-size}
.thumb{position:relative;flex:none;height:min(8rem,calc((100cqw - 5*var(--s-sm))/6*.625));border-radius:var(--r-sm);overflow:hidden;border:1px solid var(--line);background:var(--chalk)}
.thumb img{width:auto;height:100%;margin:0;border:0;border-radius:0}
.thumb-n{position:absolute;top:var(--s-xs);left:var(--s-xs);min-width:var(--s-lg);padding:0 var(--s-xs);border-radius:var(--r-xs);background:var(--black);color:var(--white);font:500 var(--fs-xs)/1.75 var(--mono);text-align:center}
.thumb.bad{outline:2px solid var(--fail);outline-offset:-2px}.thumb.bad .thumb-n{background:var(--fail)}
@media(max-width:54em){.thumb{height:6rem}}`;

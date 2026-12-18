export type RowShot = {
    n: number;
    file: string;
    failed: boolean;
};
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
export declare function pickShots(steps: Array<{
    screenshots?: import("../shared/display.js").Screenshot[];
}>, most?: number): RowShot[];
/**
 * A row's screenshots, as HTML. Empty when the run has none that can be shown.
 * It sits inside the row's link, so it holds no link of its own.
 * @param {Array<{screenshots?: import("../shared/display.js").Screenshot[]}>} steps
 * @param {(name: string) => string | undefined} url the address of a file in the run's folder, when it can be shown
 */
export declare function filmstripHtml(steps: Array<{
    screenshots?: import("../shared/display.js").Screenshot[];
}>, url: (name: string) => string | undefined): string;
/** Styles for filmstripHtml. */
export declare const FILMSTRIP_CSS = ".row .thumbs{grid-column:1/-1;display:flex;gap:var(--s-sm);margin-top:var(--s-sm);overflow-x:auto}\n/* 6 screenshots of a 16:10 screen fit the row. A wider screen's scroll sideways. */\n.row{container-type:inline-size}\n.thumb{position:relative;flex:none;height:min(8rem,calc((100cqw - 5*var(--s-sm))/6*.625));border-radius:var(--r-sm);overflow:hidden;border:1px solid var(--line);background:var(--chalk)}\n.thumb img{width:auto;height:100%;margin:0;border:0;border-radius:0}\n.thumb-n{position:absolute;top:var(--s-xs);left:var(--s-xs);min-width:var(--s-lg);padding:0 var(--s-xs);border-radius:var(--r-xs);background:var(--black);color:var(--white);font:500 var(--fs-xs)/1.75 var(--mono);text-align:center}\n.thumb.bad{outline:2px solid var(--fail);outline-offset:-2px}.thumb.bad .thumb-n{background:var(--fail)}\n@media(max-width:54em){.thumb{height:6rem}}";

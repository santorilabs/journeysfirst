export type Comparison = import("./compare.js").Comparison;
export type Side = import("./compare.js").Side;
export type Item = import("./compare.js").Item;
export type Links = {
    before: (name: string | undefined) => string | undefined;
    after: (name: string | undefined) => string | undefined;
    shown?: Shown;
};
export type Shown = {
    journey?: {
        name?: string;
        title?: string;
    };
    promise?: string;
};
/**
 * The compare page for 2 runs.
 * @param {Comparison} c
 * @param {Links} links
 */
export declare function comparePage(c: Comparison, links: Links): string;
/**
 * Write the compare page for 2 run folders into a new folder, with the screenshots it shows
 * from both runs, so it opens from disk. A tool's reply text is left out.
 * @param {string} before the run folder before the change
 * @param {string} after the run folder after it
 * @param {string} out a new folder
 * @returns {string} the page's path
 */
export declare function writeComparePage(before: string, after: string, out: string): string;

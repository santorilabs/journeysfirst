/** Every outcome a user can have, worst first, with what a page calls it. */
export declare const OUTCOMES: {
    broke: string;
    worse: string;
    not_verified: string;
    not_compared: string;
    changed: string;
    same: string;
};
export type Run = import("../format/runfile.js").Run;
export type Measure = import("./measured.js").Measure;
export type ToolCall = import("./tool-calls.js").ToolCall;
export type Side = {
    run: Run;
    measures: Map<number, Measure>;
    calls: Map<string, ToolCall[]>;
    folder?: string;
};
export type Item = {
    criterion: string;
    says: string;
    step?: number;
    kind: "worse" | "changed";
    by: string;
    measured: Record<string, any>;
};
export type UserLine = {
    user: string;
    outcome: keyof typeof OUTCOMES;
    says: string;
};
export type StepPair = {
    n: number;
    text: string;
    by?: string;
    isCheck: boolean;
    state?: string;
    items: Item[];
    measured: boolean;
    before: {
        actions: import("../runner/measure.js").ActionTime[];
    };
    after: {
        actions: import("../runner/measure.js").ActionTime[];
    };
};
export type Comparison = {
    why: string | null;
    users: UserLine[];
    items: Item[];
    steps: StepPair[];
    same: number;
    before: Side;
    after: Side;
};
/** A run's result in the words the run page uses, like "Not fully checked". @param {Run} run */
export declare const resultOf: (run: Run) => string;
/**
 * @param {Side} before the run before the change
 * @param {Side} after the run after it
 * @param {{replies?: boolean}} [options] replies: false leaves a tool's reply text out, for a page shared without transcripts.
 * @returns {Comparison}
 */
export declare function compareRuns(before: Side, after: Side, { replies }?: {
    replies?: boolean;
}): Comparison;
/**
 * Compare 2 run folders of the same journey and case.
 * @param {string} before the run folder before the change
 * @param {string} after the run folder after it
 * @param {{replies?: boolean}} [options]
 * @returns {Comparison}
 */
export declare function compareFolders(before: string, after: string, options?: {
    replies?: boolean;
}): Comparison;
/**
 * What `journeysfirst compare` prints: the journey and both runs, then one line for each user.
 * @param {Comparison} c
 * @param {{markdown?: boolean}} [options] markdown: a table for a pull request
 */
export declare function compareReport(c: Comparison, { markdown }?: {
    markdown?: boolean;
}): string;

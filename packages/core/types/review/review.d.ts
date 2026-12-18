export type Request = import("node:http").IncomingMessage;
export type Response = import("node:http").ServerResponse;
export type MediaItem = import("../shared/display.js").MediaItem;
export type Run = import("../format/runfile.js").Run;
export type Finding = import("../format/runfile.js").Finding;
export type StepFields = Partial<import("../format/runfile.js").ActionStep & import("../format/runfile.js").CheckStep>;
export type ShownRun = Run & {
    journey: {
        title?: string;
    };
    promise?: string;
    legacy?: boolean;
    problems?: string[];
};
export type RunEntry = {
    journey: string;
    id: string;
    run: ShownRun;
};
export type AppReport = {
    line: number;
    summary: string;
    users: Array<{
        user: string;
        outline: string | null;
        requests: Array<{
            line: number | null;
            method: string;
            path: string;
            status: number;
        }>;
        errors: Array<{
            line: number | null;
            text: string;
        }>;
        more?: {
            requests?: number;
            errors?: number;
        };
    }>;
};
/**
 * @typedef {import("node:http").IncomingMessage} Request
 * @typedef {import("node:http").ServerResponse} Response
 * @typedef {import("../shared/display.js").MediaItem} MediaItem
 * @typedef {import("../format/runfile.js").Run} Run
 * @typedef {import("../format/runfile.js").Finding} Finding
 * @typedef {Partial<import("../format/runfile.js").ActionStep & import("../format/runfile.js").CheckStep>} StepFields an action or a check, field by field
 * @typedef {Run & {journey: {title?: string}, promise?: string, legacy?: boolean, problems?: string[]}} ShownRun a run as the page shows it
 * @typedef {{journey: string, id: string, run: ShownRun}} RunEntry
 * @typedef {{line: number, summary: string, users: Array<{user: string, outline: string|null,
 *   requests: Array<{line: number|null, method: string, path: string, status: number}>,
 *   errors: Array<{line: number|null, text: string}>, more?: {requests?: number, errors?: number}}>}} AppReport
 *   failure.json, written by the runner when a run fails (see src/runner/reported.js)
 */
/**
 * Listens on 127.0.0.1 unless you pass another host, so the runs stay on this machine.
 * @param {{dir?: string, port?: number, host?: string}} [options]
 */
export declare function serveReview({ dir, port, host }?: {
    dir?: string;
    port?: number;
    host?: string;
}): import("node:http").Server<typeof import("node:http").IncomingMessage, typeof import("node:http").ServerResponse>;
/**
 * Every run folder under root, newest first, in v1 terms.
 * @param {string} root
 * @param {{followSymlinks?: boolean}} [options]
 * @returns {RunEntry[]}
 */
export declare function listRuns(root: string, { followSymlinks }?: {
    followSymlinks?: boolean;
}): RunEntry[];
/**
 * A run as the rules say it stands, never as stored (see checkRun). Problems
 * from validation (against the journey when journeys/<name>.journey.yaml is
 * found) are kept to show on the page.
 * @param {any} raw a parsed run.json, not yet validated
 * @returns {ShownRun}
 */
export declare function forDisplay(raw: any): ShownRun;
/**
 * A draft 0 run file (it has outcomes) in v1 field names, for display only:
 * each step is an action, followed by its outcomes as checks.
 * @param {any} run a parsed draft 0 run.json
 * @returns {ShownRun}
 */
export declare function fromLegacy(run: any): ShownRun;
/**
 * Whether a file in a run folder is a screenshot a page can show.
 * @param {string} folder the run folder @param {string} name
 */
export declare const isShot: (folder: string, name: string) => boolean;
/**
 * @param {RunEntry[]} runs @param {(journey: string, id: string) => string} runUrl
 * @param {(journey: string, id: string, name: string) => string | undefined} shotUrl the address of a run's screenshot,
 *   when it can be shown. With none, the rows have no screenshots.
 */
export declare function indexPage(runs: RunEntry[], runUrl?: (journey: string, id: string) => string, shotUrl?: (journey: string, id: string, name: string) => string | undefined): string;
/** @param {ShownRun} run */
export declare function checkSummary(run: ShownRun): string;
/** @param {ShownRun} run */
export declare function runDetails(run: ShownRun): string;
/**
 * @param {ShownRun} run
 * @param {string} journey
 * @param {string} id
 * @param {string} folder the run folder on disk, to say where its trace is
 * @param {{file: (name: string | undefined) => string | undefined, captions: (name: string) => string | undefined, includeTranscripts?: boolean}} [assets] approved exported assets
 */
export declare function runPage(run: ShownRun, journey: string, id: string, folder: string, assets?: {
    file: (name: string | undefined) => string | undefined;
    captions: (name: string) => string | undefined;
    includeTranscripts?: boolean;
}): string;
/**
 * The strip at the top of a run page: the verdict, a summary, facts, and the promise.
 * @param {string} verdict as HTML @param {string} summary @param {string[]} facts @param {string} heading
 * @param {string} [result] the run's result, which colors the strip's top edge. A page that is not one run's has none.
 */
export declare function stripHtml(verdict: string, summary: string, facts: string[], heading: string, result?: string): string;
/**
 * @param {string} heading
 * @param {string} body
 * @param {Array<{text: string, href?: string}>} path where this page is, for the header bar. The last one is this page.
 * @param {boolean} [fit] the page fills one screen and its panels scroll, where a page otherwise scrolls as a whole
 */
export declare function layout(heading: string, body: string, path: Array<{
    text: string;
    href?: string;
}>, fit?: boolean): string;

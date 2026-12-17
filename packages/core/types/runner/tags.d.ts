/**
 * A run's tags: the browser, then the device from the Playwright project
 * (its name, its screen size and whether it has touch), then the caller's
 * own tags, which win.
 * @param {import("@playwright/test").Browser} browser
 * @param {{name?: string, use?: {viewport?: {width: number, height: number} | null, hasTouch?: boolean}} | undefined} project
 * @param {Record<string, unknown> | undefined} tags the caller's tags: names and values
 * @returns {Record<string, unknown>}
 */
export declare function runTags(browser: import("@playwright/test").Browser, project: {
    name?: string;
    use?: {
        viewport?: {
            width: number;
            height: number;
        } | null;
        hasTouch?: boolean;
    };
} | undefined, tags: Record<string, unknown> | undefined): Record<string, unknown>;

/**
 * A run's tags: the browser, then the device from the Playwright project
 * (its name, its screen size and whether it has touch), then the caller's
 * own tags, which win.
 * @param {import("@playwright/test").Browser} browser
 * @param {{name?: string, use?: {viewport?: {width: number, height: number} | null, hasTouch?: boolean}} | undefined} project
 * @param {Record<string, unknown> | undefined} tags the caller's tags: names and values
 * @returns {Record<string, unknown>}
 */
export function runTags(browser, project, tags) {
  if (tags !== undefined && (tags === null || typeof tags !== "object" || Array.isArray(tags))) {
    throw new Error(`tags must be an object of names and values, like { environment: "staging" }, not ${Array.isArray(tags) ? "a list" : String(tags)}.`);
  }
  /** @type {Record<string, unknown>} */
  const device = {};
  if (project?.name) device.project = project.name;
  const viewport = project?.use?.viewport;
  if (viewport?.width && viewport?.height) device.viewport = `${viewport.width}x${viewport.height}`;
  if (project?.use?.hasTouch) device.touch = true;
  return { browser: `${browser.browserType().name()} ${browser.version()}`, ...device, ...tags };
}

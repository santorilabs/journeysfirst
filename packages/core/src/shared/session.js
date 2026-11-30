// An agent's saved session, read into rows: what it said, each command it ran
// and each call it made to a tool server, in order. It imports nothing, so a
// browser or a server can load it. The review page draws the rows (review/session.js).

const MAX_PART_CHARS = 64 * 1024;

/**
 * One thing the agent did.
 * @typedef {{kind: "said" | "command" | "call", name: string, where?: string, ok: boolean, at?: number, ms?: number,
 *   note?: string, parts: Array<{label: string, text: string}>, step?: number}} SessionItem
 *   name: the command, the tool, or what was said. where: the tool's server. at: seconds into the run.
 *   note: a short fact for the row's end, like "exit 1". step: the step this row ended, when it recorded one.
 * @typedef {{says?: unknown, check?: unknown, id?: unknown}} StepLike
 */

/**
 * The file a run kept its agent's session in, when it kept one.
 * @param {{media?: unknown}} run
 * @returns {string | undefined}
 */
export function sessionFile(run) {
  const media = Array.isArray(run.media) ? run.media : [];
  return media.find((m) => m?.kind === "transcript" && typeof m.file === "string" && m.file.endsWith("session.jsonl"))?.file;
}

/**
 * The rows in a session file. Reads both forms Codex saves: its session
 * record (each line has a time) and the events it prints (no times).
 * @param {string} text one JSON object per line
 * @param {string} [startedAt] when the run started, to say how far in each row is
 * @param {StepLike[]} [steps] the run's steps, to find where each one ended
 * @returns {SessionItem[]}
 */
export function sessionItems(text, startedAt, steps = []) {
  const start = startedAt ? Date.parse(startedAt) : NaN;
  /** @type {SessionItem[]} */
  const items = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    const done = event?.type === "item.completed" ? event.item : event?.type === "event_msg" && event.payload?.type === "item_completed" ? event.payload.item : null;
    if (!done || typeof done !== "object") continue;
    const item = fromItem(done);
    if (!item) continue;
    const seconds = (Date.parse(event.timestamp) - start) / 1000;
    if (Number.isFinite(seconds) && seconds >= 0) item.at = seconds;
    if (item.kind === "command") item.step = stepRecorded(item.name, steps);
    items.push(item);
  }
  return items;
}

/** @param {Record<string, any>} item */
function fromItem(item) {
  const type = String(item.type ?? "").replaceAll("_", "").toLowerCase();
  if (type === "agentmessage") {
    const said = typeof item.text === "string" ? item.text : texts(item.content);
    return said.trim() ? /** @type {SessionItem} */ ({ kind: "said", name: said.trim(), ok: true, parts: [] }) : null;
  }
  if (type === "commandexecution") {
    const command = Array.isArray(item.command) ? (item.command.length === 3 && /^-l?c$/.test(item.command[1]) ? item.command[2] : item.command.join(" ")) : String(item.command ?? "");
    const failed = typeof item.exit_code === "number" && item.exit_code !== 0;
    return /** @type {SessionItem} */ ({ kind: "command", name: command, ok: !failed, note: failed ? `exit ${item.exit_code}` : undefined,
      parts: part("Output", item.aggregated_output) });
  }
  if (type === "mcptoolcall") {
    const error = typeof item.error === "string" ? item.error : item.error?.message;
    const failed = Boolean(error) || item.status === "failed" || item.result?.is_error === true || item.result?.isError === true;
    return /** @type {SessionItem} */ ({ kind: "call", name: String(item.tool ?? ""), where: String(item.server ?? ""), ok: !failed, ms: milliseconds(item.duration),
      parts: [...part("Sent", item.arguments), ...part("Got back", texts(item.result?.content) || item.result), ...part("Error", error)] });
  }
  return null;
}

/** The text in a list of content parts. @param {unknown} content */
const texts = (content) => (Array.isArray(content) ? content.map((c) => (typeof c?.text === "string" ? c.text : "")).filter(Boolean).join("\n") : "");

/** One part of a row, laid out so a person can read it. @param {string} label @param {unknown} value */
function part(label, value) {
  if (value === undefined || value === null || value === "") return [];
  let shown = value;
  if (typeof value === "string") {
    try {
      shown = JSON.parse(value);
    } catch {}
  }
  const text = typeof shown === "string" ? shown : JSON.stringify(shown, null, 2);
  return [{ label, text: text.length > MAX_PART_CHARS ? `${text.slice(0, MAX_PART_CHARS)}\n(cut here: the rest is in the session file)` : text }];
}

/** @param {unknown} duration */
function milliseconds(duration) {
  if (typeof duration === "number") return duration;
  const d = /** @type {{secs?: unknown, nanos?: unknown}} */ (duration);
  return d && typeof d.secs === "number" && typeof d.nanos === "number" ? d.secs * 1000 + d.nanos / 1e6 : undefined;
}

/**
 * The step a command recorded as over. An agent writes each step's result to
 * results.jsonl as it goes: {"line":2,...} for an action, {"id":"...",...} for a check.
 * @param {string} command @param {StepLike[]} steps
 */
function stepRecorded(command, steps) {
  if (!command.includes("results.jsonl")) return undefined;
  let last;
  // Inside a shell's double quotes each quote of the record is written \\", so read it that way when nothing reads as written.
  const plain = records(command);
  for (const record of plain.length ? plain : records(command.replaceAll('\\"', '"'))) {
    // As the runner reads a result: a check by its id, an action by its line. A line inside a check's refs is a line of a kept file.
    const n = typeof record.id === "string" ? steps.findIndex((s) => s?.id === record.id) + 1 : Number.isInteger(record.line) ? record.line : 0;
    if (n >= 1 && n <= steps.length) last = Math.max(last ?? 0, n);
  }
  return last;
}

/**
 * Each whole JSON object written out in a command's text.
 * @param {string} command
 * @returns {Array<Record<string, any>>}
 */
function records(command) {
  const found = [];
  let depth = 0, start = -1, inText = false;
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (inText) {
      if (c === "\\") i++;
      else if (c === '"') inText = false;
    } else if (c === '"' && depth) inText = true;
    else if (c === "{" && depth++ === 0) start = i;
    else if (c === "}" && depth && --depth === 0) {
      try {
        const record = JSON.parse(command.slice(start, i + 1));
        if (record && typeof record === "object") found.push(record);
      } catch {}
    }
  }
  return found;
}


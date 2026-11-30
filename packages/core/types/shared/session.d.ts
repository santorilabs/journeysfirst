export type SessionItem = {
    kind: "said" | "command" | "call";
    name: string;
    where?: string;
    ok: boolean;
    at?: number;
    ms?: number;
    note?: string;
    parts: Array<{
        label: string;
        text: string;
    }>;
    step?: number;
};
export type StepLike = {
    says?: unknown;
    check?: unknown;
    id?: unknown;
};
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
export declare function sessionFile(run: {
    media?: unknown;
}): string | undefined;
/**
 * The rows in a session file. Reads both forms Codex saves: its session
 * record (each line has a time) and the events it prints (no times).
 * @param {string} text one JSON object per line
 * @param {string} [startedAt] when the run started, to say how far in each row is
 * @param {StepLike[]} [steps] the run's steps, to find where each one ended
 * @returns {SessionItem[]}
 */
export declare function sessionItems(text: string, startedAt?: string, steps?: StepLike[]): SessionItem[];

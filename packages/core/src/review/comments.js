// Comments on the review page. A comment is a person's call on a check or a
// finding: the record `journeysfirst add-review` writes (see addReview), so a
// run has one list of calls however they were made. The local review server
// takes new ones from its own pages only. An exported page shows them and has
// no box to write one.
import { addReview } from "../format/run-folder.js";
import { esc } from "../shared/display.js";

/**
 * @typedef {import("node:http").IncomingMessage} Request
 * @typedef {import("node:http").ServerResponse} Response
 * @typedef {{by?: unknown, at?: unknown, on?: unknown, says?: unknown}} Call one entry of a run's reviews, not yet trusted
 */

/** The most a comment and a name may hold, in characters. */
const LIMITS = { says: 2000, by: 120 };
/** The most a request may send, in bytes. */
const MOST_BYTES = 16 * 1024;

/** @param {unknown} iso */
const when = (iso) => (typeof iso === "string" && iso ? new Date(iso).toLocaleString() : "");

/**
 * The comments on one check or finding, then a box to add one.
 * @param {Call[]} reviews the run's reviews
 * @param {unknown} on the check id or finding id
 * @param {boolean} live whether this page can take a new comment
 */
export function commentsHtml(reviews, on, live) {
  if (typeof on !== "string" || !on) return "";
  const calls = reviews.filter((r) => r.on === on).map((r) => `<li class="call"><b>${esc(r.by)}</b> <span class="how">${esc(when(r.at))}</span><p>${esc(r.says)}</p></li>`).join("");
  if (!calls && !live) return "";
  const box = live
    ? `<form class="comment-form" data-on="${esc(on)}">
        <label><span class="how">Comment</span><textarea name="says" rows="2" maxlength="${LIMITS.says}" required></textarea></label>
        <div class="comment-row"><label><span class="how">Your name</span><input name="by" maxlength="${LIMITS.by}" autocomplete="name" required></label><button type="submit">Add comment</button></div>
        <p class="error" role="alert" hidden></p>
      </form>`
    : "";
  return `<div class="comments"><ul class="calls" aria-label="Comments">${calls}</ul>${box}</div>`;
}

/**
 * Takes one comment sent by a review page and writes it into the run.
 * Only a page this server served may send one: another site open in the same
 * browser can reach 127.0.0.1 too, and must not write into a run.
 * @param {Request} req
 * @param {Response} res
 * @param {string} folder the run folder
 */
export function takeComment(req, res, folder) {
  /** @param {number} status @param {string} message */
  const refuse = (status, message) => void res.writeHead(status, { "content-type": "text/plain; charset=utf-8" }).end(message);
  if (req.method !== "POST") return refuse(405, "Send a comment with POST.");
  if (!sameOrigin(req)) return refuse(403, "Comments come from the review page itself. From a terminal, use: journeysfirst add-review <run folder> --on <id> --by <person> --says \"<their words>\"");
  if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return refuse(415, "Send the comment as JSON: {on, by, says}.");
  /** @type {Buffer[]} */
  const parts = [];
  let size = 0;
  req.on("data", (/** @type {Buffer} */ part) => {
    size += part.length;
    if (size <= MOST_BYTES) parts.push(part);
  });
  req.on("end", () => {
    if (size > MOST_BYTES) return refuse(413, `A comment can be ${LIMITS.says} characters at most.`);
    try {
      const sent = JSON.parse(Buffer.concat(parts).toString("utf8"));
      const text = (/** @type {keyof typeof LIMITS} */ field) => (typeof sent?.[field] === "string" ? sent[field].trim() : "");
      const [says, by] = [text("says"), text("by")];
      if (!says || !by || typeof sent?.on !== "string") return refuse(400, "A comment needs your name and some words.");
      if (says.length > LIMITS.says || by.length > LIMITS.by) return refuse(400, `A comment can be ${LIMITS.says} characters at most, and a name ${LIMITS.by}.`);
      const call = { on: sent.on, by, says, at: new Date().toISOString() };
      // The run is not compared with its journey file here: a journey that changed since the run
      // shows as a problem on the page, and is no reason to refuse a comment on what the run did.
      addReview(folder, call);
      res.writeHead(201, { "content-type": "application/json" }).end(JSON.stringify({ ...call, shown_at: when(call.at) }));
    } catch (error) {
      refuse(400, String(/** @type {Error | undefined} */ (error)?.message ?? error));
    }
  });
}

/**
 * Whether the request came from a page of this server. A browser names the
 * page's origin on every POST a script sends.
 * @param {Request} req
 */
function sameOrigin(req) {
  const site = req.headers["sec-fetch-site"];
  if (site !== undefined && site !== "same-origin") return false;
  try {
    return new URL(String(req.headers.origin)).host === req.headers.host;
  } catch {
    return false;
  }
}

/** Styles for commentsHtml. */
export const COMMENTS_CSS = `.comments{margin-top:var(--s-sm)}
.calls{list-style:none;margin:0;padding:0}.calls:empty{display:none}
.findings .calls .call,.call{padding:var(--s-sm) var(--s-md);margin:var(--s-xs) 0;border:0;border-left:2px solid var(--yellow-300);border-radius:0 var(--r-sm) var(--r-sm) 0;background:var(--chalk)}
.call p{margin:var(--s-xs) 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
.comment-form{display:grid;gap:var(--s-sm);margin-top:var(--s-sm)}.comment-form label{display:grid;gap:var(--s-xs);min-width:0}
.comment-form textarea,.comment-form input{width:100%;font:inherit;color:inherit;background:var(--white);border:1px solid var(--line);border-radius:var(--r-sm);padding:var(--s-sm)}
.comment-form textarea{resize:vertical;min-height:calc(var(--control)*1.5)}.comment-form input{height:var(--control)}
.comment-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--s-sm);align-items:end}
.comment-form button{height:var(--control);padding:0 var(--s-md);border-radius:var(--r-full);background:var(--black);color:var(--white);font:var(--label-strong)}
.comment-form button:disabled{background:var(--gray-500);cursor:default}.comment-form .error{margin:0}.comment-form .error[hidden]{display:none}`;

/** Wires every comment box on the page. Runs in the browser. */
export const COMMENTS_SCRIPT = `
for (const form of document.querySelectorAll(".comment-form")) {
  const by = form.elements.by, says = form.elements.says, button = form.querySelector("button"), error = form.querySelector(".error");
  // A person types their name once. The browser keeps it for the next comment.
  try { by.value = localStorage.getItem("journeysfirst-name") || ""; } catch {}
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    button.disabled = true; error.hidden = true;
    try {
      const sent = await fetch(location.pathname.replace(/\\/$/, "") + "/reviews", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ on: form.dataset.on, by: by.value, says: says.value }) });
      if (!sent.ok) throw new Error(await sent.text());
      const call = await sent.json();
      try { localStorage.setItem("journeysfirst-name", call.by); } catch {}
      const item = document.createElement("li"), name = document.createElement("b"), at = document.createElement("span"), words = document.createElement("p");
      item.className = "call"; at.className = "how";
      name.textContent = call.by; at.textContent = call.shown_at; words.textContent = call.says;
      item.append(name, " ", at, words);
      const calls = form.parentElement.querySelector(".calls");
      calls.append(item);
      // A check's line says how many comments it has.
      const said = form.closest("li").querySelector(".line .said");
      if (said) { said.textContent = calls.children.length + (calls.children.length === 1 ? " comment" : " comments"); said.hidden = false; }
      says.value = "";
    } catch (failed) {
      error.textContent = "The comment was not saved. " + (failed.message || failed);
      error.hidden = false;
    }
    button.disabled = false;
  });
}
`;

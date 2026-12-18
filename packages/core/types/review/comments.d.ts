export type Request = import("node:http").IncomingMessage;
export type Response = import("node:http").ServerResponse;
export type Call = {
    by?: unknown;
    at?: unknown;
    on?: unknown;
    says?: unknown;
};
/**
 * The comments on one check or finding, then a box to add one.
 * @param {Call[]} reviews the run's reviews
 * @param {unknown} on the check id or finding id
 * @param {boolean} live whether this page can take a new comment
 */
export declare function commentsHtml(reviews: Call[], on: unknown, live: boolean): string;
/**
 * Takes one comment sent by a review page and writes it into the run.
 * Only a page this server served may send one: another site open in the same
 * browser can reach 127.0.0.1 too, and must not write into a run.
 * @param {Request} req
 * @param {Response} res
 * @param {string} folder the run folder
 */
export declare function takeComment(req: Request, res: Response, folder: string): undefined;
/** Styles for commentsHtml. */
export declare const COMMENTS_CSS = ".comments{margin-top:var(--s-sm)}\n.calls{list-style:none;margin:0;padding:0}.calls:empty{display:none}\n.findings .calls .call,.call{padding:var(--s-sm) var(--s-md);margin:var(--s-xs) 0;border:0;border-left:2px solid var(--yellow-300);border-radius:0 var(--r-sm) var(--r-sm) 0;background:var(--chalk)}\n.call p{margin:var(--s-xs) 0 0;white-space:pre-wrap;overflow-wrap:anywhere}\n.comment-form{display:grid;gap:var(--s-sm);margin-top:var(--s-sm)}.comment-form label{display:grid;gap:var(--s-xs);min-width:0}\n.comment-form textarea,.comment-form input{width:100%;font:inherit;color:inherit;background:var(--white);border:1px solid var(--line);border-radius:var(--r-sm);padding:var(--s-sm)}\n.comment-form textarea{resize:vertical;min-height:calc(var(--control)*1.5)}.comment-form input{height:var(--control)}\n.comment-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--s-sm);align-items:end}\n.comment-form button{height:var(--control);padding:0 var(--s-md);border-radius:var(--r-full);background:var(--black);color:var(--white);font:var(--label-strong)}\n.comment-form button:disabled{background:var(--gray-500);cursor:default}.comment-form .error{margin:0}.comment-form .error[hidden]{display:none}";
/** Wires every comment box on the page. Runs in the browser. */
export declare const COMMENTS_SCRIPT = "\nfor (const form of document.querySelectorAll(\".comment-form\")) {\n  const by = form.elements.by, says = form.elements.says, button = form.querySelector(\"button\"), error = form.querySelector(\".error\");\n  // A person types their name once. The browser keeps it for the next comment.\n  try { by.value = localStorage.getItem(\"journeysfirst-name\") || \"\"; } catch {}\n  form.addEventListener(\"submit\", async (e) => {\n    e.preventDefault();\n    button.disabled = true; error.hidden = true;\n    try {\n      const sent = await fetch(location.pathname.replace(/\\/$/, \"\") + \"/reviews\", { method: \"POST\", headers: { \"content-type\": \"application/json\" }, body: JSON.stringify({ on: form.dataset.on, by: by.value, says: says.value }) });\n      if (!sent.ok) throw new Error(await sent.text());\n      const call = await sent.json();\n      try { localStorage.setItem(\"journeysfirst-name\", call.by); } catch {}\n      const item = document.createElement(\"li\"), name = document.createElement(\"b\"), at = document.createElement(\"span\"), words = document.createElement(\"p\");\n      item.className = \"call\"; at.className = \"how\";\n      name.textContent = call.by; at.textContent = call.shown_at; words.textContent = call.says;\n      item.append(name, \" \", at, words);\n      const calls = form.parentElement.querySelector(\".calls\");\n      calls.append(item);\n      // A check's line says how many comments it has.\n      const said = form.closest(\"li\").querySelector(\".line .said\");\n      if (said) { said.textContent = calls.children.length + (calls.children.length === 1 ? \" comment\" : \" comments\"); said.hidden = false; }\n      says.value = \"\";\n    } catch (failed) {\n      error.textContent = \"The comment was not saved. \" + (failed.message || failed);\n      error.hidden = false;\n    }\n    button.disabled = false;\n  });\n}\n";

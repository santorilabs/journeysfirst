// Fails if the open core depends on private code, or if any tracked text file
// names something private. Checks:
//   1. packages/core/src imports only node:, relative files and the allowlist.
//   2. Every tracked text file (code, skills, templates, docs, examples,
//      workflows, agent rules) is free of the deny list below.
//   3. No tracked file is an agent's memory or local settings.
//   4. When PRIVATE_TERMS is set (newline-separated regular expressions, kept
//      outside this repo), no tracked file path or line matches one. Files
//      given with --meta (PR title, body, commit messages) are checked against
//      these terms only. A match prints the file and line, never the term.
//      --require-terms fails when the list is missing, for CI runs that have it.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

const REPO = new URL("..", import.meta.url).pathname;
const SELF = "scripts/check-names.mjs"; // it holds the deny list, so it is not scanned for it
const ALLOWED_IMPORTS = new Set(["yaml", "@playwright/test"]);
const IMPORT = /(?:import|export)\s[^"']*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;

// Removed before the deny list runs: the public repo and the copyright holder
// (also as "Santori_Labs", the spelling in a badge URL).
const ALLOWED_TEXT = [/santorilabs\/journeysfirst\b/gi, /Santori[ _]Labs/g];
const DENY = [
  { name: "Tempo", pattern: /tempo(?!r)/i }, // not "temporary" or "temporal"
  { name: "Santori", pattern: /santori/i },
  { name: "station.site", pattern: /station\.site/i },
  { name: "journeysfirst-cloud", pattern: /journeysfirst-cloud/i },
  { name: "a private session, attachment, or team message link", pattern: /https?:\/\/(?:app\.devin\.ai\/(?:sessions|attachments)\/|[\w-]+\.slack\.com\/archives\/)/i },
];
// An agent's memory or local settings belongs on the machine that made it.
const AGENT_PRIVATE_PATH = /(^|\/)(MEMORY\.md|settings\.local\.json)$|(^|\/)\.claude\/(projects|memory)\//i;
const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g;
// Test addresses and GitHub's noreply addresses are fine. Any other address may be a real person's.
const allowedEmail = (domain) => /(^|\.)example\.test$/i.test(domain) || /(^|\.)noreply\.github\.com$/i.test(domain);
const PRIVATE_HIT = "matches a private term. Remove that text; if you are unsure what it is, ask the person who owns the repo";

/**
 * Reads the private term list: 1 regular expression per line, matched without case.
 * Blank lines and lines starting with # are skipped. A bad line is reported by number only.
 * @param {string | undefined} raw
 * @returns {{ terms: RegExp[], errors: string[] }}
 */
export function parsePrivateTerms(raw) {
  const terms = [];
  const errors = [];
  (raw ?? "").split(/\r?\n/).forEach((line, i) => {
    const source = line.trim();
    if (!source || source.startsWith("#")) return;
    try {
      terms.push(new RegExp(source, "i"));
    } catch {
      errors.push(`PRIVATE_TERMS line ${i + 1} is not a valid regular expression.`);
    }
  });
  return { terms, errors };
}

/**
 * @param {{ path: string, text: string | null }[]} files Tracked files. text is null for a binary file.
 * @param {{ privateTerms?: RegExp[], meta?: { path: string, text: string }[] }} [options]
 * @returns {string[]}
 */
export function findProblems(files, { privateTerms = [], meta = [] } = {}) {
  const problems = [];
  const privateMatch = (/** @type {string} */ s) => privateTerms.some((term) => term.test(s));
  for (const { path, text } of files) {
    if (AGENT_PRIVATE_PATH.test(path)) problems.push(`${path}: is an agent's memory or local settings. Remove it from the repo.`);
    if (privateMatch(path)) problems.push(`${path}: its path ${PRIVATE_HIT}.`);
    if (text === null) continue; // binary, like a PNG
    if (path.startsWith("packages/core/src/") && /\.m?js$/.test(path)) problems.push(...importProblems(path, text));
    text.split("\n").forEach((line, i) => {
      const where = `${path}:${i + 1}`;
      if (privateMatch(line)) problems.push(`${where}: ${PRIVATE_HIT}.`);
      if (path === SELF) return;
      const cleaned = ALLOWED_TEXT.reduce((s, allowed) => s.replace(allowed, ""), line);
      for (const { name, pattern } of DENY) if (pattern.test(cleaned)) problems.push(`${where}: names ${name}`);
      for (const [, domain] of line.matchAll(EMAIL)) if (!allowedEmail(domain)) problems.push(`${where}: has an email address at ${domain}. Use one at example.test.`);
    });
  }
  for (const { path, text } of meta) {
    text.split("\n").forEach((line, i) => {
      if (privateMatch(line)) problems.push(`${path}:${i + 1}: ${PRIVATE_HIT}.`);
    });
  }
  return problems;
}

/**
 * @param {string} file
 * @param {string} text
 */
function importProblems(file, text) {
  const found = [];
  for (const match of text.matchAll(IMPORT)) {
    const spec = match[1] ?? match[2];
    // A subpath of an allowed package, like @playwright/test/reporter, is that package.
    const pkg = spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/");
    if (spec.startsWith(".") || spec.startsWith("node:") || ALLOWED_IMPORTS.has(pkg)) continue;
    found.push(`${file}: imports "${spec}"`);
  }
  return found;
}

function main() {
  const args = process.argv.slice(2);
  const metaPaths = args.flatMap((arg, i) => (args[i - 1] === "--meta" ? [arg] : []));
  const { terms, errors } = parsePrivateTerms(process.env.PRIVATE_TERMS);
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: REPO }).toString().split("\0").filter(Boolean);
  const files = tracked.map((path) => {
    const bytes = readFileSync(join(REPO, path));
    return { path, text: bytes.includes(0) ? null : bytes.toString("utf8") };
  });
  const meta = metaPaths.map((path) => ({ path: basename(path), text: readFileSync(path, "utf8") }));
  const missing = args.includes("--require-terms") && !terms.length ? ["PRIVATE_TERMS is missing or empty, so the private term check cannot run. A maintainer must set the secret for this repo."] : [];
  const problems = [...missing, ...errors, ...findProblems(files, { privateTerms: terms, meta })];
  if (problems.length) {
    console.error(`Private names or code in the open core. Remove or replace each one:\n${problems.join("\n")}`);
    process.exit(1);
  }
  const termNote = terms.length ? `, ${terms.length} private terms` : ", no private term list";
  console.log(`check-names: ok (${tracked.length} tracked files${termNote})`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();

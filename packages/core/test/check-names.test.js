// scripts/check-names.mjs: the private term list comes from the environment, and
// a match names the file and line but never the term.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { findProblems, parsePrivateTerms } from "../../../scripts/check-names.mjs";

const { terms } = parsePrivateTerms("# made-up terms for this test\n\nblue-otter-notes\nquiet harbor rule\\s+book\n");

test("a line or path matching a private term fails with file and line, and never prints the term", () => {
  const problems = findProblems(
    [
      { path: "docs/guide.md", text: "Intro\nSee the Blue-Otter-Notes file.\n" },
      { path: "docs/blue-otter-notes.md", text: "plain text" },
      { path: "skills/x/SKILL.md", text: "the quiet harbor rule   book says so" },
    ],
    { privateTerms: terms },
  );
  assert.deepEqual(
    problems.map((p) => p.split(": ")[0]),
    ["docs/guide.md:2", "docs/blue-otter-notes.md", "skills/x/SKILL.md:1"],
  );
  // The location is already in the change. The message after it never repeats the term.
  for (const p of problems) assert.doesNotMatch(p.slice(p.indexOf(": ") + 2), /otter|harbor/i);
});

test("PR text and commit messages are checked against private terms only", () => {
  const meta = [{ path: "pr-body", text: "Fixes the build.\nCopied from blue-otter-notes.\nCo-Authored-By: A <a@example.test>" }];
  assert.deepEqual(findProblems([], { privateTerms: terms, meta }), [
    "pr-body:2: matches a private term. Remove that text; if you are unsure what it is, ask the person who owns the repo.",
  ]);
});

test("with no private term list, the public rules still run", () => {
  assert.deepEqual(findProblems([{ path: "docs/a.md", text: "blue-otter-notes" }]), []);
  const address = ["a", "vendor.example"].join("@"); // built here so this file passes its own check
  assert.equal(findProblems([{ path: "docs/a.md", text: `write to me at ${address}` }]).length, 1);
});

test("agent memory and local settings files fail", () => {
  const paths = ["MEMORY.md", ".claude/settings.local.json", ".claude/projects/x/notes.md", "e2e/.claude/memory/a.md"];
  const problems = findProblems(paths.map((path) => ({ path, text: "" })));
  assert.equal(problems.length, paths.length);
  assert.deepEqual(findProblems([{ path: ".claude/skills/journey-run/SKILL.md", text: "" }]), []);
});

test("a bad term is reported by line number, without its text", () => {
  const { terms: good, errors } = parsePrivateTerms("fine-term\nbroken(unclosed\n");
  assert.equal(good.length, 1);
  assert.deepEqual(errors, ["PRIVATE_TERMS line 2 is not a valid regular expression."]);
});

test("--require-terms fails when the term list is missing, and passes the public rules without it", () => {
  const script = new URL("../../../scripts/check-names.mjs", import.meta.url).pathname;
  const env = { ...process.env, PRIVATE_TERMS: "" };
  const strict = spawnSync(process.execPath, [script, "--require-terms"], { env, encoding: "utf8" });
  assert.equal(strict.status, 1);
  assert.match(strict.stderr, /PRIVATE_TERMS is missing or empty/);
  assert.equal(spawnSync(process.execPath, [script], { env, encoding: "utf8" }).status, 0);
});

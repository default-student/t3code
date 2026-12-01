#!/usr/bin/env node
// Fork GT catalogs = upstream's catalog verbatim with the fork keys (stored in
// .agents/fork/i18n/<app>/<locale>.json) on top, away from upstream's appends.
// `save [--base <rev>]` stores keys upstream lacks; `[apply] [--upstream <rev>] [--check]` rebuilds.
// <rev>: MERGE_HEAD while merging, else merge-base HEAD upstream/main. Needs `vp` (env.sh).
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const APPS = { web: "apps/web", mobile: "apps/mobile" };

function git(...gitArgs) {
  const result = NodeChildProcess.spawnSync("git", gitArgs, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1 << 30,
  });
  return result.status === 0 ? result.stdout : undefined;
}

const root = NodeChildProcess.execFileSync("git", ["rev-parse", "--show-toplevel"], {
  cwd: import.meta.dirname,
  encoding: "utf8",
}).trim();
const storeDir = NodePath.join(root, ".agents/fork/i18n");

const args = process.argv.slice(2);
const mode = args[0] === "save" || args[0] === "apply" ? args.shift() : "apply";
const option = (name) => {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
};
const check = args.includes("--check");

const revExists = (rev) => git("rev-parse", "-q", "--verify", `${rev}^{commit}`) !== undefined;

function upstreamRev(explicit) {
  let rev = explicit;
  if (rev === undefined && revExists("MERGE_HEAD")) rev = "MERGE_HEAD";
  if (rev === undefined && revExists("upstream/main")) {
    rev = git("merge-base", "HEAD", "upstream/main")?.trim();
  }
  if (rev === undefined || !revExists(rev)) {
    throw new Error("No upstream revision: pass --base/--upstream <rev> or fetch upstream/main.");
  }
  return rev;
}

function catalogsOf(app) {
  const config = JSON.parse(
    NodeFS.readFileSync(NodePath.join(root, APPS[app], "gt.config.json"), "utf8"),
  );
  const dir = NodePath.posix.join(APPS[app], NodePath.posix.dirname(config.files.gt.output));
  return [config.defaultLocale, ...config.locales].toSorted().map((locale) => ({
    locale,
    path: `${dir}/${locale}.json`,
  }));
}

/** Splits a catalog's top-level object into entry spans, so entries keep their exact text. */
function splitCatalog(text) {
  let i = text.indexOf("{") + 1;
  const skipSpace = () => {
    while (/\s/.test(text[i])) i++;
  };
  const skipString = () => {
    i++;
    while (text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
    i++;
  };
  const entries = [];
  skipSpace();
  const prefix = text.slice(0, i);
  while (text[i] !== "}") {
    const start = i;
    skipString();
    const key = JSON.parse(text.slice(start, i));
    let depth = 0;
    for (;;) {
      const char = text[i];
      if (char === '"') {
        skipString();
        continue;
      }
      if (depth === 0 && (char === "," || char === "}")) break;
      if (char === "{" || char === "[") depth++;
      if (char === "}" || char === "]") depth--;
      i++;
    }
    let end = i;
    while (/\s/.test(text[end - 1])) end--;
    entries.push({ key, text: text.slice(start, end) });
    if (text[i] === ",") i++;
    skipSpace();
  }
  const catalog = { prefix, entries, suffix: text.slice(text.lastIndexOf("}")) };
  if (joinCatalog(catalog) !== text) throw new Error("catalog layout is not `{ entries }`");
  return catalog;
}

const joinCatalog = ({ prefix, entries, suffix }) =>
  `${prefix}${entries.map((entry) => entry.text).join(",\n  ")}\n${suffix}`;

const entryText = (key, value) =>
  `${JSON.stringify(key)}: ${JSON.stringify(value, null, 2).replaceAll("\n", "\n  ")}`;

const sameValue = (left, right) => JSON.stringify(left) === JSON.stringify(right);

/** The text of `path` at `rev`, or undefined when `rev` has no such file. */
function showAt(rev, path) {
  if (git("cat-file", "-e", `${rev}:${path}`) === undefined) return undefined;
  const text = git("show", `${rev}:${path}`);
  if (text === undefined) throw new Error(`git show ${rev}:${path} failed`);
  return text;
}

function readJson(file) {
  try {
    return JSON.parse(NodeFS.readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

function formatFiles(files) {
  if (files.length === 0) return;
  const result = NodeChildProcess.spawnSync("vp", ["fmt", ...files], {
    cwd: root,
    stdio: "inherit",
  });
  if (result.status !== 0) throw new Error("vp fmt failed; source .agents/local/env.sh first.");
}

function save() {
  const base = upstreamRev(option("--base"));
  const written = [];
  for (const app of Object.keys(APPS)) {
    for (const { locale, path } of catalogsOf(app)) {
      const upstreamText = showAt(base, path);
      const upstream = upstreamText === undefined ? {} : JSON.parse(upstreamText);
      const current = readJson(NodePath.join(root, path));
      if (current === undefined) throw new Error(`${path} is not valid JSON; run apply first.`);
      const file = NodePath.join(storeDir, app, `${locale}.json`);
      const previous = readJson(file) ?? {};
      const isFork = (key) => Object.hasOwn(current, key) && !Object.hasOwn(upstream, key);
      const keys = [
        ...Object.keys(previous).filter(isFork),
        ...Object.keys(current).filter((key) => isFork(key) && !Object.hasOwn(previous, key)),
      ];
      const fork = Object.fromEntries(keys.map((key) => [key, current[key]]));
      NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
      NodeFS.writeFileSync(file, `${JSON.stringify(fork, null, 2)}\n`);
      written.push(file);
      console.log(`${path}: ${keys.length} fork keys stored (base ${base})`);
    }
  }
  formatFiles(written);
}

function apply() {
  const rev = upstreamRev(option("--upstream"));
  const changed = [];
  for (const app of Object.keys(APPS)) {
    for (const { locale, path } of catalogsOf(app)) {
      const stored = readJson(NodePath.join(storeDir, app, `${locale}.json`)) ?? {};
      const upstreamText = showAt(rev, path);
      if (upstreamText === undefined) {
        console.log(`${path}: not in ${rev}, left alone`);
        continue;
      }
      const upstream = splitCatalog(upstreamText);
      const upstreamKeys = new Set(upstream.entries.map(({ key }) => key));
      const file = NodePath.join(root, path);
      const currentText = NodeFS.existsSync(file) ? NodeFS.readFileSync(file, "utf8") : "";
      const current = readJson(file);
      const currentEntries = current === undefined ? [] : splitCatalog(currentText).entries;

      const fork = Object.entries(stored)
        .filter(([key]) => !upstreamKeys.has(key))
        .map(([key, value]) => ({ key, value }));
      const unsaved = currentEntries.filter(
        ({ key }) => !upstreamKeys.has(key) && !Object.hasOwn(stored, key),
      );
      if (unsaved.length > 0) {
        console.log(
          `${path}: ${unsaved.length} keys in neither store; run save if they are fork keys`,
        );
      }
      const head = [...fork.map(({ key }) => key), ...unsaved.map(({ key }) => key)];

      // In place: fork keys lead with the stored values, then upstream's entries verbatim.
      const inPlace =
        current !== undefined &&
        currentEntries.length === head.length + upstream.entries.length &&
        head.every((key, index) => currentEntries[index].key === key) &&
        fork.every(({ key, value }) => sameValue(current[key], value)) &&
        upstream.entries.every(
          (entry, index) => currentEntries[head.length + index].text === entry.text,
        ) &&
        currentText.startsWith(upstream.prefix) &&
        currentText.endsWith(`\n${upstream.suffix}`);
      if (inPlace) continue;

      changed.push(path);
      if (check) {
        console.log(`${path}: differs from upstream ${rev} plus the stored fork keys`);
        continue;
      }
      const entries = [
        ...fork.map(({ key, value }) => ({ key, text: entryText(key, value) })),
        ...unsaved,
        ...upstream.entries,
      ];
      NodeFS.writeFileSync(file, joinCatalog({ ...upstream, entries }));
      console.log(`${path}: rebuilt (${fork.length} fork keys on top of ${rev})`);
    }
  }
  if (check) {
    if (changed.length > 0) process.exitCode = 1;
    else console.log("Fork i18n keys are in place.");
    return;
  }
  formatFiles(changed);
  if (changed.length === 0) console.log("Fork i18n keys are in place.");
}

if (mode === "save") save();
else apply();

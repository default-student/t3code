// Fork only, for when upstream changes message hashing and the stored fork keys go stale.
// Usage: node .agents/fork/rekey-fork-i18n.cjs <web|mobile> [upstream-rev, default MERGE_HEAD]
// Copies stored translations to the new keys by English text. Details: .agents/fork/README.md.
const fs = require("fs");
const { execFileSync } = require("child_process");
const [app, rev = "MERGE_HEAD"] = process.argv.slice(2);
const dir = `apps/${app}/src/i18n/translations`;
const storeDir = `.agents/fork/i18n/${app}`;
const up = JSON.parse(
  execFileSync("git", ["show", `${rev}:${dir}/en.json`], { maxBuffer: 1 << 28 }),
);
const gen = JSON.parse(fs.readFileSync(`${dir}/en.json`));
function parse(src) {
  let i = 0;
  function nodes(stop) {
    const out = [];
    let text = "";
    const flush = () => {
      if (text) {
        out.push(text);
        text = "";
      }
    };
    while (i < src.length) {
      const c = src[i];
      if (c === "}" && stop) break;
      if (c === "#" && stop === "plural") {
        flush();
        out.push(["#"]);
        i++;
        continue;
      }
      if (c === "{") {
        flush();
        i++;
        let s = i;
        while (src[i] !== "}" && src[i] !== ",") i++;
        const name = src.slice(s, i).trim();
        if (src[i] === "}") {
          i++;
          out.push([name]);
          continue;
        }
        i++;
        s = i;
        while (src[i] !== ",") i++;
        const kind = src.slice(s, i).trim();
        i++;
        const br = {};
        for (;;) {
          while (src[i] === " ") i++;
          if (src[i] === "}") {
            i++;
            break;
          }
          s = i;
          while (src[i] !== " " && src[i] !== "{") i++;
          const key = src.slice(s, i);
          while (src[i] === " ") i++;
          i++;
          const body = nodes(kind);
          i++;
          br[key] = body.map((x) => (Array.isArray(x) && x[0] === "#" ? [name] : x));
          br[key] = br[key].length === 1 && typeof br[key][0] === "string" ? br[key][0] : br[key];
        }
        out.push([name, kind, br]);
        continue;
      }
      text += c;
      i++;
    }
    flush();
    return out;
  }
  const r = nodes(null);
  return r.length === 1 && typeof r[0] === "string" ? r[0] : r;
}
const strip = (v) =>
  Array.isArray(v)
    ? v.map(strip)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([k, x]) => !(k === "k" && typeof x === "string" && x.startsWith("_gt_value_")))
            .map(([k, x]) => [k, strip(x)]),
        )
      : v;
const conv = (v) => (typeof v === "string" ? parse(v) : strip(v));
const storeEn = JSON.parse(fs.readFileSync(`${storeDir}/en.json`));
const byText = new Map();
for (const [k, v] of Object.entries(storeEn)) byText.set(JSON.stringify(conv(v)), k);
const fresh = Object.keys(gen).filter((k) => !(k in up));
const locales = fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "en.json");
const unmatched = [];
const map = {};
for (const k of fresh) {
  const old = k in storeEn ? k : byText.get(JSON.stringify(gen[k]));
  if (old === undefined) unmatched.push(k);
  else map[k] = old;
}
for (const loc of locales) {
  const store = JSON.parse(fs.readFileSync(`${storeDir}/${loc}`));
  const cat = JSON.parse(fs.readFileSync(`${dir}/${loc}`));
  let n = 0;
  for (const [k, old] of Object.entries(map))
    if (old in store) {
      cat[k] = conv(store[old]);
      n++;
    }
  if (n) fs.writeFileSync(`${dir}/${loc}`, JSON.stringify(cat, null, 2) + "\n");
  console.log(loc, "filled", n);
}
console.log(
  "fresh",
  fresh.length,
  "matched",
  Object.keys(map).length,
  "unmatched",
  unmatched.length,
);
for (const k of unmatched) console.log("UNMATCHED", k, JSON.stringify(gen[k]));

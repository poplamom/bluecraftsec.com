import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../public/", import.meta.url).pathname;
const pages = readdirSync(ROOT).filter((f) => f.endsWith(".html"));
const html = Object.fromEntries(pages.map((p) => [p, readFileSync(join(ROOT, p), "utf8")]));
const each = (check) => pages.flatMap((p) => check(html[p], p).map((m) => `${p}: ${m}`));

test("the site has pages", () => assert.ok(pages.includes("index.html")));

test("internal links and anchors resolve", () => {
  const bad = each((t) =>
    [...t.matchAll(/(?:href|src)="([^"]+)"/g)].map(([, u]) => u)
      .filter((u) => !/^(https?:|mailto:|data:)/.test(u))
      .filter((u) => {
        const [path, hash] = u.split("#");
        if (path && !existsSync(join(ROOT, path === "/" ? "index.html" : path))) return true;
        const target = path && path !== "/" ? html[path] : path === "/" ? html["index.html"] : t;
        return Boolean(hash && target && !target.includes(`id="${hash}"`));
      }));
  assert.deepEqual(bad, []);
});

test("no draft placeholders are left", () => {
  assert.deepEqual(each((t) => t.match(/\[YOUR [^\]]*\]|>\s*Author photo\s*</g) ?? []), []);
});

test("every page has one title, one h1 and a description", () => {
  const count = (t, re) => (t.match(re) ?? []).length;
  assert.deepEqual(each((t) => [
    count(t, /<title>[^<]+<\/title>/g) === 1 ? "" : "title",
    count(t, /<h1[\s>]/g) === 1 ? "" : "h1",
    /<meta name="description" content="[^"]+"/.test(t) ? "" : "description",
  ].filter(Boolean)), []);
});

test("no scripts or inline event handlers", () => {
  assert.deepEqual(each((t) => t.match(/<script[\s>]|<[^>]+\son[a-z]+=/g) ?? []), []);
});

test("the owner's content rules hold", () => {
  // Containment has levels 0 to 2; rebuild and restore are recovery work.
  assert.deepEqual(each((t) => t.match(/\bLevel 3\b/g) ?? []), []);
});

test("every guide has two flows that fit the window", () => {
  // flow.css lays them out; a fixed-width drawing would scroll sideways again.
  const flows = (t) => (t.match(/<div class="flow">/g) ?? []).length;
  assert.deepEqual(each((t, p) => [
    p === "index.html" || flows(t) === 2 ? "" : `${flows(t)} flows`,
    p === "index.html" || t.includes('href="flow.css"') ? "" : "flow.css is not linked",
    /[^-]width: \d{4}px/.test(t) ? "fixed width over 999px" : "",
  ].filter(Boolean)), []);
});

test("every table can turn into cards on a narrow screen", () => {
  // tables.css shows data-label beside each value, so it must match the column heading.
  const text = (s) => s.replace(/<[^>]+>/g, "").trim();
  const bad = each((t, p) => {
    const tables = t.match(/<table[\s>].*?<\/table>/gs) ?? [];
    const out = tables.length && !t.includes('href="tables.css"') ? ["tables.css is not linked"] : [];
    if (p !== "index.html" && !tables.length) out.push("no tables");
    if (/<(table|tbody|thead|tfoot|tr|td)(?![^>]* role=)[\s>]/.test(tables.join(""))) out.push("table part without a role");
    if (/<table[^>]*min-width/.test(t)) out.push("table with a fixed minimum width");
    for (const table of tables) {
      const heads = [...table.matchAll(/<th [^>]*scope="col"[^>]*>(.*?)<\/th>/gs)].map((m) => text(m[1]));
      for (const [row] of table.split("</thead>")[1].matchAll(/<tr[\s>].*?<\/tr>/gs)) {
        const labels = [...row.matchAll(/<td([^>]*)>/g)].map((m) => m[1].match(/data-label="([^"]*)"/)?.[1]);
        if (labels.join("|") !== heads.slice(1).join("|")) out.push(`labels do not match: ${text(row).slice(0, 40)}`);
      }
    }
    return out;
  });
  assert.deepEqual(bad, []);
});

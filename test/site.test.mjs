import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../public/", import.meta.url).pathname;
const pages = readdirSync(ROOT).filter((f) => f.endsWith(".html"));
const guides = pages.filter((p) => !["index.html", "404.html"].includes(p));
const html = Object.fromEntries(pages.map((p) => [p, readFileSync(join(ROOT, p), "utf8")]));
const each = (check) => pages.flatMap((p) => check(html[p], p).map((m) => `${p}: ${m}`));

test("the site has pages", () => assert.ok(pages.includes("index.html")));

test("internal links and anchors resolve without a redirect", () => {
  // Cloudflare answers /x.html and /index with a redirect, so a link names the final address.
  const bad = each((t) =>
    [...t.matchAll(/\s(href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)]
      .map(([, name, a, b, c]) => [name.toLowerCase(), (a ?? b ?? c).replace(/^https?:\/\/(www\.)?bluecraftsec\.com(?=[/?#]|$)\/?/i, "/")])
      .filter(([, u]) => !/^(https?:|mailto:|data:)/.test(u))
      .filter(([name, u]) => {
        const [, path, hash] = u.match(/^([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/);
        const page = path === "/" ? "index.html" : `${path.slice(1)}.html`;
        if (path === "") return !hash || !t.includes(`id="${hash}"`);
        if (path.startsWith("/") && path !== "/index" && html[page]) return Boolean(hash && !html[page].includes(`id="${hash}"`));
        // Anything else must be a file such as styles.css, not a page or a folder.
        const file = join(ROOT, path);
        return path.endsWith(".html") || !existsSync(file) || !statSync(file).isFile();
      }).map(([, u]) => u));
  assert.deepEqual(bad, []);
});

test("every guide ends with three other guides, shown as on the home page", () => {
  const cards = (t) => t.match(/<a href="\/[a-z-]+" class="s38">.*?<\/a>/g) ?? [];
  const home = cards(html["index.html"]);
  const inbound = Object.fromEntries(guides.map((g) => [g, 0]));
  assert.equal(home.length, guides.length);
  for (const g of guides) {
    const found = cards(html[g]);
    assert.equal(new Set(found).size, 3, `${g}: needs three different guides`);
    for (const card of found) {
      const target = `${card.match(/href="\/([^"]+)"/)[1]}.html`;
      assert.ok(home.includes(card), `${g}: the card for ${target} differs from the home page`);
      assert.notEqual(target, g, `${g}: links to itself`);
      inbound[target]++;
    }
  }
  assert.deepEqual(guides.filter((g) => inbound[g] < 2), [], "guides with fewer than two links from other guides");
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
    !guides.includes(p) || flows(t) === 2 ? "" : `${flows(t)} flows`,
    !guides.includes(p) || t.includes('href="flow.css"') ? "" : "flow.css is not linked",
    /[^-]width: \d{4}px/.test(t) ? "fixed width over 999px" : "",
  ].filter(Boolean)), []);
});

test("every table can turn into cards on a narrow screen", () => {
  // tables.css shows data-label beside each value, so it must match the column heading.
  const text = (s) => s.replace(/<[^>]+>/g, "").trim();
  const bad = each((t, p) => {
    const tables = t.match(/<table[\s>].*?<\/table>/gs) ?? [];
    const out = tables.length && !t.includes('href="tables.css"') ? ["tables.css is not linked"] : [];
    if (guides.includes(p) && !tables.length) out.push("no tables");
    if (/<(table|tbody|thead|tfoot|tr|td)(?![^>]* role=)[\s>]/.test(tables.join(""))) out.push("table part without a role");
    if (/<table[^>]*min-width/.test(t)) out.push("table with a fixed minimum width");
    for (const table of tables) {
      // On a phone the row heading is the card's title, so two cards must not share one.
      const titles = [...table.matchAll(/<th role="rowheader"[^>]*>(.*?)<\/th>/gs)].map((m) => text(m[1]));
      if (new Set(titles).size !== titles.length) out.push(`row headings repeat: ${titles[0]}`);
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

const BASE = "https://bluecraftsec.com/";
const address = (p) => BASE + (p === "index.html" ? "" : p.replace(/\.html$/, ""));
const tag = (t, re) => [...t.matchAll(re)].map((m) => m[1]);

test("every page names its own address, title and share image", () => {
  assert.deepEqual(each((t, p) => {
    if (p === "404.html") return /rel="canonical"|property="og:/.test(t) ? ["404 page has search or share tags"] : [];
    const og = (k) => tag(t, new RegExp(`<meta property="og:${k}" content="([^"]*)">`, "g")).join("|");
    return [
      tag(t, /<link rel="canonical" href="([^"]*)">/g).join("|") === address(p) ? "" : "canonical",
      og("url") === address(p) ? "" : "og:url",
      og("title") === tag(t, /<title>([^<]*)<\/title>/g).join("|") ? "" : "og:title",
      og("description") === tag(t, /<meta name="description" content="([^"]*)">/g).join("|") ? "" : "og:description",
      og("image") === `${BASE}share.png` && existsSync(join(ROOT, "share.png")) ? "" : "og:image",
    ].filter(Boolean);
  }), []);
});

test("the sitemap lists every page once, and robots.txt points to it", () => {
  const listed = tag(readFileSync(join(ROOT, "sitemap.xml"), "utf8"), /<loc>([^<]*)<\/loc>/g);
  assert.deepEqual(listed.sort(), pages.filter((p) => p !== "404.html").map(address).sort());
  assert.match(readFileSync(join(ROOT, "robots.txt"), "utf8"), /^Sitemap: https:\/\/bluecraftsec\.com\/sitemap\.xml$/m);
});

test("every page has the tab icon", () => {
  assert.ok(existsSync(join(ROOT, "favicon.svg")));
  assert.deepEqual(each((t) => (t.match(/<link rel="icon" href="\/favicon\.svg" type="image\/svg\+xml">/g) ?? []).length === 1 ? [] : ["icon"]), []);
});

test("the 404 page works from any address", () => {
  const relative = tag(html["404.html"], /(?:href|src)="([^"]*)"/g).filter((u) => !/^(https?:|\/)/.test(u));
  assert.deepEqual(relative, []);
});

test("security.txt has a contact and has not expired", () => {
  const t = readFileSync(join(ROOT, ".well-known/security.txt"), "utf8");
  assert.match(t, /^Contact: https:\/\//m);
  assert.ok(new Date(t.match(/^Expires: (.*)$/m)[1]) > new Date(), "renew the Expires date");
});

test("styles and fonts come from this site, and the policy enforces it", () => {
  assert.deepEqual(each((t) => [
    ...(t.match(/<style[\s>]|<[^>]+[\s"']style\s*=/gi) ?? []).map((m) => `inline style: ${m.slice(0, 60)}`),
    ...(t.match(/<link\s[^>]*>/gi) ?? [])
      .filter((l) => /href\s*=\s*["']?\s*(?:https?:)?\/\//i.test(l) && !/^<link rel="canonical" /.test(l))
      .map((l) => `outside file: ${l}`),
    ...(t.trimEnd().split("</head>")[0].match(/href="\/?styles\.css">\s*$/) ? [] : ["styles.css is not the last stylesheet"]),
  ]), []);
  const css = Object.fromEntries(readdirSync(ROOT).filter((f) => f.endsWith(".css")).map((f) => [f, readFileSync(join(ROOT, f), "utf8")]));
  const urls = Object.values(css).flatMap((t) => tag(t, /url\(([^)]*)\)/g));
  assert.deepEqual(urls.filter((u) => !u.startsWith("/") || !existsSync(join(ROOT, u))), []);
  // A class with no rule loses its look silently.
  const classes = new Set(each((t) => tag(t, /\sclass="([^"]*)"/g)).flatMap((c) => c.replace(/^\S+: /, "").split(/\s+/)));
  const all = Object.values(css).join("");
  assert.deepEqual([...classes].filter((c) => !new RegExp(`\\.${c}(?![\\w-])`).test(all)), []);
  assert.doesNotMatch(all, /@import/i);
  // Change this line only together with _headers, and only on purpose.
  const policies = tag(readFileSync(join(ROOT, "_headers"), "utf8"), /Content-Security-Policy: (.*)/gi);
  // "! Content-Security-Policy" under a path would remove the policy there.
  assert.doesNotMatch(readFileSync(join(ROOT, "_headers"), "utf8"), /^\s*!/m);
  assert.deepEqual(policies, ["default-src 'none'; script-src 'none'; style-src 'self'; font-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests"]);
});

test("the homepage keeps the Google Search Console tag, or the site loses its verification", () =>
  assert.match(html["index.html"], /<meta name="google-site-verification" content="[\w-]{43}">/));

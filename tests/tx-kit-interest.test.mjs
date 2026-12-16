// TX revival kit "coming soon" lines are replaced by one interest line
// that links to the existing #signup form and carries the tx_kit_interest click event.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (rel) => readFileSync(path.join(ROOT, rel), "utf8");
const OLD = "Coming soon: $9 revival checklist kit";
const TEXT = "Want a printable tracker for this?";
const EVENT = 'data-goatcounter-click="tx_kit_interest"';

function walk(dir, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(html|xml|txt|json|js|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const PAGES = [
  { rel: "tools/tx-franchise-forfeiture-check/index.html", href: "#signup", count: 2 },
  { rel: "deadlines/texas-franchise-tax-forfeiture-reinstatement.html", href: "#signup", count: 1 },
  { rel: "deadlines/index.html", href: "texas-franchise-tax-forfeiture-reinstatement.html#signup", count: 1 },
  { rel: "tools/index.html", href: "/tools/tx-franchise-forfeiture-check/#signup", count: 1 }
];

test("no TX revival kit coming soon text remains in the published site files", () => {
  for (const file of walk(ROOT, [])) {
    const text = readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file);
    if (rel.startsWith("tests/") || rel.startsWith("scripts/")) continue;
    assert.equal(text.includes(OLD), false, rel + " still has the old coming soon line");
    assert.equal(/revival checklist kit,? coming soon/i.test(text), false, rel + " still says the revival kit is coming soon");
    assert.equal(text.includes("Coming soon: $9 kit"), false, rel + " still has Coming soon: $9 kit");
  }
});

test("each TX page has the interest line, the tx_kit_interest event, and the existing signup href", () => {
  for (const page of PAGES) {
    const html = read(page.rel);
    const links = [...html.matchAll(/<a\b[^>]*data-goatcounter-click="tx_kit_interest"[^>]*>([\s\S]*?)<\/a>/g)];
    assert.equal(links.length, page.count, page.rel + " interest links");
    for (const link of links) {
      assert.ok(link[0].includes('href="' + page.href + '"'), page.rel + " href " + link[0]);
      assert.ok(link[1].includes("Tell us"), page.rel + " link text");
    }
    assert.ok(html.includes(TEXT), page.rel + " interest text");
    assert.equal(html.split(EVENT).length - 1, page.count, page.rel + " event count");
    const target = page.href.split("#")[0];
    if (!target) assert.ok(html.includes('id="signup"'), page.rel + " has #signup");
  }
});

test("orphaned TX kit text and kit-soon styling are gone", () => {
  const tool = read("tools/tx-franchise-forfeiture-check/index.html");
  const page = read("deadlines/texas-franchise-tax-forfeiture-reinstatement.html");
  for (const html of [tool, page]) {
    assert.equal(html.includes("The $9 kit is not for sale"), false);
    assert.equal(html.includes("We will mention the kit in this email"), false);
    assert.equal(/\bkit-soon\b/.test(html), false);
  }
  assert.equal(page.includes("revival checklist kit is coming soon"), false);
  assert.ok(tool.includes('<h2 id="signup-h">Get the First Mover Projects Weekly Update</h2>'));
  // No em or en dash in the new interest lines (tools/index.html has older dashes elsewhere).
  for (const rel of PAGES.map((entry) => entry.rel)) {
    for (const line of read(rel).split("\n")) {
      if (line.includes("tx_kit_interest")) assert.equal(/[\u2013\u2014]/.test(line), false, rel);
    }
  }
});

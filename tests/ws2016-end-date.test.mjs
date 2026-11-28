// Windows Server 2016 extended support: lifecycle date is January 13, 2027,
// and some Microsoft notices say January 12. Titles and meta use the range.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const END_LABEL = "January 13, 2027 (Microsoft's lifecycle page lists 6:59:59 AM Pacific; some Microsoft notices say January 12)";
const RANGE = "January 12-13, 2027";
const HOUSE = "Thanks for your time. If this isn't right for you, please share it with someone it could help.";
const RWA = "Microsoft support for Remote Web Access and remotewebaccess.com ends Jan 12, 2027.";

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function load(html) {
  const match = html.match(/<script id="ws2016-check">([\s\S]*?)<\/script>/);
  assert.ok(match, "ws2016-check script");
  const sandbox = {
    console,
    document: { getElementById() { return null; } },
    navigator: {},
    Intl,
    Date,
    Math,
    Number,
    String,
    Object
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(match[1], sandbox, { filename: "tools/windows-server-2016-check/index.html" });
  return sandbox.FMP_WS2016;
}

test("the check page counts to January 13 and states the plain end date", () => {
  const html = read("tools/windows-server-2016-check/index.html");
  const api = load(html);
  assert.equal(api.DEADLINE, "2027-01-13");
  assert.equal(api.END_LABEL, END_LABEL);
  assert.equal(api.ESSENTIALS_LINE, RWA);
  const frozen = new Date("2026-11-10T18:00:00Z");
  const result = api.buildResult({ run: "yes", edition: "standard", rwa: "no", count: "1" }, frozen);
  assert.equal(result.days, 64);
  assert.match(result.text, /Days left until January 13, 2027 \(Microsoft's lifecycle page lists 6:59:59 AM Pacific; some Microsoft notices say January 12\) \(America\/Chicago\): 64\./);
  assert.equal(result.text.includes("counts days until Jan 12, 2027"), false);
  assert.equal(result.text.includes(RWA), false);
  assert.equal(html.includes(END_LABEL), true);
  assert.equal(html.includes(RANGE), true);
  assert.equal(html.includes("counts days until Jan 12, 2027"), false);
  assert.equal(html.includes('name="robots" content="noindex"'), false);
  assert.equal(html.includes(HOUSE), true);
  assert.equal(html.includes(HOUSE + "</p>\n<form id=\"sib-form\""), true);
  assert.equal(html.includes("\u2013"), false);
  assert.equal(html.includes("\u2014"), false);
});

test("listings use the plain date, and titles and meta use January 12-13, 2027", () => {
  const deadline = read("deadlines/windows-server-2016-end-of-support.html");
  const hub = read("deadlines/index.html");
  const feed = read("deadlines/feed.xml");
  const llms = read("llms.txt");
  const sitemap = read("sitemap.xml");
  assert.equal(deadline.includes(END_LABEL), true);
  assert.equal(deadline.includes(RANGE), true);
  assert.match(deadline, /<meta name="description" content="Windows Server 2016 support ends January 12-13, 2027\./);
  assert.equal(deadline.includes("support ends Jan. 12, 2027"), false);
  assert.equal(deadline.includes(HOUSE), true);
  const rowStart = hub.indexOf('id="ws2016"');
  const row = hub.slice(hub.lastIndexOf("<tr", rowStart), hub.indexOf("</tr>", rowStart));
  assert.match(row, /data-date="Jan 13, 2027"/);
  assert.match(row, /<strong>January 12-13, 2027<\/strong>/);
  assert.match(row, /extended support ends January 13, 2027 \(Microsoft's lifecycle page lists 6:59:59 AM Pacific; some Microsoft notices say January 12\)/);
  assert.equal(row.includes("ends Jan 12, 2027"), false);
  assert.match(feed, /<title>January 12-13, 2027: Windows Server 2016 end of support<\/title>/);
  assert.equal(feed.includes(END_LABEL), true);
  assert.equal(feed.includes("Jan 12, 2027:"), false);
  assert.equal(llms.includes(END_LABEL), true);
  assert.equal(llms.includes("end of support is January 12, 2027"), false);
  assert.match(sitemap, /<loc>https:\/\/firstmoverprojects\.com\/tools\/windows-server-2016-check\/<\/loc>\s*<lastmod>2026-11-28<\/lastmod>/);
});

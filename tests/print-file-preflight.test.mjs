// Sheet Trim Notes: page shell, size table, and fixture PDFs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { test } from "node:test";
import { buildFixtures } from "../tools/print-file-preflight/fixtures/build-fixtures.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PAGE = "tools/print-file-preflight/index.html";
const THANKS = "Thanks for your time. If this isn't right for you, please share it with someone it could help.";
const ADVICE = "General guidance, not legal, tax or IT advice.";
const POSTER_MISS = "This trim size is not in the short list of poster sizes on this page. Printful's custom posters page names ten poster options and is not limited to the sizes listed here.";
const BANNED = [/KDP-ready/i, /will be accepted/i, /guaranteed to print/i, /Book Interior Kit/i];

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function loadApi() {
  const sandbox = {
    console,
    DecompressionStream,
    Blob,
    Response,
    Uint8Array,
    Array,
    Object,
    String,
    Number,
    Math,
    Error,
    Map
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read("tools/print-file-preflight/pdf-read.js"), sandbox, { filename: "pdf-read.js" });
  vm.runInContext(read("tools/print-file-preflight/preflight.js"), sandbox, { filename: "preflight.js" });
  return sandbox.SheetTrimNotes;
}

const api = loadApi();
const fixtures = buildFixtures();

async function factsOf(name) {
  const onDisk = readFileSync(path.join(ROOT, "tools/print-file-preflight/fixtures", name));
  assert.deepEqual(Buffer.from(onDisk), fixtures[name], name + " drifted from the builder");
  return api.readPdf(onDisk);
}

test("the page keeps the house shell, the disclosure, and the thank-you line", () => {
  const html = read(PAGE);
  assert.equal(html.split(THANKS).length - 1, 1);
  assert.ok(html.includes("<p>" + THANKS + "</p>"));
  assert.ok(html.includes("<p>Not affiliated with or endorsed by Amazon.</p>"));
  assert.ok(html.includes("<p>Not affiliated with or endorsed by Printful.</p>"));
  assert.ok(html.includes("<p>" + ADVICE + "</p>"));
  assert.ok(html.includes("<p>Confirm in the printer's print preview.</p>"));
  assert.ok(html.includes("<p>Check the official sources for your case.</p>"));
  assert.equal(html.includes("Amazon, KDP or Etsy"), false);
  assert.equal(html.includes("Confirm in the official print preview."), false);
  assert.equal(html.includes("at least 150 DPI"), false);
  assert.equal(html.split('id="fmp-utm"').length - 1, 1);
  assert.equal(html.includes("<script id=\"pdf-read\">\n" + read("tools/print-file-preflight/pdf-read.js") + "</script>"), true);
  assert.equal(html.includes("<script id=\"preflight\">\n" + read("tools/print-file-preflight/preflight.js") + "</script>"), true);
  assert.match(html, /id="qa-notes"/);
  assert.match(html, /\?qa=1/);
  const visible = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  for (const pattern of BANNED) assert.equal(pattern.test(visible), false, String(pattern));
  assert.equal(/<a\b[^>]*gumroad\.com\/l\//i.test(html), false);
  assert.equal(/\$\d/.test(visible), false);
  const tools = read("tools/index.html");
  assert.match(tools, /href="\/tools\/print-file-preflight\/">Open free check<\/a>/);
  const sitemap = read("sitemap.xml");
  assert.match(sitemap, /<loc>https:\/\/firstmoverprojects\.com\/tools\/print-file-preflight\/<\/loc>\s*<lastmod>2026-11-21<\/lastmod>/);
});

test("the size table matches the sourced paperback and poster rows", () => {
  assert.equal(api.KDP_SIZES.length, 15);
  const six = api.KDP_SIZES.find((row) => row.w === 6 && row.h === 9);
  assert.deepEqual(JSON.parse(JSON.stringify(six.ranges.map((range) => [range.min, range.max]))), [
    [24, 828],
    [24, 776],
    [24, 812],
    [72, 600],
    [24, 828]
  ]);
  const letter = api.KDP_SIZES.find((row) => row.w === 8.5 && row.h === 11);
  assert.equal(letter.ranges[0].max, 590);
  assert.equal(letter.ranges[3].min, 72);
  const names = JSON.parse(JSON.stringify(api.POD_SIZES.map((row) => row.name)));
  assert.deepEqual(names, ["5 x 7 in", "18 x 24 in", "24 x 36 in", "30 x 40 in", "21 x 30 cm", "70 x 100 cm"]);
  const rows = api.tableRows();
  assert.equal(rows.length, 21);
  assert.match(rows[4], /6 x 9 in/);
  assert.match(rows[4], /https:\/\/kdp\.amazon\.com\/en_US\/help\/topic\/GVBQ3CMEQW3W2VL6/);
  const sources = api.sources().map((source) => source.url);
  assert.ok(sources.includes("https://kdp.amazon.com/en_US/help/topic/G202145060"));
  assert.ok(sources.includes("https://www.printful.com/custom-posters"));
  assert.ok(sources.includes("https://help.printful.com/hc/en-us/articles/50264019148177-How-should-I-prepare-my-print-file-for-the-best-results"));
});

test("the clean 6 x 9 file has no change flagged", async () => {
  const facts = await factsOf("kdp-clean.pdf");
  assert.equal(facts.pageCount, 24);
  assert.equal(facts.pages[0].fonts[0].embedded, true);
  const result = api.checkPrintFile({ channel: "kdp", units: "in", width: 6, height: 9, pageCount: 24 }, facts);
  assert.deepEqual(JSON.parse(JSON.stringify(result.fixes)), []);
  const text = result.confirms.join("\n");
  assert.match(text, /Nothing in these checks disagreed/);
  assert.match(text, /Standard color ink and white paper \(72 to 600 pages\)/);
  assert.match(text, /Confirm in the printer's print preview/);
  for (const pattern of BANNED) assert.equal(pattern.test(text), false, String(pattern));
});

test("the flagged interior lists parity, margin, font, and image notes", async () => {
  const facts = await factsOf("kdp-flags.pdf");
  assert.equal(facts.pageCount, 25);
  assert.equal(facts.pages[0].fonts[0].name, "Helvetica");
  assert.ok(facts.pages[0].texts[0].leftIn < 0.25);
  assert.ok(Math.round(facts.pages[0].images[0].dpiX) === 50);
  const result = api.checkPrintFile({ channel: "kdp", units: "in", width: 6, height: 9, pageCount: 25 }, facts);
  const fixes = result.fixes.join("\n");
  const confirms = result.confirms.join("\n");
  assert.match(confirms, /rounds up to an even number/);
  assert.match(fixes, /closer to the left edge than 0\.25 in/);
  assert.match(fixes, /Helvetica/);
  assert.match(fixes, /no embedded font file/);
  assert.match(fixes, /about 50 DPI/);
  assert.match(fixes, /at least 300 DPI/);
  const mismatch = api.checkPrintFile({ channel: "kdp", units: "in", width: 6, height: 9, pageCount: 24 }, facts);
  assert.match(mismatch.fixes.join("\n"), /page count you entered is 24/);
  assert.match(mismatch.fixes.join("\n"), /page count in the file is 25/);
});

test("the poster file flags low image resolution and keeps the named size", async () => {
  const facts = await factsOf("pod-poster.pdf");
  assert.equal(facts.pageCount, 1);
  assert.ok(Math.abs(facts.pages[0].widthIn - 18) < 0.02);
  const result = api.checkPrintFile({ channel: "pod", units: "in", width: 18, height: 24, pageCount: 1 }, facts);
  const fixes = result.fixes.join("\n");
  const confirms = result.confirms.join("\n");
  assert.match(fixes, /about 5 DPI/);
  assert.match(fixes, /Printful's wall-art page accepts 75 DPI and recommends 300/);
  assert.match(fixes, /Printful's prep-file article says 150-300 depending on the product, with some papers needing 300/);
  assert.equal(/about 5 DPI/.test(confirms), false);
  assert.equal(/Nothing in these checks disagreed/.test(fixes + confirms), false);
  assert.equal(/at least 150 DPI/.test(fixes + confirms), false);
  assert.match(confirms, /18 x 24 in/);
  assert.match(confirms, /does not apply the KDP margin table/);
  assert.equal(/rounds up to an even number/.test(fixes + confirms), false);
});

test("a compressed cross-reference stream still yields the page size", async () => {
  const facts = await factsOf("xref-stream.pdf");
  assert.equal(facts.readError, "");
  assert.equal(facts.pageCount, 1);
  assert.equal(facts.pages[0].fonts[0].embedded, true);
  const mm = api.checkPrintFile({ channel: "kdp", units: "mm", width: 152.4, height: 228.6, pageCount: 1 }, facts);
  assert.match(mm.confirms.join("\n"), /6 x 9 in/);
  assert.match(mm.fixes.join("\n"), /minimum on the trim table is 24 pages/);
});

test("an unlisted poster size uses the ten-option Printful line", () => {
  const result = api.checkPrintFile(
    { channel: "pod", units: "in", width: 4, height: 4, pageCount: 1 },
    { readError: "", encrypted: false, byteLength: 100, pageCount: 1, pages: [] }
  );
  assert.ok(JSON.parse(JSON.stringify(result.fixes)).includes(POSTER_MISS));
});

test("an unread or encrypted file is not treated as a clear file", () => {
  const broken = api.checkPrintFile(
    { channel: "kdp", units: "in", width: 6, height: 9, pageCount: 24 },
    { readError: "No startxref", encrypted: false, pageCount: 0, pages: [], byteLength: 12 }
  );
  assert.match(broken.fixes.join("\n"), /could not be read/);
  assert.equal(broken.fixes.some((line) => /Nothing in these checks disagreed/.test(line)), false);
  const locked = api.checkPrintFile(
    { channel: "kdp", units: "in", width: 6, height: 9, pageCount: 24 },
    { readError: "This file is encrypted.", encrypted: true, pageCount: 0, pages: [], byteLength: 20 }
  );
  assert.match(locked.fixes.join("\n"), /encrypted/);
  assert.match(locked.fixes.join("\n"), /did not read the pages/);
});

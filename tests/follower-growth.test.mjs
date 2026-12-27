// Follow bars on tool checkers and TikTok banners on the three hubs.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const TIKTOK = "https://www.tiktok.com/@firstmoverprojects?utm_source=firstmoverprojects&utm_medium=tool_result&utm_campaign=follower_growth";
const HUB = "https://www.tiktok.com/@firstmoverprojects?utm_source=firstmoverprojects&utm_medium=hub_banner&utm_campaign=follower_growth";
const TIKTOK_LABEL = "Follow @firstmoverprojects on TikTok (Daily 60-Sec Checklists)";
const CLEAN_TIKTOK_LABEL = "Follow @firstmoverprojects on TikTok (Daily Checklists)";
const CLEAN_TIKTOK_PAGES = new Set([
  "tools/custom-gpt-retirement-checker/index.html"
]);
const EMAIL_LABEL = "Get Free Email Deadline Reminders";
const HUB_LABEL = "Watch our 60-second live-drawing deadline checklists on TikTok (@firstmoverprojects) →";
const TOOLS_HUB_LABEL = "Watch our live-drawing deadline checklists on TikTok (@firstmoverprojects) →";
// Unlisted checkers whose own scripts forbid GoatCounter, and usually the word
// "gumroad", so the public follow bar does not belong on them:
// scripts/test_deadline_checkers.js, scripts/test_nj_contractor_check.js,
// scripts/test_sba_7a_calculator.js, and tools/deadline-watch/test.js.
// These two money pages use the paper follow bar (white / #f6f7f9, #dde1e6 border).
// Other checkers still use the dark follow bar.
const PAPER_FOLLOW = new Set([
  "tools/amazon-coi-check/index.html",
  "tools/amazon-2027-fee-check/index.html"
]);
// Unlisted (noindex) and local-only: one plain reminders bar to /deadlines/#signup, no TikTok link, no GoatCounter.
const LOCAL_NOINDEX_TOOLS = new Set(["tools/etsy-case-rate-check/index.html"]);
const QUIET_TOOLS = new Set([
  "tools/deadline-watch/index.html",
  "tools/detroit-business-tax-check/index.html",
  "tools/ga-annual-registration-check/index.html",
  "tools/microsoft-2027-dates-check/index.html",
  "tools/mo-zero-return-check/index.html",
  "tools/nj-contractor-check/index.html",
  "tools/sam-renewal-check/index.html",
  "tools/sba-7a-buyer-calculator/index.html",
  "tools/sba-surety-fee-check/index.html",
  "tools/tx-franchise-report-check/index.html"
]);

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function toolPages() {
  return readdirSync(path.join(ROOT, "tools"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `tools/${entry.name}/index.html`)
    .filter((rel) => existsSync(path.join(ROOT, rel)))
    .sort();
}

function element(html, id) {
  const at = html.indexOf(`id="${id}"`);
  assert.notEqual(at, -1, id);
  const start = html.lastIndexOf("<", at);
  const gt = html.indexOf(">", start);
  const tag = html.slice(start + 1, gt).split(/\s/)[0];
  const open = "<" + tag;
  const close = `</${tag}>`;
  let depth = 1;
  let i = gt + 1;
  while (depth) {
    const nxtOpen = html.indexOf(open, i);
    const nxtClose = html.indexOf(close, i);
    assert.notEqual(nxtClose, -1, tag);
    const after = nxtOpen === -1 ? "" : html.slice(nxtOpen + open.length, nxtOpen + open.length + 1);
    if (nxtOpen !== -1 && nxtOpen < nxtClose && (after === " " || after === ">" || after === "/")) {
      depth += 1;
      i = nxtOpen + open.length;
    } else {
      depth -= 1;
      i = nxtClose + close.length;
    }
  }
  return html.slice(start, i);
}

test("every tool checker has a follow bar under the result kit button and the main card", () => {
  const pages = toolPages();
  assert.ok(pages.length >= 9, pages.join(","));
  for (const rel of QUIET_TOOLS) assert.ok(pages.includes(rel), rel);
  for (const rel of pages) {
    const slug = rel.split("/")[1];
    const html = read(rel);
    if (LOCAL_NOINDEX_TOOLS.has(rel)) {
      assert.equal((html.match(/<div class="follow-bar"/g) || []).length, 1, rel);
      assert.equal(html.includes("tiktok.com"), false, rel);
      assert.equal(html.includes("gc.zgo.at"), false, rel);
      assert.equal(/goatcounter/i.test(html), false, rel);
      assert.match(html, /name="robots" content="noindex/, rel);
      continue;
    }
    if (QUIET_TOOLS.has(rel)) {
      assert.equal((html.match(/<div class="follow-bar"/g) || []).length, 0, rel);
      assert.equal(html.includes("gc.zgo.at"), false, rel);
      assert.equal(/goatcounter/i.test(html), false, rel);
      assert.match(html, /name="robots" content="noindex/, rel);
      continue;
    }
    const singleResultCta = rel === "tools/amazon-coi-check/index.html" || rel === "tools/etsy-photo-audit-check/index.html" || rel === "tools/custom-gpt-retirement-checker/index.html" || rel === "tools/eu-product-id-check/index.html";
    const fireKitRemoved = rel === "tools/fire-to-iris-check/index.html";
    const bars = html.match(/<div class="follow-bar"/g) || [];
    const copies = singleResultCta || fireKitRemoved ? 1 : 2;
    assert.equal(bars.length, copies, rel);
    assert.equal(html.split(`data-tool-slug="${slug}"`).length - 1, copies, rel);
    const tiktokLabel = rel === "tools/amazon-coi-check/index.html" || rel === "tools/etsy-photo-audit-check/index.html"
      ? "Follow @firstmoverprojects on TikTok"
      : rel === "tools/fire-to-iris-check/index.html"
      ? "Follow @firstmoverprojects on TikTok</a>"
      : rel === "tools/amazon-2027-fee-check/index.html"
      ? "Follow @firstmoverprojects on TikTok (Daily Checklists)"
      : TIKTOK_LABEL;
    const expectedTiktok = CLEAN_TIKTOK_PAGES.has(rel) ? CLEAN_TIKTOK_LABEL : tiktokLabel;
    assert.equal(html.split(expectedTiktok).length - 1, copies, rel);
    const emailCopies = rel === "tools/amazon-2027-fee-check/index.html" ? copies + 2 : copies;
    assert.equal(html.split(EMAIL_LABEL).length - 1, emailCopies, rel);
    assert.ok(html.includes(TIKTOK.replace(/&/g, "&amp;")), rel);
    if (PAPER_FOLLOW.has(rel)) {
      assert.match(html, /\.follow-bar\{[^}]*background:#f6f7f9/, rel);
      assert.match(html, /\.follow-bar\{[^}]*border:1px solid #dde1e6/, rel);
      assert.match(html, /\.follow-bar\{[^}]*border-radius:10px/, rel);
      assert.match(html, /\.follow-tiktok,\.follow-email\{[^}]*background:#fff/, rel);
      assert.match(html, /\.follow-tiktok,\.follow-email\{[^}]*color:#1b1f24 !important/, rel);
      assert.match(html, /\.follow-tiktok,\.follow-email\{[^}]*border:1px solid #dde1e6/, rel);
      assert.equal(/\.follow-email\{[^}]*linear-gradient/.test(html), false, rel);
      assert.equal(/\.follow-bar\{[^}]*#00d8ff/.test(html), false, rel);
    } else {
      assert.match(html, /\.follow-tiktok\{[^}]*background:#0c1520/, rel);
      assert.match(html, /\.follow-tiktok\{[^}]*border:1px solid #00d8ff/, rel);
      assert.match(html, /\.follow-email\{[^}]*background:linear-gradient\(135deg,#22c55e 0%,#4ade80 100%\)/, rel);
      assert.match(html, /\.follow-email\{[^}]*color:#01060b !important/, rel);
      assert.match(html, /\.follow-bar\{[^}]*background:#01060b/, rel);
    }
    const tags = [...html.matchAll(/<a\b[^>]*class="follow-tiktok"[^>]*>/g)].map((match) => match[0]);
    assert.equal(tags.length, copies, rel);
    for (const tag of tags) {
      assert.match(tag, /target="_blank"/, rel);
      assert.match(tag, /rel="noopener"/, rel);
      assert.equal(/noreferrer/i.test(tag), false, rel);
    }
    const resultId = html.includes('id="results"') ? "results" : "res";
    const result = element(html, resultId);
    const outside = html.replace(result, "");
    if (singleResultCta) {
      assert.equal(result.split('class="follow-bar"').length - 1, 0, rel + " result");
      assert.equal(/class="follow-email"/.test(result), false, rel + " result");
      const gumroadInResult = rel === "tools/eu-product-id-check/index.html"
        ? 0
        : (rel === "tools/amazon-coi-check/index.html" || rel === "tools/etsy-photo-audit-check/index.html" ? 2 : 1);
      assert.equal((result.match(/gumroad\.com/g) || []).length, gumroadInResult, rel + " result");
    } else if (fireKitRemoved) {
      assert.equal(result.split('class="follow-bar"').length - 1, 1, rel + " result");
      assert.match(result, /class="follow-email" href="#signup"/, rel);
      assert.equal(outside.includes('class="follow-bar"'), false, rel);
    } else {
      assert.equal(result.split('class="follow-bar"').length - 1, 1, rel + " result");
      assert.match(result, /class="follow-email" href="#signup"/, rel);
    }
    if (!fireKitRemoved) assert.match(outside, /class="follow-email" href="\/deadlines\/#signup"/, rel);
    assert.equal(/C\.?\s*J\.?\s*Crispin|CurioFinch/i.test(html), false, rel);
  }
});

test("tools, deadlines, and games hubs show the TikTok banner beside email reminders", () => {
  const hubs = {
    "tools/index.html": "#signup",
    "deadlines/index.html": "#signup",
    "games/index.html": "/deadlines/#signup"
  };
  for (const [rel, email] of Object.entries(hubs)) {
    const html = read(rel);
    const hubLabel = rel === "tools/index.html" ? TOOLS_HUB_LABEL : HUB_LABEL;
    assert.equal(html.split(hubLabel).length - 1, 1, rel);
    assert.ok(html.includes(HUB.replace(/&/g, "&amp;")), rel);
    const heroAt = html.indexOf('class="hero"');
    assert.notEqual(heroAt, -1, rel);
    const bannerAt = html.indexOf('class="tiktok-hub"');
    assert.ok(bannerAt > heroAt, rel);
    const tag = html.match(/<a\b[^>]*class="tiktok-hub-link"[^>]*>/)[0];
    assert.match(tag, /target="_blank"/, rel);
    assert.match(tag, /rel="noopener"/, rel);
    assert.match(html, new RegExp(`class="tiktok-hub-email" href="${email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`), rel);
    assert.match(html, /\.tiktok-hub-link\{[^}]*border:1px solid #00d8ff/, rel);
    assert.match(html, /\.tiktok-hub-email\{[^}]*#22c55e 0%,#4ade80 100%/, rel);
  }
});

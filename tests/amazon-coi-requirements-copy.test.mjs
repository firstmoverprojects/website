// Search titles and the visible FAQ on the Amazon certificate check.
// One FAQPage block, and its question names match the visible FAQ text.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PAGE = "tools/amazon-coi-check/index.html";
const TITLE = "Amazon Certificate of Insurance Requirements (Free Check)";
const DESCRIPTION = "Free check of your Amazon certificate of insurance against Amazon's seller liability insurance requirements: $1M limits and additional insured wording.";
const H1 = "Amazon certificate of insurance requirements: free seller check";
const LEAD = "Since November 2, 2026, Amazon.com sellers with products in enhanced safety categories need commercial liability insurance of at least USD 1 million per occurrence and in aggregate, at any sales level. Other sellers need it within 30 days of a month over USD 10,000. Paste your certificate text to check it against Amazon's quoted terms before you upload.";
const LINE_BELOW = '<p class="subhead">Free COI text check in your browser (nothing uploaded). Optional <strong>$19 downloadable kit</strong> (plus any sales tax, shown at checkout): a 12-file ZIP (checklists, spreadsheet workbook, broker email). Checkout on Gumroad; instant download after payment. Not insurance, not a broker, and not a filing service.</p>';
const HOUSE = "Thanks for your time. If this isn't right for you, please share it with someone it could help.";
const KIT_HREF = "https://firstmoverprojects.gumroad.com/l/amazon-1m-insurance-readiness-kit?wanted=true&amp;utm_source=site&amp;utm_medium=offer_page&amp;utm_campaign=amazon-coi-check&amp;utm_content=coi-check-top";
const REQUIREMENTS_Q = "What are Amazon's certificate of insurance requirements for sellers?";

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function plain(fragment) {
  return fragment
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function section(html, id) {
  const start = html.indexOf(`id="${id}"`);
  assert.notEqual(start, -1, `missing #${id}`);
  const open = html.lastIndexOf("<section", start);
  const end = html.indexOf("</section>", start);
  assert.ok(open !== -1 && end !== -1, `#${id} is not a section`);
  return html.slice(open, end + "</section>".length);
}

function pairs(fragment) {
  return [...fragment.matchAll(/<h3>([\s\S]*?)<\/h3>\s*<p>([\s\S]*?)<\/p>/g)].map((match) => ({
    q: match[1].replace(/\s+/g, " ").trim(),
    a: match[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()
  }));
}

function jsonBlocks(html) {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1]));
}

const html = read(PAGE);

test("amazon-coi-check title, social titles, description, and H1 name the certificate requirements", () => {
  assert.equal(html.match(/<title>([\s\S]*?)<\/title>/)[1], TITLE);
  assert.equal((html.match(/<title\b/g) || []).length, 1);
  for (const attr of ["og:title", "twitter:title"]) {
    const tag = html.match(new RegExp(`<meta [^>]*(?:property|name)="${attr}" content="([^"]*)"`));
    assert.ok(tag, attr);
    assert.equal(tag[1], TITLE);
  }
  for (const attr of ["description", "og:description", "twitter:description"]) {
    const tag = html.match(new RegExp(`<meta [^>]*(?:property|name)="${attr}" content="([^"]*)"`));
    assert.ok(tag, attr);
    assert.equal(tag[1], DESCRIPTION);
  }
  assert.equal(html.match(/<h1>([\s\S]*?)<\/h1>/)[1], H1);
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
});

test("amazon-coi-check lead, the line under it, the house line, and the Gumroad kit link stay in place", () => {
  const answer = html.indexOf('<p class="aeo-answer" id="aeo-answer">');
  const end = html.indexOf("</p>", answer);
  assert.equal(plain(html.slice(answer, end)), LEAD);
  assert.equal(plain(html.slice(answer, end)).split(" ").length, 58);
  const forum = html.slice(answer, end).match(/<a href="([^"]+)" rel="noopener noreferrer">([^<]*)<\/a>/);
  assert.ok(forum, "November 2 announcement link");
  assert.equal(forum[1], "https://sellercentral.amazon.com/seller-forums/discussions/t/287d5c33-8278-4802-ba69-2f58f7dda408");
  assert.equal(forum[2], "November 2, 2026,");
  const below = html.indexOf(LINE_BELOW, end);
  assert.equal(below, end + "</p>".length + 1);
  assert.equal(html.includes(HOUSE), true);
  assert.equal(html.includes("Thanks for your time, and share it with a seller it could help."), false);
  const kit = html.match(/<a target="_blank" class="btn" id="kit-top"[^>]*href="([^"]*)"/);
  assert.ok(kit, "#kit-top");
  assert.equal(kit[1], KIT_HREF);
});

test("amazon-coi-check has one FAQPage and its questions match the visible FAQ", () => {
  const visible = pairs(section(html, "buyer-faq")).concat(pairs(section(html, "faq")));
  const blocks = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)];
  blocks.forEach((block) => JSON.parse(block[1]));
  const pages = jsonBlocks(html).filter((item) => item["@type"] === "FAQPage");
  assert.equal(pages.length, 1);
  assert.equal((html.match(/"@type": "FAQPage"/g) || []).length, 1);
  assert.equal(pages[0].dateModified, "2026-11-26");
  assert.equal(pages[0].mainEntity.length, visible.length);
  const names = pages[0].mainEntity.map((item) => item.name);
  const questions = visible.map((item) => item.q);
  assert.deepEqual(names, questions);
  pages[0].mainEntity.forEach((item, index) => {
    assert.equal(item.acceptedAnswer.text, visible[index].a);
  });
  const requirements = visible.find((item) => item.q === REQUIREMENTS_Q);
  assert.ok(requirements, "requirements question is visible");
  assert.equal(names.filter((name) => name === REQUIREMENTS_Q).length, 1);
  assert.match(requirements.a, /^Amazon's November 2 announcement says /);
  assert.match(requirements.a, /at least USD 1 million per occurrence and in aggregate/);
  assert.match(requirements.a, /regardless of the USD 10,000 monthly threshold/);
  assert.match(requirements.a, /exceed USD 10,000 in any month needs that coverage within 30 days/);
  assert.match(requirements.a, /include, but are not limited to, children's products, cosmetic and ingestible products, and lithium battery products/);
  // Nov 24 rule (eb919694): G200386300 is login-walled, so no terms that only it carries.
  assert.equal(/additional insured|affiliates and assignees|deductible|occurrence basis|completed operations/i.test(requirements.a), false);
  assert.equal(visible.some((item) => /certificate holder/i.test(item.q)), false);
  assert.equal(/P\.O\. Box|PO Box|410 Terry/i.test(requirements.a), false);
  const sitemap = read("sitemap.xml");
  assert.match(sitemap, /<loc>https:\/\/firstmoverprojects\.com\/tools\/amazon-coi-check\/<\/loc>\s*<lastmod>2026-11-26<\/lastmod>/);
});

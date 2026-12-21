// Etsy listing photo guide answers the size queries, and the checker links back.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const GUIDE = "deadlines/etsy-listing-photo-requirements.html";
const TOOL = "tools/etsy-photo-audit-check/index.html";
const TITLE = "Etsy Listing Photo Size, Dimensions and Requirements";
const H1 = "Etsy listing photo size, dimensions and requirements: what Etsy Help says";
const DESCRIPTION = "Etsy recommends listing photos at least 2000 px wide and tall, and at least 635 px for the first photo. Plus the unedited real-photo rule. Free check.";
const HOUSE = "Thanks for your time. If this isn't right for you, please share it with someone it could help.";
const TOOL_HREF = "/tools/etsy-photo-audit-check/";
const GUIDE_HREF = "/deadlines/etsy-listing-photo-requirements.html";
const FAQS = [
  {
    q: "What size should Etsy listing photos be?",
    a: "Etsy Help recommends listing photos at least 2000 pixels wide and tall. The first listing photo should be at least 635 pixels wide and tall to avoid showing up lower in searches. Files over 1MB may not finish uploading on a slow connection."
  },
  {
    q: "What is the Etsy thumbnail size and shape?",
    a: "Etsy Help says thumbnails can be cropped to square, portrait, and landscape. Etsy Help says to use a landscape or square first photo, keep the item centered with space around it, and check it with the thumbnail adjustment tool when you edit the listing."
  },
  {
    q: "What aspect ratio should Etsy listing photos be?",
    a: "Etsy Help does not name one ratio. It says your first photo should be landscape or square so the center of the photo shows in the cropped thumbnails, and it recommends at least 2000 pixels wide and tall."
  },
  {
    q: "What is the Etsy listing photo size in inches?",
    a: "Etsy Help gives photo sizes in pixels, not inches. It recommends at least 2000 pixels wide and tall, and at least 635 pixels wide and tall for the first photo."
  },
  {
    q: "What file types does Etsy accept for listing photos?",
    a: "Etsy Help lists .jpg, .gif, .png, .svg and .heic. Animated .gif and transparent .png files are not supported, and transparent parts show as black."
  }
];
const BANNED = [/C\.?\s*J\.?\s*Crispin/i, /CurioFinch/i];

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function exact(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function jsonLdBlocks(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/g)].map((block) => JSON.parse(block[1]));
}

function typedNodes(block) {
  if (Array.isArray(block)) return block;
  if (block && Array.isArray(block["@graph"])) return block["@graph"];
  return [block];
}

function visibleFaqs(html) {
  const visible = html.slice(html.indexOf('id="faq-h"'), html.indexOf('id="src-h"'));
  return [...visible.matchAll(/<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>/g)].map((match) => ({
    q: match[1],
    a: match[2]
  }));
}

test("guide title, H1, and Article headline use the size wording", () => {
  const html = read(GUIDE);
  assert.match(html, new RegExp(`<title>${exact(TITLE)}</title>`));
  assert.match(html, new RegExp(`<meta property="og:title" content="${exact(TITLE)}" />`));
  assert.match(html, new RegExp(`<meta name="twitter:title" content="${exact(TITLE)}" />`));
  assert.match(html, new RegExp(`<meta name="description" content="${exact(DESCRIPTION)}" />`));
  assert.match(html, new RegExp(`<meta property="og:description" content="${exact(DESCRIPTION)}" />`));
  assert.match(html, new RegExp(`<meta name="twitter:description" content="${exact(DESCRIPTION)}" />`));
  assert.match(html, new RegExp(`<h1>${exact(H1)}</h1>`));
  const nodes = jsonLdBlocks(html).flatMap(typedNodes);
  const article = nodes.find((node) => node["@type"] === "Article");
  assert.ok(article);
  assert.equal(article.headline, H1);
  assert.equal(article.dateModified, "2026-12-21");
  const crumbs = nodes.find((node) => node["@type"] === "BreadcrumbList");
  const last = crumbs.itemListElement[crumbs.itemListElement.length - 1];
  assert.equal(last.name, H1);
});

test("the size, ratio, and inches FAQs match in the visible HTML and the one FAQPage block", () => {
  const html = read(GUIDE);
  const blocks = jsonLdBlocks(html);
  const faqPages = blocks.flatMap(typedNodes).filter((node) => node["@type"] === "FAQPage");
  assert.equal(faqPages.length, 1);
  assert.equal((html.match(/"@type": "FAQPage"/g) || []).length, 1);
  const visible = visibleFaqs(html);
  for (const faq of FAQS) {
    const onPage = visible.find((item) => item.q === faq.q);
    const inJson = faqPages[0].mainEntity.find((item) => item.name === faq.q);
    assert.ok(onPage, faq.q);
    assert.ok(inJson, faq.q);
    assert.equal(onPage.a, faq.a);
    assert.equal(inJson.acceptedAnswer.text, faq.a);
    assert.equal(onPage.a, inJson.acceptedAnswer.text);
  }
});

test("the guide and the checker link to each other and keep the house line", () => {
  const guide = read(GUIDE);
  const tool = read(TOOL);
  assert.match(guide, new RegExp(`href="${exact(TOOL_HREF)}"`));
  assert.match(guide, new RegExp(`href="${exact(TOOL_HREF)}">Check your listings free.</a>`));
  assert.match(guide, new RegExp(`href="${exact(TOOL_HREF)}">Free Etsy listing photo check</a>`));
  assert.match(tool, new RegExp(`<a href="${exact(GUIDE_HREF)}">Etsy listing photo size, dimensions and requirements</a>`));
  assert.equal(tool.includes(`${GUIDE_HREF}?`), false);
  assert.equal(tool.includes(`${GUIDE_HREF}&`), false);
  assert.equal(guide.includes(HOUSE), true);
  assert.equal(tool.includes(HOUSE), true);
  for (const html of [guide, tool]) {
    for (const pattern of BANNED) assert.equal(pattern.test(html), false, pattern);
  }
  assert.equal(tool.includes("<title>Etsy Unedited Photo Rule Check (Free, in Your Browser)</title>"), true);
  assert.equal(tool.includes("<h1>Etsy unedited photo rule check: free listing audit</h1>"), true);
});

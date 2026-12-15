// Kit previews on the COI and Etsy checkers offer the 1280 WebP, and every
// Gumroad anchor on the Etsy page has a cta/ click path.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PAGES = [
  {
    rel: "tools/amazon-coi-check/index.html",
    route: "/tools/amazon-coi-check/",
    png: "/assets/previews/amazon-coi-kit-preview-1280x720.png",
    webp: "/assets/previews/amazon-coi-kit-preview-1280x720.webp",
    count: 2
  },
  {
    rel: "tools/etsy-photo-audit-check/index.html",
    route: "/tools/etsy-photo-audit-check/",
    png: "/assets/previews/etsy-photo-audit-kit-preview-1280x720.png",
    webp: "/assets/previews/etsy-photo-audit-kit-preview-1280x720.webp",
    count: 1
  }
];

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

test("COI and Etsy kit previews use a 1280 WebP source and keep the PNG img", () => {
  for (const page of PAGES) {
    const html = read(page.rel);
    assert.equal(page.rel.endsWith(page.route.slice(1) + "index.html"), true, page.rel);
    const pictures = [...html.matchAll(/<picture>([\s\S]*?)<\/picture>/g)].map((match) => match[0]);
    const previews = pictures.filter((block) => block.includes(`class="kit-preview-img"`) && block.includes(`src="${page.png}"`));
    assert.equal(previews.length, page.count, page.rel);
    for (const block of previews) {
      const sourceAt = block.indexOf("<source");
      const imgAt = block.indexOf("<img");
      assert.ok(sourceAt !== -1 && imgAt !== -1 && sourceAt < imgAt, page.rel);
      assert.match(block, new RegExp(`<source type="image/webp" srcset="${page.webp}">`));
      assert.equal(block.includes("640w"), false, page.rel);
      const img = block.match(/<img\b[^>]*>/)[0];
      assert.match(img, /class="kit-preview-img"/);
      assert.match(img, new RegExp(`src="${page.png.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
      assert.match(img, /width="1280"/);
      assert.match(img, /height="720"/);
      assert.match(img, /loading="lazy"/);
      assert.match(img, /decoding="async"/);
    }
  }
});

test("every Gumroad link on the Etsy photo check has a cta click path", () => {
  const html = read("tools/etsy-photo-audit-check/index.html");
  const tags = html.match(/<a\b[^>]*>/g) || [];
  const gumroad = tags.filter((tag) => tag.replace(/&amp;/g, "&").includes("gumroad.com"));
  assert.equal(gumroad.length, 6);
  for (const tag of gumroad) {
    assert.match(tag, /data-goatcounter-click="cta\/[a-z0-9-]+"/, tag);
  }
  const gtin = gumroad.find((tag) => tag.includes('id="gtin-checkout"'));
  const paid = gumroad.find((tag) => tag.includes('id="paid-link"'));
  assert.ok(gtin);
  assert.ok(paid);
  assert.match(gtin, /data-goatcounter-click="cta\/etsy-photo-gtin-helper"/);
  assert.match(gtin, /utm_content=gtin-helper/);
  assert.match(gtin, /target="_blank"/);
  assert.match(gtin, /rel="noopener"/);
  assert.match(gtin, /referrerpolicy="strict-origin-when-cross-origin"/);
  assert.match(paid, /data-goatcounter-click="cta\/etsy-photo-check-footer"/);
  assert.match(paid, /data-goatcounter-title="Etsy photo check footer"/);
  assert.match(paid, /utm_content=footer/);
  assert.match(paid, /target="_blank"/);
  assert.match(paid, /rel="noopener"/);
  assert.match(paid, /referrerpolicy="strict-origin-when-cross-origin"/);
});

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const EU = "tools/eu-product-id-check/index.html";
const GPT = "tools/custom-gpt-retirement-checker/index.html";
const HREF = "/tools/etsy-photo-audit-check/";
const EVENT = "cta/eu-product-id-check-result-etsy-photo";
const SELECTOR = '#results #result-cta #result-etsy-photo a';

let browser;
before(async () => {
  const chromium = await importChromium();
  browser = await chromium.launch(chromiumLaunchOptions());
});
after(async () => {
  if (browser) await browser.close();
});

async function open(rel, query = "") {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await blockExternalOnPage(page);
  await page.goto(pathToFileURL(path.join(ROOT, rel)).href + query, { waitUntil: "load" });
  await page.evaluate(() => {
    window.__seen = [];
    window.goatcounter = window.goatcounter || {};
    window.goatcounter.count = (payload) => window.__seen.push(payload);
    window.addEventListener("click", (ev) => {
      if (ev.target.closest && ev.target.closest("a")) ev.preventDefault();
    }, true);
    window.addEventListener("auxclick", (ev) => {
      if (ev.target.closest && ev.target.closest("a")) ev.preventDefault();
    }, true);
  });
  return page;
}

test("EU result links once to the free Etsy photo check and tracks the click", async () => {
  const html = readFileSync(path.join(ROOT, EU), "utf8");
  assert.equal(html.split(EVENT).length - 1, 1);
  assert.equal(existsSync(path.join(ROOT, "tools/etsy-photo-audit-check/index.html")), true);
  const page = await open(EU);
  try {
    const links = page.locator(`a[data-goatcounter-click="${EVENT}"]`);
    assert.equal(await links.count(), 1);
    const link = page.locator(SELECTOR);
    assert.equal(await link.count(), 1);
    assert.equal(await link.getAttribute("href"), HREF);
    assert.equal(await link.getAttribute("data-goatcounter-click"), EVENT);
    assert.equal(await link.textContent(), "free Etsy photo check");
    assert.equal(await page.locator("#result-etsy-photo").textContent(), "If you sell on Etsy, use the free Etsy photo check.");
    assert.equal(await page.locator('#results a[href^="/tools/etsy-photo-audit-check/"]').count(), 1);
    assert.equal(await link.isVisible(), false);
    const beforeThanks = await link.evaluate((el) => {
      const thanks = el.closest("#result-cta").querySelector(".thanks");
      return Boolean(el.compareDocumentPosition(thanks) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    assert.equal(beforeThanks, true);

    await page.click("#example");
    assert.equal(await link.isVisible(), true);
    await link.dispatchEvent("click");
    await page.evaluate(() => {
      document.querySelector("#result-etsy-photo a").dispatchEvent(
        new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 })
      );
    });
    assert.deepEqual(await page.evaluate(() => window.__seen.map((item) => item.path)), [EVENT, EVENT]);

    await page.click("#clear");
    assert.equal(await link.isVisible(), false);
    await page.click("#example");
    assert.equal(await link.isVisible(), true);
    assert.equal(await links.count(), 1);

    const testPage = await open(EU, "?fmp_test=1");
    try {
      await testPage.click("#example");
      await testPage.locator(SELECTOR).dispatchEvent("click");
      assert.deepEqual(
        await testPage.evaluate(() => window.__seen.map((item) => item.path)),
        ["TEST-EXCLUDE/" + EVENT]
      );
    } finally {
      await testPage.close();
    }
  } finally {
    await page.close();
  }
});

test("EU footer states once that the page is not affiliated with Etsy", async () => {
  const sentence = "Not affiliated with or endorsed by Etsy.";
  const html = readFileSync(path.join(ROOT, EU), "utf8");
  assert.equal(html.split(sentence).length - 1, 1);
  const page = await open(EU);
  try {
    const footerLine = page.locator("footer p").filter({ hasText: sentence });
    assert.equal(await footerLine.count(), 1);
    assert.equal(await footerLine.textContent(), sentence);
    assert.equal(await page.getByText(sentence, { exact: true }).count(), 1);
    assert.equal(await footerLine.isVisible(), true);
    assert.equal(
      await footerLine.evaluate((el) => el.previousElementSibling?.outerHTML),
      "<p>Not affiliated with or endorsed by the European Commission.</p>"
    );
  } finally {
    await page.close();
  }
});

test("Custom GPT readiness report wording is current and both planner buy links remain", async () => {
  const html = readFileSync(path.join(ROOT, GPT), "utf8");
  const sentence = "Prints a clean PDF Readiness Report for team or Enterprise sign-off on the move from custom GPTs to plugins.";
  assert.equal(html.split(sentence).length - 1, 1);
  assert.equal(html.includes("sign-off on the Dec 11, 2026 Custom GPT retirement"), false);

  const page = await open(GPT);
  try {
    assert.deepEqual(
      await page.locator(".kit-bullets li").filter({ hasText: "PDF Readiness Report" }).allTextContents(),
      [sentence]
    );
    const buyers = page.locator('a[href^="https://firstmoverprojects.gumroad.com/l/iqnssc"]');
    assert.equal(await buyers.count(), 2);
    const expected = [
      {
        id: "kit-result",
        content: "result-cta",
        text: "Get the $39 Plugin Migration Planner"
      },
      {
        id: "paid-link",
        content: "bottom-cta",
        text: "Get the $39 Plugin Migration Planner (1-Click Checkout) →"
      }
    ];
    const actual = await buyers.evaluateAll((els) => els.map((el) => ({
      id: el.id,
      href: el.getAttribute("href"),
      text: el.textContent
    })));
    assert.deepEqual(actual, expected.map((item) => ({
      id: item.id,
      href: "https://firstmoverprojects.gumroad.com/l/iqnssc?wanted=true&utm_source=site&utm_medium=site&utm_campaign=custom-gpt-retirement-checker&utm_content=" + item.content,
      text: item.text
    })));
    for (const item of expected) {
      await page.evaluate((id) => {
        document.getElementById(id).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      }, item.id);
    }
    assert.deepEqual(
      await page.evaluate(() => window.__seen.map((item) => item.path)),
      ["gumroad-click/iqnssc", "gumroad-click/iqnssc"]
    );
  } finally {
    await page.close();
  }
});

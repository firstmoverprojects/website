// FIRE checker Jan 1 rollover: Feb 1 card, Jan 1 "in effect" copy, and the
// result countdown aimed at the 2026 Forms 1099-NEC due date.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PAGE = path.join(ROOT, "tools/fire-to-iris-check/index.html");
const html = readFileSync(PAGE, "utf8");

const CASES = [
  {
    day: "2026-12-31",
    when: "2026-12-31T18:00:00.000Z",
    feb1: "32 days left",
    jan1: "1 day left",
    countHidden: false,
    countText: "32 days left until the Feb 1, 2027 due date for 2026 Forms 1099-NEC (Central Time)."
  },
  {
    day: "2027-01-01",
    when: "2027-01-01T18:00:00.000Z",
    feb1: "31 days left",
    jan1: "Today (Jan 1, 2027)",
    countHidden: false,
    countText: "31 days left until the Feb 1, 2027 due date for 2026 Forms 1099-NEC (Central Time)."
  },
  {
    day: "2027-01-02",
    when: "2027-01-02T18:00:00.000Z",
    feb1: "30 days left",
    jan1: "In effect since Jan 1, 2027",
    countHidden: false,
    countText: "30 days left until the Feb 1, 2027 due date for 2026 Forms 1099-NEC (Central Time)."
  },
  {
    day: "2027-02-01",
    when: "2027-02-01T18:00:00.000Z",
    feb1: "Today (Feb 1, 2027)",
    jan1: "In effect since Jan 1, 2027",
    countHidden: false,
    countText: "Today is the Feb 1, 2027 due date for 2026 Forms 1099-NEC (Central Time)."
  },
  {
    day: "2027-02-02",
    when: "2027-02-02T18:00:00.000Z",
    feb1: "Passed (Feb 1, 2027)",
    jan1: "In effect since Jan 1, 2027",
    countHidden: true,
    countText: ""
  }
];

test("static HTML puts the Feb 1 card first and keeps GoatCounter and kit hrefs", () => {
  const cards = html.slice(html.indexOf('aria-label="IRS FIRE and IRIS dates"'), html.indexOf('aria-labelledby="facts-h"'));
  assert.equal(cards.indexOf('id="cd-feb1"') < cards.indexOf('id="cd-nov9"'), true);
  assert.match(html, /data-goatcounter-click="cta\/fire-check-top"/);
  assert.equal(html.includes("60-second"), false);
  assert.equal(html.includes("\u2014"), false);
  assert.equal(html.includes("\u2013"), false);
  const deadline = html.slice(html.indexOf('id="result-deadline"'), html.indexOf("</div>", html.indexOf('id="result-deadline"')));
  const items = [...deadline.matchAll(/<li[\s\S]*?<\/li>/g)].map((match) => match[0]);
  assert.equal(items[items.length - 1], "<li>2026 Forms 1099-NEC are due to recipients and the IRS by Feb 1, 2027 (Jan 31 is a Sunday).</li>");
});

test("clock override in Central Time writes the Feb 1, Jan 1, and countdown strings", async () => {
  const chromium = await importChromium();
  const browser = await chromium.launch(chromiumLaunchOptions());
  try {
    for (const item of CASES) {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 900 },
        timezoneId: "America/Chicago"
      });
      const page = await context.newPage();
      await blockExternalOnPage(page);
      await page.clock.install({ time: new Date(item.when) });
      await page.clock.setFixedTime(new Date(item.when));
      await page.goto(pathToFileURL(PAGE).href, { waitUntil: "load" });
      assert.equal(await page.locator("#cd-feb1 [data-k=v]").innerText(), item.feb1, item.day + " feb1");
      assert.equal(await page.locator("#cd-jan1 [data-k=v]").innerText(), item.jan1, item.day + " jan1");
      await page.click("#go");
      const count = page.locator("#result-cta .deadline-count");
      assert.equal(await count.isHidden(), item.countHidden, item.day + " countdown hidden");
      assert.equal(await count.innerText(), item.countText, item.day + " countdown text");
      assert.match(await page.locator("#result-deadline").innerText(), /2026 Forms 1099-NEC are due to recipients and the IRS by Feb 1, 2027 \(Jan 31 is a Sunday\)\./);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test("five date cards wrap without horizontal scroll at 400px and desktop", async () => {
  const chromium = await importChromium();
  const browser = await chromium.launch(chromiumLaunchOptions());
  try {
    for (const width of [400, 1280]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        timezoneId: "America/Chicago"
      });
      const page = await context.newPage();
      await blockExternalOnPage(page);
      await page.clock.install({ time: new Date("2026-12-31T18:00:00.000Z") });
      await page.clock.setFixedTime(new Date("2026-12-31T18:00:00.000Z"));
      await page.goto(pathToFileURL(PAGE).href, { waitUntil: "load" });
      assert.equal(await page.locator(".cd > div").count(), 5, String(width));
      const box = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth
      }));
      assert.equal(box.sw, box.cw, width + " " + JSON.stringify(box));
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

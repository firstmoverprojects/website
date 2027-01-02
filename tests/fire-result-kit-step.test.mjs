// Jan 2, 2027: optional $9 checklist step in FIRE check results that need the IRIS switch.
// Spec: sales/FIRE_RESULT_KIT_STEP_CHANGE2_RISK_TEXT_2027-01-02.md, text: Risk edit 95b92777, verdict 0c322e66.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PAGE = path.join(ROOT, "tools/fire-to-iris-check/index.html");
const html = readFileSync(PAGE, "utf8");

const HEADING = "Optional: work through the IRIS switch in order";
const BUTTON = "Get the $9 FIRE to IRIS Switch Checklist";
const NOTE = "Paid kit: $9, one-time. 3-page printable PDF in a ZIP, instant download on Gumroad. Refunds: within 30 days if a file is corrupt or materially not as described. A checklist can't speed up IRS approval of your IRIS TCC (the IRS says to allow up to 45 calendar days).";
const HREF = "https://firstmoverprojects.gumroad.com/l/fire-to-iris-switch-checklist?wanted=true&utm_source=site&utm_medium=checker_result&utm_campaign=fire-to-iris-check&utm_content=result-bridge";
const KIT = "fire-to-iris-switch-checklist";
const NINE_DIGIT_HEADER = "Vendor Name, Tax ID 123456789, Address, Total 1099-NEC Nonemployee Compensation";

function blockHtml() {
  const start = html.indexOf('<div id="result-kit-cta" hidden>');
  assert.notEqual(start, -1, "missing hidden #result-kit-cta");
  const end = html.indexOf("</div>", start);
  return html.slice(start, end + "</div>".length);
}

test("the result kit block sits after the deadline count and before the provider box, with the Risk text", () => {
  assert.equal(html.split('id="result-kit-cta"').length - 1, 1);
  const count = html.indexOf('<p class="deadline-count" data-deadline="2027-02-01"');
  const block = html.indexOf('<div id="result-kit-cta" hidden>');
  const provider = html.indexOf('<div id="provider-copy"');
  const cta = html.indexOf('<div class="lead-cta" id="result-cta">');
  assert.ok(cta < count && count < block && block < provider, "placement");
  const between = html.slice(html.indexOf("</p>", count) + 4, block).trim();
  assert.equal(between, "", "block follows the .deadline-count line directly");
  const b = blockHtml();
  assert.ok(b.includes("<h3>" + HEADING + "</h3>"), "heading");
  assert.ok(b.includes(">" + BUTTON + "</a>"), "button");
  assert.ok(b.includes('<p class="muted">' + NOTE + "</p>"), "note");
  assert.ok(b.includes('class="btn-buy-now" data-goatcounter-click="cta/fire-check-result-bridge"'), "class and click tag");
  assert.ok(b.includes('href="' + HREF.replace(/&/g, "&amp;") + '"'), "href");
  assert.equal(/privacy|upload|stored|sent anywhere/i.test(b), false, "no privacy claim in the new block");
  assert.equal(/[\u2013\u2014]/.test(b), false, "no en or em dash");
  assert.equal(b.includes("Next step:"), false);
  // Top CTA unchanged.
  assert.match(html, /<a target="_blank" class="btn" id="kit-top" data-goatcounter-click="cta\/fire-check-top" href="https:\/\/firstmoverprojects\.gumroad\.com\/l\/fire-to-iris-switch-checklist\?wanted=true&amp;utm_source=site&amp;utm_medium=site&amp;utm_campaign=fire-to-iris-check&amp;utm_content=fire-check-top"/);
});

test("QA 7: exactly 2 Gumroad links to this kit, tagged fire-check-top and result-bridge", () => {
  const tags = [...html.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]).filter((t) => t.includes("gumroad.com/l/" + KIT));
  assert.equal(tags.length, 2);
  const clicks = tags.map((t) => (/data-goatcounter-click="([^"]+)"/.exec(t) || [])[1]).sort();
  assert.deepEqual(clicks, ["cta/fire-check-result-bridge", "cta/fire-check-top"]);
});

async function openPage(browser, width, query = "?fmp_test=1") {
  const context = await browser.newContext({ viewport: { width, height: 1000 } });
  const page = await context.newPage();
  await blockExternalOnPage(page);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(pathToFileURL(PAGE).href + query, { waitUntil: "load" });
  // Never follow a buy link.
  await page.evaluate(() => {
    document.addEventListener("click", (ev) => {
      const a = ev.target && ev.target.closest ? ev.target.closest("a") : null;
      if (a && (a.getAttribute("href") || "").includes("gumroad.com")) ev.preventDefault();
    }, true);
  });
  return { context, page, errors };
}

async function setAndCheck(page, f) {
  await page.evaluate((s) => {
    document.getElementById("c-self").checked = s.self;
    document.getElementById("c-iris-tcc").checked = s.iris;
    document.getElementById("c-ir-changes").checked = s.ir;
    document.getElementById("c-open-2026").checked = s.open;
    document.getElementById("c-over100").checked = false;
    document.getElementById("inp").value = s.csv || "";
  }, f);
  await page.click("#go");
}

async function state(page) {
  return page.evaluate(() => {
    const shown = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
    const block = document.getElementById("result-kit-cta");
    const link = block ? block.querySelector("a") : null;
    return {
      resultsVisible: shown(document.getElementById("results")),
      blockVisible: shown(block),
      blockHiddenAttr: block ? block.hidden : null,
      blocks: document.querySelectorAll("#result-kit-cta").length,
      heading: block ? block.querySelector("h3").textContent : "",
      button: link ? link.textContent : "",
      note: block ? block.querySelector("p.muted").textContent : "",
      href: link ? link.getAttribute("href").replace(/&amp;/g, "&") : "",
      click: link ? link.getAttribute("data-goatcounter-click") : "",
      providerVisible: shown(document.getElementById("provider-copy")),
      problem: document.getElementById("result-problem").textContent,
      kitLinks: document.querySelectorAll("a[href*='fire-to-iris-switch-checklist']").length,
      visibleKitLinks: [...document.querySelectorAll("a[href*='fire-to-iris-switch-checklist']")].filter(shown).length,
      copied: document.getElementById("plain-out").value || document.getElementById("plain-out").textContent,
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth
    };
  });
}

function assertShown(s, label) {
  assert.equal(s.resultsVisible, true, label);
  assert.equal(s.blockVisible, true, label);
  assert.equal(s.blocks, 1, label);
  assert.equal(s.heading, HEADING, label);
  assert.equal(s.button, BUTTON, label);
  assert.equal(s.note, NOTE, label);
  assert.equal(s.href, HREF, label);
  assert.equal(s.click, "cta/fire-check-result-bridge", label);
  assert.equal(s.visibleKitLinks, 2, label);
  assert.equal(s.copied.includes(BUTTON), false, label + " paid block stays out of the copied checklist");
}

for (const width of [1280, 400, 390]) {
  test("QA 1 to 8 at " + width + " px", async () => {
    const chromium = await importChromium();
    const browser = await chromium.launch(chromiumLaunchOptions());
    try {
      const { context, page, errors } = await openPage(browser, width);

      // QA 6: hidden on load.
      let s = await state(page);
      assert.equal(s.resultsVisible, false, "load");
      assert.equal(s.blockHiddenAttr, true, "load");
      assert.equal(s.blockVisible, false, "load");
      assert.equal(s.kitLinks, 2, "load");
      assert.equal(s.visibleKitLinks, 1, "load");

      // QA 8: nothing spills sideways.
      assert.equal(s.sw, s.cw, "load width " + s.sw + "/" + s.cw);
      const topBefore = await page.evaluate(() => {
        const r = document.getElementById("kit-top").getBoundingClientRect();
        return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height };
      });

      // QA 1: self + no IRIS TCC.
      await setAndCheck(page, { self: true, iris: false, ir: false, open: false });
      s = await state(page);
      assertShown(s, "qa1");
      assert.equal(s.sw, s.cw, "qa1 width");
      const topAfter = await page.evaluate(() => {
        const r = document.getElementById("kit-top").getBoundingClientRect();
        return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height };
      });
      assert.deepEqual(topAfter, topBefore, "top CTA does not move");
      const order = await page.evaluate(() => [...document.getElementById("result-cta").children].map((el) => el.id || el.className));
      const iCount = order.indexOf("deadline-count");
      assert.equal(order[iCount + 1], "result-kit-cta", JSON.stringify(order));
      assert.equal(order[iCount + 2], "provider-copy", JSON.stringify(order));
      const fits = await page.evaluate(() => {
        const b = document.getElementById("result-kit-cta").getBoundingClientRect();
        const c = document.getElementById("result-cta").getBoundingClientRect();
        const a = document.querySelector("#result-kit-cta a").getBoundingClientRect();
        return { inside: b.left >= c.left - 0.5 && b.right <= c.right + 0.5, linkInside: a.left >= c.left - 0.5 && a.right <= c.right + 0.5, linkH: a.height };
      });
      assert.equal(fits.inside, true, JSON.stringify(fits));
      assert.equal(fits.linkInside, true, JSON.stringify(fits));
      assert.ok(fits.linkH >= 44, "tap target " + fits.linkH);

      // QA 6: hidden after Clear.
      await page.click("#clear");
      s = await state(page);
      assert.equal(s.resultsVisible, false, "clear");
      assert.equal(s.blockVisible, false, "clear");
      assert.equal(s.blockHiddenAttr, true, "clear");

      // QA 2: self + TCC + ir-changes, and self + TCC + open-2026.
      await setAndCheck(page, { self: true, iris: true, ir: true, open: false });
      assertShown(await state(page), "qa2 ir-changes");
      await setAndCheck(page, { self: true, iris: true, ir: false, open: true });
      assertShown(await state(page), "qa2 open-2026");

      // QA 3: self + TCC only.
      await setAndCheck(page, { self: true, iris: true, ir: false, open: false });
      s = await state(page);
      assert.equal(s.resultsVisible, true, "qa3");
      assert.equal(s.blockVisible, false, "qa3");
      assert.match(s.problem, /Nothing urgent/, "qa3");
      assert.equal(s.visibleKitLinks, 1, "qa3");

      // QA 4: provider.
      await setAndCheck(page, { self: false, iris: false, ir: false, open: false });
      s = await state(page);
      assert.equal(s.blockVisible, false, "qa4");
      assert.equal(s.providerVisible, true, "qa4");
      await setAndCheck(page, { self: false, iris: true, ir: true, open: true });
      s = await state(page);
      assert.equal(s.blockVisible, false, "qa4 provider with other boxes");
      assert.equal(s.providerVisible, true, "qa4 provider with other boxes");

      // QA 5: self + TCC + CSV header with a 9-digit pattern only.
      await setAndCheck(page, { self: true, iris: true, ir: false, open: false, csv: NINE_DIGIT_HEADER });
      s = await state(page);
      assert.equal(s.resultsVisible, true, "qa5");
      assert.match(s.problem, /You still have a step to finish/, "qa5 privacy guard is the only warning");
      assert.equal(s.blockVisible, false, "qa5");
      assert.equal(s.visibleKitLinks, 1, "qa5");

      // Rerender back to a qualifying result shows it again, then a non-qualifying rerender hides it.
      await setAndCheck(page, { self: true, iris: false, ir: false, open: false });
      assertShown(await state(page), "rerender");
      await setAndCheck(page, { self: true, iris: true, ir: false, open: false });
      assert.equal((await state(page)).blockVisible, false, "rerender hide");

      s = await state(page);
      assert.equal(s.sw, s.cw, "final width");
      assert.deepEqual(errors, [], "page errors");
      await context.close();
    } finally {
      await browser.close();
    }
  });
}

test("the existing Gumroad click handling applies to the new link: utm_source carry-over and test prefix", async () => {
  const chromium = await importChromium();
  const browser = await chromium.launch(chromiumLaunchOptions());
  try {
    const { context, page } = await openPage(browser, 1280, "?fmp_test=1&utm_source=tiktok");
    await setAndCheck(page, { self: true, iris: false, ir: false, open: false });
    const before = await page.evaluate(() => ({
      top: document.getElementById("kit-top").getAttribute("href"),
      result: document.querySelector("#result-kit-cta a").getAttribute("href")
    }));
    assert.equal(before.top.includes("utm_source=tiktok"), true, before.top);
    assert.equal(before.result.replace(/&amp;/g, "&"), HREF.replace("utm_source=site", "utm_source=tiktok"));
    // Synthetic click with navigation prevented, to see what the handlers set.
    const after = await page.evaluate(() => {
      const a = document.querySelector("#result-kit-cta a");
      a.addEventListener("click", (e) => e.preventDefault());
      a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
      return { href: a.getAttribute("href"), click: a.getAttribute("data-goatcounter-click"), target: a.getAttribute("target"), rel: a.getAttribute("rel") };
    });
    assert.equal(after.href.replace(/&amp;/g, "&"), HREF.replace("utm_source=site", "utm_source=tiktok"));
    assert.equal(after.click, "TEST-EXCLUDE/cta/fire-check-result-bridge");
    assert.equal(after.target, "_blank");
    assert.match(after.rel || "", /noopener/);
    await context.close();
  } finally {
    await browser.close();
  }
});

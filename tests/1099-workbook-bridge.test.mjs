// Workbook bridge on the free 1099-NEC or 1099-K check.
// The bridge shows only when the answer is file Form 1099-NEC or file Form 1099-NEC
// only for the non-card part. Every buy link keeps a can't line next to it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const REL = "tools/1099-nec-or-1099-k-check/index.html";
const PAGE = path.join(ROOT, REL);
const html = readFileSync(PAGE, "utf8");
const BRIDGE_COPY = "Keep one list of who you paid. If you paid contractors in 2026, our $19 workbook has a contractor tab: who you paid, whether a W-9 is on file, and year-to-date totals. A threshold cell starts at $2,000 (the 2026 Form 1099-NEC line) and flags who reaches it.";
const BRIDGE_CANT = "It does not file forms or decide what you owe. Ask your tax preparer.";
const PAID_COPY = "Optional: $19 income, expense and contractor workbook. Excel file; opens in Google Sheets after you upload it to Drive. Tabs: income, expenses, profit and loss, contractor payments, receipt log, month-end handoff. Set up for 2026.";
const PAID_CANT = "What it can do: keep your numbers in one place and flag contractors who reach your threshold cell. What it can't do: file a 1099, give tax advice, or promise you owe nothing.";
const HOUSE = "Thanks for your time. If this isn't right for you, please share it with someone it could help.";
const SIGNUP = "Get next week's deadlines by email (free):";
const X_HREF = "https://x.com/FirstMoverProj?utm_source=firstmoverprojects&utm_medium=tool_result&utm_campaign=follower_growth";
const X_LABEL = "Follow @FirstMoverProj on X for the next deadline";
const BASE = "https://firstmoverprojects.gumroad.com/l/qzkgfo?wanted=true&utm_source=site&utm_medium=checker_result&utm_campaign=1099-nec-check&utm_content=";

const CASES = [
  { key: "nec", answers: { purpose: "business", who: "contractor", method: "noncard", noncard: "least" }, show: true },
  { key: "mixed", answers: { purpose: "business", who: "contractor", method: "mixed", noncard: "least" }, show: true },
  { key: "k", answers: { purpose: "business", who: "contractor", method: "card", noncard: "none" }, show: false },
  { key: "none", answers: { purpose: "personal", who: "contractor", method: "noncard", noncard: "under" }, show: false },
  { key: "under", answers: { purpose: "business", who: "contractor", method: "noncard", noncard: "under" }, show: false },
  { key: "unsure", answers: { purpose: "business", who: "contractor", method: "unsure", noncard: "least" }, show: false }
];

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(start !== -1 && end > start, startMarker);
  return source.slice(start, end);
}

function loadApi() {
  const marker = html.indexOf("var HEADLINES");
  const start = html.lastIndexOf("<script>", marker);
  const end = html.indexOf("</script>", marker);
  const sandbox = {
    document: {
      getElementById() { return null; },
      getElementsByName() { return []; },
      addEventListener() {}
    },
    window: {}
  };
  sandbox.window = sandbox;
  vm.runInNewContext(html.slice(start + "<script>".length, end), sandbox, { filename: REL });
  return sandbox.FMP_1099;
}

function loadHelper(search) {
  const marker = html.indexOf("function trackGumroadClick");
  const start = html.lastIndexOf("<script>", marker);
  const end = html.indexOf("</script>", marker);
  const counts = [];
  const listeners = {};
  const sandbox = {
    location: { search },
    document: {
      addEventListener(type, fn, capture) {
        listeners[capture ? "capture:" + type : type] = fn;
      }
    }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(html.slice(start + "<script>".length, end), sandbox, { filename: "1099-helper.js" });
  sandbox.goatcounter = sandbox.goatcounter || {};
  sandbox.goatcounter.count = (payload) => counts.push(JSON.parse(JSON.stringify(payload)));
  return { counts, listeners };
}

function clickLink(listeners, href, cta) {
  const anchor = {
    attrs: {
      href,
      class: "",
      rel: "noopener",
      target: "_blank",
      "data-goatcounter-click": cta,
      "data-goatcounter-title": cta
    },
    target: "_blank",
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
    },
    setAttribute(name, value) {
      this.attrs[name] = value;
    }
  };
  const ev = {
    type: "click",
    button: 0,
    target: {
      closest(sel) {
        return sel === "a" || sel === "[data-goatcounter-click]" ? anchor : null;
      }
    }
  };
  if (listeners["capture:click"]) listeners["capture:click"](ev);
  listeners.click(ev);
  return anchor;
}

test("the workbook bridge and paid-kit card use the $19 copy, can't lines, and checkout links", () => {
  const card = sliceBetween(html, 'id="result-cta"', 'id="signup"');
  const stepsAt = card.indexOf('id="next-steps"');
  const bridgeAt = card.indexOf('id="result-bridge"');
  const disclaimerAt = card.indexOf('class="disclaimer"');
  assert.ok(stepsAt < bridgeAt && bridgeAt < disclaimerAt);
  assert.equal(card.includes(BRIDGE_COPY), true);
  assert.equal(card.includes(BRIDGE_CANT), true);
  assert.equal(card.includes('id="result-bridge" class="result-bridge" hidden'), true);
  const htmlBase = BASE.replace(/&/g, "&amp;");
  assert.equal(card.includes('href="' + htmlBase + 'result-bridge"'), true);
  assert.match(card, /data-goatcounter-click="cta\/1099-result-workbook"/);
  assert.equal(card.includes(">See the $19 workbook</a>"), true);

  const inviteAt = card.indexOf('class="next-step-invite"');
  const followAt = card.indexOf('class="follow-bar"', bridgeAt);
  const thanksAt = card.lastIndexOf('class="thanks"');
  const xAt = card.indexOf('class="follow-x"');
  const tiktokAt = card.indexOf('class="follow-tiktok"');
  assert.ok(inviteAt < followAt && followAt < thanksAt);
  assert.ok(tiktokAt < xAt && xAt < followAt + 1200);
  assert.equal(card.includes(HOUSE), true);
  assert.equal(card.includes(X_LABEL), true);
  assert.equal(card.includes(X_HREF.replace(/&/g, "&amp;")), true);

  const kit = sliceBetween(html, 'id="paid-kit"', 'id="src-h"');
  const optionalAt = kit.indexOf(PAID_COPY);
  const cantAt = kit.indexOf(PAID_CANT);
  const linkAt = kit.indexOf('id="paid-kit-link"');
  const houseAt = kit.indexOf(HOUSE);
  const signupAt = kit.indexOf(SIGNUP);
  const fireAt = kit.indexOf('id="kit-footer-free"');
  assert.ok(optionalAt !== -1 && optionalAt < cantAt && cantAt < linkAt);
  assert.ok(linkAt < houseAt && houseAt < signupAt && signupAt < fireAt);
  assert.equal(kit.includes('href="' + BASE.replace(/&/g, "&amp;") + 'paid-kit"'), true);
  assert.match(kit, /data-goatcounter-click="cta\/1099-paidkit-workbook"/);
  assert.equal(kit.includes('href="#signup">Sign up</a>'), true);
  assert.equal((kit.match(/>See the \$19 workbook</g) || []).length, 1);
  assert.equal(kit.includes(X_LABEL), true);

  const bridgeBlock = sliceBetween(card, 'id="result-bridge"', 'class="disclaimer"');
  const paidBlock = kit.slice(0, fireAt);
  for (const block of [bridgeBlock, paidBlock]) {
    assert.equal(block.includes("was $"), false);
    assert.equal(/★|star rating|countdown/i.test(block), false);
  }

  const product = JSON.parse(html.match(/<script type="application\/ld\+json" id="product-jsonld">([\s\S]*?)<\/script>/)[1]);
  assert.equal(product.offers.price, 19);
  assert.equal(product.offers.url, "https://firstmoverprojects.gumroad.com/l/qzkgfo");
  assert.equal(html.includes('"qzkgfo": "click-workbook-kit"'), true);
  const sitemap = readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  assert.match(sitemap, /<loc>https:\/\/firstmoverprojects\.com\/tools\/1099-nec-or-1099-k-check\/<\/loc>\s*<lastmod>2026-11-28<\/lastmod>/);
});

test("the workbook bridge shows only for a Form 1099-NEC answer", () => {
  const api = loadApi();
  assert.equal(api.workbookBridge("nec"), true);
  assert.equal(api.workbookBridge("mixed"), true);
  assert.equal(api.workbookBridge("k"), false);
  assert.equal(api.workbookBridge("none"), false);
  assert.equal(api.workbookBridge("unsure"), false);
  assert.equal(api.workbookBridge(api.decide({ purpose: "business", who: "contractor", method: "noncard", noncard: "least" }).id), true);
  assert.equal(api.workbookBridge(api.decide({ purpose: "business", who: "attorney", method: "mixed", noncard: "least" }).id), true);
  assert.equal(api.workbookBridge(api.decide({ purpose: "business", who: "contractor", method: "card", noncard: "none" }).id), false);
  assert.equal(api.workbookBridge(api.decide({ purpose: "personal", who: "contractor", method: "noncard", noncard: "least" }).id), false);
});

test("workbook clicks record gumroad-click/qzkgfo, the kit event, and the CTA, with TEST-EXCLUDE on ?fmp_test=1", () => {
  const href = BASE + "result-bridge";
  const live = loadHelper("");
  clickLink(live.listeners, href, "cta/1099-result-workbook");
  assert.deepEqual(live.counts.map((item) => item.path), [
    "cta/1099-result-workbook",
    "gumroad-click/qzkgfo",
    "click-workbook-kit"
  ]);

  const paid = loadHelper("");
  clickLink(paid.listeners, BASE + "paid-kit", "cta/1099-paidkit-workbook");
  assert.deepEqual(paid.counts.map((item) => item.path), [
    "cta/1099-paidkit-workbook",
    "gumroad-click/qzkgfo",
    "click-workbook-kit"
  ]);

  const testVisit = loadHelper("?fmp_test=1");
  clickLink(testVisit.listeners, href, "cta/1099-result-workbook");
  assert.deepEqual(testVisit.counts.map((item) => item.path), [
    "TEST-EXCLUDE/cta/1099-result-workbook",
    "TEST-EXCLUDE/gumroad-click/qzkgfo",
    "TEST-EXCLUDE/click-workbook-kit"
  ]);
});

test("the bridge shows and hides with the answer, and each visible buy link has a can't line", async () => {
  const chromium = await importChromium();
  const browser = await chromium.launch(chromiumLaunchOptions());
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 1200 } });
      const errors = [];
      page.on("pageerror", (err) => errors.push(String(err)));
      await blockExternalOnPage(page);
      await page.goto(pathToFileURL(PAGE).href, { waitUntil: "load" });
      await page.evaluate(() => {
        document.addEventListener("click", (ev) => {
          const node = ev.target && ev.target.closest ? ev.target.closest("a") : null;
          if (!node) return;
          const href = node.getAttribute("href") || "";
          if (href.indexOf("gumroad.com") !== -1 || href.indexOf("x.com") !== -1 || href.indexOf("tiktok.com") !== -1) ev.preventDefault();
        }, true);
      });

      assert.equal(await page.locator("#result-bridge").isVisible(), false, String(width));
      assert.equal(await page.locator("#paid-kit-link").isVisible(), true, String(width));
      assert.equal(await page.locator("#paid-kit-cant").isVisible(), true, String(width));
      assert.equal(await page.locator("#paid-kit-cant").innerText(), PAID_CANT, String(width));

      for (const item of CASES) {
        await page.evaluate((input) => {
          ["purpose", "who", "method", "noncard"].forEach((name) => {
            const nodes = document.getElementsByName(name);
            for (let i = 0; i < nodes.length; i++) nodes[i].checked = nodes[i].value === input[name];
          });
        }, item.answers);
        await page.click("#go");
        const label = width + " " + item.key;
        assert.equal(await page.locator("#result-bridge").isVisible(), item.show, label);
        assert.equal(await page.locator("#paid-kit-link").isVisible(), true, label);
        assert.equal(await page.locator("#paid-kit-cant").isVisible(), true, label);
        const near = await page.evaluate(() => {
          function box(el) {
            const rect = el.getBoundingClientRect();
            return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right, width: rect.width };
          }
          const link = document.getElementById("paid-kit-link");
          const cant = document.getElementById("paid-kit-cant");
          const bridge = document.getElementById("result-bridge");
          const bridgeLink = document.getElementById("result-bridge-link");
          const bridgeCant = document.getElementById("result-bridge-cant");
          const card = document.getElementById("result-cta");
          const kids = [...card.children].map((el) => el.id || el.className.split(" ")[0]);
          const invite = kids.indexOf("next-step-invite");
          const follow = kids.indexOf("follow-bar");
          const thanks = kids.indexOf("thanks");
          const x = document.querySelector("#result-cta .follow-x");
          const tiktok = document.querySelector("#result-cta .follow-tiktok");
          return {
            paid: { link: box(link), cant: box(cant) },
            bridgeOpen: !bridge.hidden,
            bridge: bridge.hidden ? null : { link: box(bridgeLink), cant: box(bridgeCant), text: bridgeCant.textContent },
            order: invite < follow && follow < thanks && thanks === kids.length - 1,
            xNextToTiktok: !!(x && tiktok && x.previousElementSibling === tiktok),
            xText: x ? x.textContent : "",
            sw: document.documentElement.scrollWidth,
            cw: document.documentElement.clientWidth
          };
        });
        assert.equal(near.sw, near.cw, label + " " + JSON.stringify(near));
        assert.ok(near.paid.cant.bottom <= near.paid.link.top + 4, label);
        assert.ok(near.paid.link.top - near.paid.cant.bottom < 40, label);
        assert.ok(near.paid.link.right <= width + 1, label);
        assert.equal(near.order, true, label);
        assert.equal(near.xNextToTiktok, true, label);
        assert.equal(near.xText, X_LABEL, label);
        if (item.show) {
          assert.equal(near.bridgeOpen, true, label);
          assert.equal(await page.locator("#result-bridge-link").isVisible(), true, label);
          const bridgeText = (await page.locator("#result-bridge").innerText()).replace(/\n+/g, "\n");
          assert.equal(bridgeText, BRIDGE_COPY + "\nSee the $19 workbook\n" + BRIDGE_CANT, label);
          assert.equal(near.bridge.text, BRIDGE_CANT, label);
          assert.ok(near.bridge.link.bottom <= near.bridge.cant.top + 4, label);
          assert.ok(near.bridge.cant.top - near.bridge.link.bottom < 40, label);
          assert.ok(near.bridge.link.right <= width + 1, label);
          const href = await page.getAttribute("#result-bridge-link", "href");
          assert.equal(href, BASE + "result-bridge", label);
        } else {
          assert.equal(await page.locator("#result-bridge-link").isVisible(), false, label);
          assert.equal(await page.locator("#result-bridge-cant").isVisible(), false, label);
        }
      }
      assert.deepEqual(errors.filter((item) => item.indexOf("Failed to fetch") === -1), []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

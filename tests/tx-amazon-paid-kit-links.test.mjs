// Paid-kit links on the Texas forfeiture check and the Amazon 2027 fee check.
// Local browser loads use ?fmp_test=1. Gumroad and GoatCounter stay blocked.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const TX = "tools/tx-franchise-forfeiture-check/index.html";
const FEE = "tools/amazon-2027-fee-check/index.html";
const TX_COPY = "Separate federal task: if your business also files 1099s, the IRS uses IRIS from Jan 1, 2027. This paid 3-page printable PDF checklist covers switching to IRIS. It does not cover Texas franchise tax or reinstatement.";
const TX_LINK = "See the $9 FIRE to IRIS checklist";
const FEE_COPY = "For Amazon sellers that need to prepare a $1 million liability certificate for Amazon. This $19 kit is not a 2027 fee calculator.";
const FEE_LINK = "See the $19 Amazon insurance kit";

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function startServer() {
  const mime = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".webp": "image/webp"
  };
  const server = createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.normalize(path.join(ROOT, rel));
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
      res.writeHead(403);
      res.end("forbidden");
      return;
    }
    if (!existsSync(file)) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, { "content-type": mime[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, origin: `http://127.0.0.1:${server.address().port}` }));
  });
}

function gumroadUrl(href) {
  return new URL(href, "https://firstmoverprojects.com");
}

test("Texas and Amazon pages keep the required paid-kit markup in the initial HTML", () => {
  const tx = read(TX);
  const fee = read(FEE);
  assert.equal(tx.includes(TX_COPY), true);
  assert.equal((tx.match(new RegExp(TX_COPY.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) || []).length, 2);
  assert.equal(tx.includes("FIRE to IRIS Switch Checklist"), true);
  assert.equal(tx.includes('id="product-jsonld"'), false);
  assert.equal(/"@type":\s*"Product"/.test(tx), false);
  assert.equal((tx.match(new RegExp(TX_LINK.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) || []).length, 2);
  assert.equal(tx.includes('id="tx-iris-kit-top"'), true);
  assert.equal(tx.includes('id="tx-iris-kit-result"'), true);
  assert.equal(tx.includes('data-goatcounter-click="cta/tx-franchise-forfeiture-check-top"'), true);
  assert.equal(tx.includes('data-goatcounter-click="cta/tx-franchise-forfeiture-check-result"'), true);
  assert.equal(tx.includes('data-goatcounter-click="tx_kit_interest"'), true);
  assert.equal((tx.match(/data-goatcounter-click="tx_kit_interest"/g) || []).length, 2);
  assert.equal(/revival checklist|Texas kit|coming soon/i.test(tx), false);
  assert.equal(tx.includes("\u2014") || tx.includes("\u2013"), false);

  const txLinks = [...tx.matchAll(/<a\b[^>]*id="tx-iris-kit-(top|result)"[^>]*>/g)].map((match) => match[0]);
  assert.equal(txLinks.length, 2);
  for (const tag of txLinks) {
    const href = /href="([^"]+)"/.exec(tag)[1].replace(/&amp;/g, "&");
    const url = gumroadUrl(href);
    assert.equal(url.origin + url.pathname, "https://firstmoverprojects.gumroad.com/l/fire-to-iris-switch-checklist");
    assert.equal(url.searchParams.get("wanted"), "true");
    assert.equal(url.searchParams.get("utm_source"), "site");
    assert.equal(url.searchParams.get("utm_medium"), "site");
    assert.equal(url.searchParams.get("utm_campaign"), "tx-franchise-forfeiture-check");
    assert.equal(tag.includes('target="_blank"'), true, tag);
    assert.equal(tag.includes('rel="noopener"'), true, tag);
    assert.match(tag, /data-goatcounter-click="cta\//);
  }
  assert.equal(gumroadUrl(/id="tx-iris-kit-top"[^>]*href="([^"]+)"/.exec(tx)[1].replace(/&amp;/g, "&")).searchParams.get("utm_content"), "tx-forfeiture-top");
  assert.equal(gumroadUrl(/id="tx-iris-kit-result"[^>]*href="([^"]+)"/.exec(tx)[1].replace(/&amp;/g, "&")).searchParams.get("utm_content"), "tx-forfeiture-result");
  const resultAt = tx.indexOf('id="results"');
  const resultOfferAt = tx.indexOf('id="tx-iris-offer-result"');
  const sourcesAt = tx.indexOf('id="src-h"');
  assert.ok(resultAt > 0 && resultOfferAt > resultAt && sourcesAt > resultOfferAt);

  assert.equal(fee.includes(FEE_COPY), true);
  assert.equal(fee.includes(FEE_LINK), true);
  assert.equal(fee.includes('id="fee-kit-below"'), true);
  assert.equal(fee.includes('data-goatcounter-click="cta/amazon-2027-fee-check-below"'), true);
  const feeTag = /<a\b[^>]*id="fee-kit-below"[^>]*>/.exec(fee)[0];
  const feeHref = /href="([^"]+)"/.exec(feeTag)[1].replace(/&amp;/g, "&");
  const feeUrl = gumroadUrl(feeHref);
  assert.equal(feeUrl.origin + feeUrl.pathname, "https://firstmoverprojects.gumroad.com/l/amazon-1m-insurance-readiness-kit");
  assert.equal(feeUrl.searchParams.get("wanted"), "true");
  assert.equal(feeUrl.searchParams.get("utm_source"), "site");
  assert.equal(feeUrl.searchParams.get("utm_medium"), "site");
  assert.equal(feeUrl.searchParams.get("utm_campaign"), "amazon-2027-fee-check");
  assert.equal(feeUrl.searchParams.get("utm_content"), "amazon-fee-check-below");
  assert.equal(feeTag.includes('target="_blank"'), true);
  assert.equal(feeTag.includes('rel="noopener"'), true);
  const checkerAt = fee.indexOf('id="fee-form"');
  const offerAt = fee.indexOf('id="fee-kit-offer"');
  const resultsAt = fee.indexOf('id="results"');
  assert.ok(checkerAt > 0 && offerAt > checkerAt && resultsAt > offerAt);
  assert.match(fee, /id="result-bridge-link"[^>]*utm_content=result-bridge-yes/);
  assert.match(fee, /Separate insurance rule, updated November 2: has Amazon asked you for a \$1 million liability certificate\?/);
  assert.equal(fee.includes('id="bridge-yes-panel" hidden'), true);
});

test("initial load shows the paid-kit links, YouTube source carries through, and test clicks stay excluded", async () => {
  const { server, origin } = await startServer();
  const chromium = await importChromium();
  const browser = await chromium.launch(chromiumLaunchOptions());
  try {
    const context = await browser.newContext({ timezoneId: "America/Chicago", viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    const thirdParty = [];
    page.on("request", (req) => {
      const url = req.url();
      if (/gumroad\.com|goatcounter\.com|gc\.zgo\.at/i.test(url)) thirdParty.push(url);
    });
    await page.addInitScript(() => {
      window.__gc = [];
      window.goatcounter = {
        count(payload) {
          window.__gc.push({ path: payload && payload.path, title: payload && payload.title, event: payload && payload.event });
        }
      };
      document.addEventListener("click", (ev) => {
        const node = ev.target && ev.target.closest ? ev.target.closest("a") : null;
        if (!node) return;
        const href = node.getAttribute("href") || "";
        if (href.indexOf("gumroad.com") !== -1) ev.preventDefault();
      }, true);
      document.addEventListener("auxclick", (ev) => {
        const node = ev.target && ev.target.closest ? ev.target.closest("a") : null;
        if (!node) return;
        const href = node.getAttribute("href") || "";
        if (href.indexOf("gumroad.com") !== -1) ev.preventDefault();
      }, true);
    });
    await blockExternalOnPage(page, { allowUrlPrefix: origin });

    async function open(pathAndQuery) {
      await page.goto(origin + pathAndQuery, { waitUntil: "load" });
      await page.evaluate(() => {
        window.__gc = [];
        window.goatcounter = window.goatcounter || {};
        window.goatcounter.count = (payload) => {
          window.__gc.push({ path: payload && payload.path, title: payload && payload.title, event: payload && payload.event });
        };
      });
    }

    await open("/tools/tx-franchise-forfeiture-check/?fmp_test=1");
    assert.equal(await page.locator("#tx-iris-kit-top").isVisible(), true);
    assert.equal(await page.locator("#tx-iris-kit-result").isVisible(), true);
    assert.equal(await page.locator("#tx-iris-offer").innerText().then((text) => text.includes(TX_COPY)), true);
    assert.equal(await page.locator("#tx-iris-kit-top").innerText(), TX_LINK);
    assert.equal(await page.locator("#tx-go").isVisible(), true);
    assert.equal(await page.locator('a[data-goatcounter-click="tx_kit_interest"]').count(), 2);
    const txTop = gumroadUrl(await page.getAttribute("#tx-iris-kit-top", "href"));
    assert.equal(txTop.searchParams.get("utm_source"), "site");
    assert.equal(txTop.searchParams.get("wanted"), "true");

    await page.locator('input[name="sos"][value="no"]').check();
    await page.locator('input[name="revenue"][value="at-or-below"]').check();
    await page.locator('input[name="gap"][value="info"]').check();
    await page.locator('input[name="nonprofit"][value="no"]').check();
    await page.locator("#tx-go").click();
    assert.equal(await page.locator("#tx-headline").innerText(), "Make the franchise tax account current before January 29, 2027.");
    assert.match(await page.locator("#tx-points").innerText(), /the filing fee is \$75/);
    assert.equal(await page.locator("#tx-iris-kit-result").isVisible(), true);

    await page.locator("#tx-iris-kit-top").click();
    await page.locator("#tx-iris-kit-result").click({ button: "middle" });
    const txEvents = await page.evaluate(() => window.__gc.map((row) => row.path));
    assert.equal(txEvents.includes("TEST-EXCLUDE/cta/tx-franchise-forfeiture-check-top"), true, txEvents.join(","));
    assert.equal(txEvents.includes("TEST-EXCLUDE/cta/tx-franchise-forfeiture-check-result"), true, txEvents.join(","));
    assert.equal(txEvents.filter((item) => item === "TEST-EXCLUDE/gumroad-click/fire-to-iris-switch-checklist").length, 2, txEvents.join(","));
    assert.equal(txEvents.filter((item) => item === "TEST-EXCLUDE/click-fire-kit").length, 2, txEvents.join(","));
    assert.equal(txEvents.some((item) => item === "cta/tx-franchise-forfeiture-check-top"), false, txEvents.join(","));
    assert.equal(txEvents.some((item) => String(item).indexOf("TEST-EXCLUDE") === -1 && String(item).indexOf("gumroad-click") !== -1), false, txEvents.join(","));

    await open("/tools/tx-franchise-forfeiture-check/?fmp_test=1&utm_source=youtube");
    const txYoutubeTop = gumroadUrl(await page.getAttribute("#tx-iris-kit-top", "href"));
    const txYoutubeResult = gumroadUrl(await page.getAttribute("#tx-iris-kit-result", "href"));
    assert.equal(txYoutubeTop.searchParams.get("utm_source"), "youtube");
    assert.equal(txYoutubeResult.searchParams.get("utm_source"), "youtube");
    assert.equal(txYoutubeTop.searchParams.get("utm_campaign"), "tx-franchise-forfeiture-check");
    assert.equal(txYoutubeTop.searchParams.get("utm_content"), "tx-forfeiture-top");

    await page.evaluate(() => sessionStorage.removeItem("fmp_utm_source"));
    await open("/tools/amazon-2027-fee-check/?fmp_test=1");
    assert.equal(await page.locator("#fee-kit-below").isVisible(), true);
    assert.equal(await page.locator("#results").isHidden(), true);
    assert.equal(await page.locator("#result-bridge-link").isHidden(), true);
    assert.equal(await page.locator("#fee-kit-offer").innerText().then((text) => text.includes(FEE_COPY)), true);
    assert.equal(await page.locator("#fee-kit-below").innerText(), FEE_LINK);
    const feeHref = gumroadUrl(await page.getAttribute("#fee-kit-below", "href"));
    assert.equal(feeHref.searchParams.get("utm_source"), "site");
    assert.equal(feeHref.searchParams.get("utm_medium"), "site");
    assert.equal(feeHref.searchParams.get("utm_campaign"), "amazon-2027-fee-check");
    assert.equal(feeHref.searchParams.get("utm_content"), "amazon-fee-check-below");
    assert.equal(feeHref.searchParams.get("wanted"), "true");

    await page.locator("#fee-kit-below").click();
    const feeEvents = await page.evaluate(() => window.__gc.map((row) => row.path));
    assert.equal(feeEvents.includes("TEST-EXCLUDE/cta/amazon-2027-fee-check-below"), true, feeEvents.join(","));
    assert.equal(feeEvents.includes("TEST-EXCLUDE/gumroad-click/amazon-1m-insurance-readiness-kit"), true, feeEvents.join(","));
    assert.equal(feeEvents.includes("TEST-EXCLUDE/click-amazon-kit"), true, feeEvents.join(","));
    assert.equal(feeEvents.includes("cta/amazon-2027-fee-check-below"), false, feeEvents.join(","));

    await page.locator("#fba").check();
    await page.locator("#go").click();
    await page.locator("#results").waitFor({ state: "visible" });
    assert.equal(await page.locator("#result-bridge").isVisible(), true);
    assert.equal(await page.locator("#result-bridge-link").isHidden(), true);
    await page.locator("#bridge-yes").click();
    assert.equal(await page.locator("#result-bridge-link").isVisible(), true);
    assert.equal(await page.locator("#result-bridge-link").innerText(), "Get the $19 kit with broker email");
    const gated = gumroadUrl(await page.getAttribute("#result-bridge-link", "href"));
    assert.equal(gated.searchParams.get("utm_content"), "result-bridge-yes");
    assert.equal(gated.searchParams.get("utm_medium"), "checker_result");
    await page.locator("#bridge-unsure").click();
    assert.equal(await page.locator("#result-bridge-link").isHidden(), true);
    assert.equal(await page.locator("#fee-kit-below").isVisible(), true);

    await open("/tools/amazon-2027-fee-check/?fmp_test=1&utm_source=youtube");
    const feeYoutube = gumroadUrl(await page.getAttribute("#fee-kit-below", "href"));
    assert.equal(feeYoutube.searchParams.get("utm_source"), "youtube");
    assert.equal(feeYoutube.searchParams.get("utm_medium"), "site");
    assert.equal(feeYoutube.searchParams.get("utm_content"), "amazon-fee-check-below");

    await page.locator("#fba").check();
    await page.locator("#go").click();
    await page.locator("#bridge-yes").click();
    const gatedYoutube = gumroadUrl(await page.getAttribute("#result-bridge-link", "href"));
    assert.equal(gatedYoutube.searchParams.get("utm_source"), "youtube");

    assert.equal(page.url().startsWith(origin), true, page.url());
    assert.equal(thirdParty.every((url) => /goatcounter\.com|gc\.zgo\.at/i.test(url)), true, thirdParty.join(","));
    await page.close();
    await context.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

// Paid $9 FIRE to IRIS checklist links on the four IRIS/1099-NEC deadline pages.
// Local browser loads use ?fmp_test=1. Gumroad and GoatCounter stay blocked.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const COPY = "FIRE to IRIS Switch Checklist. Optional paid kit: 3-page printable PDF FIRE-to-IRIS switch checklist in a ZIP (instant download on Gumroad). IRS filing itself can be free.";
const LINK = "See the $9 FIRE to IRIS checklist";
const PAGES = [
  {
    rel: "deadlines/iris-tcc-application-how-long.html",
    route: "/deadlines/iris-tcc-application-how-long.html",
    campaign: "iris-tcc-application-how-long",
    content: "iris-tcc-offer",
    event: "cta/iris-tcc-application-how-long",
    free: "/tools/fire-to-iris-check/"
  },
  {
    rel: "deadlines/fire-to-iris-transition-checklist.html",
    route: "/deadlines/fire-to-iris-transition-checklist.html",
    campaign: "fire-to-iris-transition-checklist",
    content: "fire-iris-transition-offer",
    event: "cta/fire-to-iris-transition-checklist",
    free: "/tools/fire-to-iris-check/"
  },
  {
    rel: "deadlines/file-1099-nec-2027-iris.html",
    route: "/deadlines/file-1099-nec-2027-iris.html",
    campaign: "file-1099-nec-2027-iris",
    content: "file-1099-nec-offer",
    event: "cta/file-1099-nec-2027-iris",
    free: "/tools/fire-to-iris-check/"
  },
  {
    rel: "deadlines/iris-taxpayer-portal-1099-nec-self-filers.html",
    route: "/deadlines/iris-taxpayer-portal-1099-nec-self-filers.html",
    campaign: "iris-taxpayer-portal-1099-nec-self-filers",
    content: "iris-portal-offer",
    event: "cta/iris-taxpayer-portal-1099-nec-self-filers",
    free: "/tools/1099-nec-or-1099-k-check/"
  }
];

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

test("each IRIS deadline page keeps one tracked $9 checklist link and no Product JSON-LD", () => {
  const campaigns = new Set();
  const contents = new Set();
  for (const page of PAGES) {
    const html = read(page.rel);
    assert.equal(html.includes(COPY), true, page.rel);
    assert.equal((html.match(new RegExp(COPY.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) || []).length, 1, page.rel);
    assert.equal((html.match(new RegExp(LINK.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) || []).length, 1, page.rel);
    assert.equal(html.includes('id="product-jsonld"'), false, page.rel);
    assert.equal(/"@type":\s*"Product"/.test(html), false, page.rel);
    assert.equal(html.includes("\u2014") || html.includes("\u2013"), false, page.rel);
    assert.equal(html.includes(page.free), true, page.rel);
    const tags = [...html.matchAll(/<a\b[^>]*id="fire-kit-offer-link"[^>]*>/g)].map((match) => match[0]);
    assert.equal(tags.length, 1, page.rel);
    const tag = tags[0];
    const href = /href="([^"]+)"/.exec(tag)[1].replace(/&amp;/g, "&");
    const url = gumroadUrl(href);
    assert.equal(url.origin + url.pathname, "https://firstmoverprojects.gumroad.com/l/fire-to-iris-switch-checklist");
    assert.equal(url.searchParams.get("wanted"), "true");
    assert.equal(url.searchParams.get("utm_source"), "site");
    assert.equal(url.searchParams.get("utm_medium"), "site");
    assert.equal(url.searchParams.get("utm_campaign"), page.campaign);
    assert.equal(url.searchParams.get("utm_content"), page.content);
    assert.equal(tag.includes('target="_blank"'), true, tag);
    assert.equal(tag.includes('rel="noopener"'), true, tag);
    assert.equal(tag.includes('referrerpolicy="strict-origin-when-cross-origin"'), true, tag);
    assert.equal(tag.includes(`data-goatcounter-click="${page.event}"`), true, tag);
    campaigns.add(page.campaign);
    contents.add(page.content);
    const offerAt = html.indexOf('id="fire-kit-offer"');
    const faqAt = html.indexOf('id="faq-h"');
    const answerAt = html.search(/class="(?:answer-first|direct-answer)"/);
    assert.ok(answerAt !== -1 && offerAt > answerAt, page.rel);
    if (faqAt !== -1) assert.ok(offerAt < faqAt, page.rel);
    const gumroadAnchors = [...html.matchAll(/<a\b[^>]*href="https:\/\/firstmoverprojects\.gumroad\.com\/l\/fire-to-iris-switch-checklist[^"]*"/g)];
    assert.equal(gumroadAnchors.length, 1, page.rel);
  }
  assert.equal(campaigns.size, 4);
  assert.equal(contents.size, 4);
});

test("the paid links stay visible, carry incoming UTM source, and mark test clicks TEST-EXCLUDE", async () => {
  const { server, origin } = await startServer();
  const chromium = await importChromium();
  const browser = await chromium.launch(chromiumLaunchOptions());
  try {
    for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
      const context = await browser.newContext({ timezoneId: "America/Chicago", viewport });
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

      for (const spec of PAGES) {
        await page.goto(origin + spec.route, { waitUntil: "load" });
        await page.evaluate(() => sessionStorage.removeItem("fmp_utm_source"));
        await open(spec.route + "?fmp_test=1");
        const link = page.locator("#fire-kit-offer-link");
        assert.equal(await link.isVisible(), true, spec.rel + " " + viewport.width);
        assert.equal(await link.innerText(), LINK, spec.rel);
        assert.equal(await page.locator("#fire-kit-offer").innerText().then((text) => text.includes(COPY)), true, spec.rel);
        assert.equal(await page.locator("#fire-kit-offer").innerText().then((text) => text.includes("$9")), true, spec.rel);
        assert.equal(await page.locator(`a[href="${spec.free}"]`).count() > 0, true, spec.rel);
        const box = await link.boundingBox();
        assert.ok(box && box.height >= 44, spec.rel + " tap target");
        await link.focus();
        assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), "fire-kit-offer-link", spec.rel);
        const href = gumroadUrl(await page.getAttribute("#fire-kit-offer-link", "href"));
        assert.equal(href.searchParams.get("utm_source"), "site");
        assert.equal(href.searchParams.get("wanted"), "true");
        assert.equal(href.searchParams.get("utm_campaign"), spec.campaign);
        assert.equal(href.searchParams.get("utm_content"), spec.content);

        await link.click();
        const events = await page.evaluate(() => window.__gc.map((row) => row.path));
        assert.equal(events.includes("TEST-EXCLUDE/" + spec.event), true, spec.rel + " " + events.join(","));
        assert.equal(events.includes("TEST-EXCLUDE/gumroad-click/fire-to-iris-switch-checklist"), true, spec.rel + " " + events.join(","));
        assert.equal(events.includes("TEST-EXCLUDE/click-fire-kit"), true, spec.rel + " " + events.join(","));
        assert.equal(events.some((item) => item === spec.event), false, spec.rel + " " + events.join(","));
        assert.equal(events.some((item) => String(item).indexOf("TEST-EXCLUDE") === -1 && String(item).indexOf("gumroad-click") !== -1), false, spec.rel);

        await page.evaluate(() => sessionStorage.removeItem("fmp_utm_source"));
        await open(spec.route + "?fmp_test=1&utm_source=youtube");
        const youtube = gumroadUrl(await page.getAttribute("#fire-kit-offer-link", "href"));
        assert.equal(youtube.searchParams.get("utm_source"), "youtube", spec.rel);
        assert.equal(youtube.searchParams.get("utm_medium"), "site", spec.rel);
        assert.equal(youtube.searchParams.get("utm_campaign"), spec.campaign, spec.rel);
        assert.equal(youtube.searchParams.get("utm_content"), spec.content, spec.rel);
      }

      assert.equal(page.url().startsWith(origin), true, page.url());
      assert.equal(thirdParty.every((url) => /goatcounter\.com|gc\.zgo\.at/i.test(url)), true, thirdParty.join(","));
      await page.close();
      await context.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

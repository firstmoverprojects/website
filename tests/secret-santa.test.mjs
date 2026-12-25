// No-Email Secret Santa Draw (/tools/secret-santa/): derangement with exclusions,
// bounded solver, pass-the-device reveal, encoded #r= reveal links, XSS safety, disclosures.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium, isAllowedAnalyticsUrl } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const REL = "tools/secret-santa/index.html";
const HOUSE = "Thanks for your time. If this isn't right for you, please share it with someone it could help.";

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

let server;
let base;
let browser;
const externalHits = [];

before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    let file = decodeURIComponent(url.pathname);
    if (file.endsWith("/")) file += "index.html";
    try {
      const body = readFileSync(path.join(ROOT, file));
      const type = file.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream";
      res.writeHead(200, { "content-type": type });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + server.address().port;
  const chromium = await importChromium();
  browser = await chromium.launch(chromiumLaunchOptions());
});

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
});

async function openPage(url, viewport) {
  const context = await browser.newContext({ viewport: viewport || { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.route(/goatcounter\.com\/count|gc\.zgo\.at\/count\.js/, (route) => {
    const url = route.request().url();
    const script = /count\.js(?:$|\?)/.test(url);
    return route.fulfill({
      status: 200,
      contentType: script ? "application/javascript" : "text/plain",
      body: script ? "window.goatcounter=window.goatcounter||{count:function(){}};" : ""
    });
  });
  await blockExternalOnPage(page);
  const errors = [];
  const dialogs = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("dialog", async (d) => {
    dialogs.push(d.message());
    await d.dismiss();
  });
  page.on("request", (req) => {
    const u = req.url();
    if (/^https?:/i.test(u) && !u.startsWith(base) && !isAllowedAnalyticsUrl(u)) externalHits.push(u);
  });
  await page.goto(url || base + "/tools/secret-santa/", { waitUntil: "load" });
  return { context, page, errors, dialogs };
}

async function drawWith(page, names, pairs) {
  await page.fill("#names", names.join("\n"));
  for (const [a, b, mutual] of pairs || []) {
    await page.selectOption("#excl-a", a);
    await page.selectOption("#excl-b", b);
    if (mutual) await page.check("#excl-mutual");
    else await page.uncheck("#excl-mutual");
    await page.click("#excl-add");
  }
  await page.click("#draw");
}

test("page metadata, WebApplication JSON-LD, disclosures and house line are present", () => {
  const html = read(REL);
  assert.match(html, /<link rel="canonical" href="https:\/\/firstmoverprojects\.com\/tools\/secret-santa\/">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/firstmoverprojects\.com\/assets\/fmp-logo-460\.png">/);
  assert.match(html, /"@type": "WebApplication"/);
  assert.equal(html.includes("FAQPage"), false);
  assert.match(html, /content="index, follow"/);
  // Link-security disclosure: encoded (obfuscated), not encrypted.
  assert.ok(html.includes("encoded (obfuscated), not encrypted"));
  assert.ok(html.includes("Anyone who has a link, or who inspects it, can see that person's match"));
  assert.ok(html.includes("chat app or browser history may also keep the link"));
  // Privacy notice.
  assert.ok(html.includes("use first names or nicknames only"));
  assert.ok(html.includes("zero login, zero email and zero server storage"));
  assert.ok(html.includes("Everything runs in this browser"));
  assert.ok(html.includes(HOUSE));
  assert.equal(html.includes("\u2014") || html.includes("\u2013"), false, "no em or en dashes");
  assert.equal(new RegExp("da" + "nno|christ" + "ine", "i").test(html), false);
  assert.equal(/\.innerHTML|insertAdjacentHTML|document\.write|outerHTML/.test(html), false, "no unsafe HTML sinks");
  const surface = html
    .replace(/<script id="fmp-utm">[\s\S]*?<\/script>/g, "")
    .replace(/<script data-goatcounter="[\s\S]*?<\/script>\s*/g, "")
    .replace(/<script>\s*\(function \(\) \{[\s\S]*?function trackGumroadClick[\s\S]*?<\/script>\s*/g, "");
  assert.equal(/localStorage|sessionStorage|fetch\(|XMLHttpRequest|sendBeacon/.test(surface), false, "no storage or network calls");
  assert.match(html, /data-goatcounter="https:\/\/firstmoverprojects\.goatcounter\.com\/count"/);
  const markup = html.replace(/<script[\s\S]*?<\/script>/g, "");
  assert.equal(/href="https:\/\/firstmoverprojects\.gumroad\.com/i.test(markup), false, "no paid kit links");
  assert.equal(/kit/i.test(markup), false, "no kit pricing or buttons");
  const sitemap = read("sitemap.xml");
  const block = sitemap.split("<loc>https://firstmoverprojects.com/tools/secret-santa/</loc>")[1] || "";
  assert.equal(sitemap.split("tools/secret-santa/").length - 1, 1, "listed once in sitemap");
  assert.match(block.slice(0, 80), /<lastmod>2026-12-25<\/lastmod>/);
  const tools = read("tools/index.html");
  assert.ok(tools.includes('href="/tools/secret-santa/"'));
});

test("solver gives valid derangements that respect exclusions across many randomized runs", async () => {
  const { context, page, errors } = await openPage();
  const summary = await page.evaluate(() => {
    const S = window.SecretSanta;
    const cases = [
      { n: 3, ex: [] },
      { n: 4, ex: [[0, 1], [1, 0]] },
      { n: 5, ex: [[0, 1], [2, 3], [4, 0]] },
      { n: 6, ex: [[0, 1], [0, 2], [0, 3], [1, 0]] },
      { n: 8, ex: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0], [0, 4], [4, 0]] },
      { n: 12, ex: Array.from({ length: 12 }, (_, i) => [i, (i + 1) % 12]) },
      { n: 20, ex: Array.from({ length: 40 }, (_, i) => [i % 20, (i * 7 + 3) % 20]).filter((p) => p[0] !== p[1]) },
      { n: 60, ex: [] }
    ];
    let runs = 0;
    let bad = 0;
    const distinct = {};
    for (const c of cases) {
      const seen = new Set();
      for (let k = 0; k < 300; k++) {
        const r = S.solveDraw(c.n, c.ex);
        runs++;
        if (!r.ok || !S.isValidDraw(c.n, r.assignment, c.ex)) { bad++; continue; }
        for (let i = 0; i < c.n; i++) {
          if (r.assignment[i] === i) bad++;
          if (c.ex.some((p) => p[0] === i && p[1] === r.assignment[i])) bad++;
        }
        if (new Set(r.assignment).size !== c.n) bad++;
        seen.add(r.assignment.join(","));
      }
      distinct[c.n + ":" + c.ex.length] = seen.size;
    }
    return { runs, bad, distinct };
  });
  assert.equal(summary.bad, 0, JSON.stringify(summary));
  assert.ok(summary.runs >= 2400);
  // Randomized tie-breaking should produce more than one distinct draw.
  assert.ok(summary.distinct["5:3"] > 1, JSON.stringify(summary.distinct));
  assert.deepEqual(errors, []);
  await context.close();
});

test("impossible exclusions return a clear error quickly, and the step cap bounds the search", async () => {
  const { context, page, errors } = await openPage();
  const res = await page.evaluate(() => {
    const S = window.SecretSanta;
    const out = {};
    let t0 = performance.now();
    // A (0) cannot draw B or C, so A has nobody left.
    out.three = S.solveDraw(3, [[0, 1], [0, 2]]);
    out.threeMs = performance.now() - t0;
    t0 = performance.now();
    // Everyone is blocked from drawing person 3.
    out.nobody = S.solveDraw(5, [[0, 3], [1, 3], [2, 3], [4, 3]]);
    out.nobodyMs = performance.now() - t0;
    t0 = performance.now();
    out.capped = S.solveDraw(30, [], 5);
    out.cappedMs = performance.now() - t0;
    return out;
  });
  assert.equal(res.three.ok, false);
  assert.equal(res.three.reason, "impossible");
  assert.ok(res.threeMs < 1000, "three-person impossible case took " + res.threeMs + " ms");
  assert.equal(res.nobody.ok, false);
  assert.equal(res.nobody.reason, "impossible");
  assert.ok(res.nobodyMs < 1000);
  assert.equal(res.capped.ok, false);
  assert.equal(res.capped.reason, "limit");
  assert.ok(res.cappedMs < 1000);

  await drawWith(page, ["Ann", "Ben", "Cy"], [["Ann", "Ben"], ["Ann", "Cy"]]);
  assert.equal(await page.isVisible("#draw-error"), true);
  assert.match(await page.textContent("#draw-error"), /No valid draw is possible/);
  assert.equal(await page.isVisible("#results"), false);
  assert.deepEqual(errors, []);
  await context.close();
});

test("fewer than 3 names and duplicate names show clear errors", async () => {
  const { context, page } = await openPage();
  await page.fill("#names", "Ann\nBen");
  await page.click("#draw");
  assert.match(await page.textContent("#draw-error"), /at least 3 names/);
  await page.fill("#names", "Ann\nBen\n ann \nCy");
  await page.click("#draw");
  assert.match(await page.textContent("#draw-error"), /duplicate name/);
  assert.equal(await page.isVisible("#results"), false);
  await context.close();
});

test("pass-the-device reveal: tap name, confirm, reveal match, hide", async () => {
  const { context, page, errors } = await openPage(undefined, { width: 390, height: 844 });
  const names = ["Ann", "Ben", "Cy", "Dee"];
  await page.fill("#note", "About $20 each");
  await drawWith(page, names, [["Ann", "Ben", true]]);
  assert.equal(await page.isVisible("#results"), true);
  assert.equal(await page.locator("#name-buttons button").count(), 4);
  assert.equal(await page.isVisible("#confirm-box"), false);

  // Work out the draw from the reveal links so the pass-the-device result can be checked.
  const links = await page.$$eval("#links-list .linkbox", (nodes) => nodes.map((n) => [n.getAttribute("data-link-for"), n.textContent]));
  const match = {};
  for (const [giver, url] of links) {
    const code = url.split("#r=")[1];
    const json = JSON.parse(Buffer.from(code.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    assert.equal(json.t, giver);
    match[giver] = json.m;
  }
  assert.equal(Object.keys(match).length, 4);
  assert.equal(new Set(Object.values(match)).size, 4);
  for (const g of names) assert.notEqual(match[g], g);
  assert.notEqual(match.Ann, "Ben");
  assert.notEqual(match.Ben, "Ann");

  for (const g of names) {
    await page.locator("#name-buttons button", { hasText: g }).first().click();
    assert.equal(await page.isVisible("#confirm-box"), true);
    assert.equal((await page.textContent("#confirm-text")).trim(), "Are you " + g + "?");
    assert.equal(await page.isVisible("#reveal-box"), false);
    await page.click("#confirm-yes");
    assert.equal(await page.isVisible("#confirm-box"), false);
    assert.equal(await page.isVisible("#reveal-box"), true);
    assert.equal((await page.textContent("#reveal-match")).trim(), match[g]);
    assert.match(await page.textContent("#reveal-note"), /About \$20 each/);
    await page.click("#reveal-hide");
    assert.equal(await page.isVisible("#reveal-box"), false);
    assert.equal(await page.textContent("#reveal-match"), "");
  }
  assert.match(await page.textContent("#pass-status"), /4 of 4/);

  // "No, go back" returns to the list without revealing.
  await page.locator("#name-buttons button").first().click();
  await page.click("#confirm-no");
  assert.equal(await page.isVisible("#confirm-box"), false);
  assert.equal(await page.isVisible("#reveal-box"), false);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.equal(overflow, false, "no horizontal overflow at 390px");
  assert.deepEqual(errors, []);
  await context.close();
});

test("#r= reveal links are generated per person and decode in the browser", async () => {
  const { context, page, errors } = await openPage();
  const names = ["Zo\u00eb", "\u674e \u96f7", "Sam", "Pat"];
  await page.fill("#note", "Party on Dec 24");
  await drawWith(page, names, []);
  const buttons = page.locator("#links-list button", { hasText: "Copy link" });
  assert.equal(await buttons.count(), 4);
  const links = await page.$$eval("#links-list .linkbox", (nodes) => nodes.map((n) => [n.getAttribute("data-link-for"), n.textContent]));
  for (const [giver, url] of links) {
    assert.ok(url.startsWith(base + "/tools/secret-santa/#r="), url);
    const code = url.split("#r=")[1];
    assert.match(code, /^[A-Za-z0-9_-]+$/);
    const p2 = await context.newPage();
    await blockExternalOnPage(p2);
    await p2.goto(url, { waitUntil: "load" });
    assert.equal(await p2.isVisible("#link-view"), true);
    assert.equal(await p2.isVisible("#setup-view"), false);
    assert.equal(await p2.isVisible("#link-result"), false, "match hidden until Reveal my match");
    assert.ok((await p2.textContent("#link-greeting")).includes("Hi " + giver));
    await p2.click("#link-reveal");
    assert.equal(await p2.isVisible("#link-result"), true);
    const got = (await p2.textContent("#link-match")).trim();
    assert.ok(names.includes(got), got);
    assert.notEqual(got, giver);
    assert.match(await p2.textContent("#link-note"), /Party on Dec 24/);
    assert.equal(await p2.getAttribute("#link-new", "href"), "/tools/secret-santa/");
    assert.ok((await p2.textContent("#link-security-2")).includes("not encrypted"));
    await p2.close();
  }
  // Copy link button works or falls back without errors.
  await buttons.first().click();
  await page.waitForTimeout(200);

  // Broken link shows a clear error.
  const p3 = await context.newPage();
  await blockExternalOnPage(p3);
  await p3.goto(base + "/tools/secret-santa/#r=not-valid-json", { waitUntil: "load" });
  assert.equal(await p3.isVisible("#link-error"), true);
  assert.match(await p3.textContent("#link-error"), /not valid/);
  assert.equal(await p3.isVisible("#link-reveal"), false);
  await p3.close();
  assert.deepEqual(errors, []);
  await context.close();
});

test("XSS payloads in a participant name and in a #r= hash render as plain text only", async () => {
  const payload = '<img src=x onerror="window.__xss=1">';
  const payload2 = "<svg onload=window.__xss=2>";
  const { context, page, errors, dialogs } = await openPage();
  await drawWith(page, [payload, payload2, "Sam", "Pat"], []);
  assert.equal(await page.isVisible("#results"), true);
  assert.equal(await page.locator("#name-buttons img, #name-buttons svg, #links-list img, #links-list svg, #excl-a img").count(), 0);
  const labels = await page.$$eval("#name-buttons button", (nodes) => nodes.map((n) => n.textContent));
  assert.ok(labels.includes(payload), JSON.stringify(labels));
  assert.ok(labels.includes(payload2));
  await page.locator("#name-buttons button", { hasText: payload }).first().click();
  assert.equal((await page.textContent("#confirm-text")).trim(), "Are you " + payload + "?");
  assert.equal(await page.locator("#confirm-box img").count(), 0);
  assert.equal(await page.evaluate(() => window.__xss), undefined);

  // Hash payload crafted by hand.
  const code = Buffer.from(JSON.stringify({ v: 1, t: payload, m: payload2, n: "<iframe src=javascript:alert(1)>" }), "utf8")
    .toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const p2 = await context.newPage();
  await blockExternalOnPage(p2);
  const p2dialogs = [];
  p2.on("dialog", async (d) => { p2dialogs.push(d.message()); await d.dismiss(); });
  await p2.goto(base + "/tools/secret-santa/#r=" + code, { waitUntil: "load" });
  assert.ok((await p2.textContent("#link-greeting")).includes(payload));
  await p2.click("#link-reveal");
  assert.equal((await p2.textContent("#link-match")).trim(), payload2);
  assert.equal(await p2.locator("#link-view img, #link-view svg, #link-view iframe").count(), 0);
  assert.equal(await p2.evaluate(() => window.__xss), undefined);
  assert.deepEqual(p2dialogs, []);
  assert.deepEqual(dialogs, []);
  assert.deepEqual(errors, []);
  await context.close();
});

test("required disclosures are visible and the page makes no external requests", async () => {
  const { context, page } = await openPage();
  assert.equal(await page.isVisible("#privacy-notice"), true);
  await drawWith(page, ["Ann", "Ben", "Cy"], []);
  assert.equal(await page.isVisible("#link-security"), true);
  const body = await page.textContent("body");
  assert.ok(body.includes(HOUSE));
  assert.deepEqual(externalHits, []);
  await context.close();
});

// ---------- Competitor match + beat upgrades and targeted Risk guardrails ----------

function decodeLink(url) {
  const code = url.split("#r=")[1];
  return JSON.parse(Buffer.from(code.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
}

async function linksByGiver(page) {
  const links = await page.$$eval("#links-list .linkbox", (nodes) => nodes.map((n) => [n.getAttribute("data-link-for"), n.textContent]));
  const match = {};
  for (const [giver, url] of links) {
    const json = decodeLink(url);
    assert.equal(json.t, giver);
    match[giver] = { m: json.m, n: json.n || "", url };
  }
  return match;
}

test("avoid two-person swaps: option is respected across randomized runs and stays bounded", async () => {
  const { context, page, errors } = await openPage();
  const summary = await page.evaluate(() => {
    const S = window.SecretSanta;
    let bad = 0;
    let runs = 0;
    let swapsSeenWithoutOption = 0;
    for (const n of [3, 4, 5, 6, 9, 15]) {
      for (let k = 0; k < 300; k++) {
        const r = S.solveDraw(n, [], undefined, { avoidSwaps: true });
        runs++;
        if (!r.ok || !S.isValidDraw(n, r.assignment, [], { avoidSwaps: true })) { bad++; continue; }
        for (let i = 0; i < n; i++) if (r.assignment[r.assignment[i]] === i) bad++;
        const p = S.solveDraw(n, [], undefined, { avoidSwaps: false });
        if (p.ok && p.assignment.some((j, i) => p.assignment[j] === i)) swapsSeenWithoutOption++;
      }
    }
    // Two pairs forced to swap: impossible with the option, possible without it.
    const forced = S.solveDraw(4, [[0, 2], [0, 3], [1, 2], [1, 3]], undefined, { avoidSwaps: true });
    const forcedPlain = S.solveDraw(4, [[0, 2], [0, 3], [1, 2], [1, 3]], undefined, { avoidSwaps: false });
    const t0 = performance.now();
    const capped = S.solveDraw(30, [], 5, { avoidSwaps: true });
    return { bad, runs, swapsSeenWithoutOption, forced, forcedPlain, capped, cappedMs: performance.now() - t0 };
  });
  assert.equal(summary.bad, 0, JSON.stringify(summary));
  assert.ok(summary.runs >= 1800);
  assert.ok(summary.swapsSeenWithoutOption > 0, "without the option, swaps can occur");
  assert.equal(summary.forced.ok, false);
  assert.equal(summary.forcedPlain.ok, true);
  assert.equal(summary.capped.ok, false);
  assert.ok(summary.cappedMs < 1000);
  assert.deepEqual(errors, []);
  await context.close();
});

test("avoid two-person swaps option in the UI gives a draw with no swaps", async () => {
  const { context, page, errors } = await openPage();
  const names = ["Ann", "Ben", "Cy", "Dee", "Eli", "Fay"];
  for (let k = 0; k < 8; k++) {
    await page.fill("#names", names.join("\n"));
    await page.check("#avoid-swaps");
    await page.click("#draw");
    assert.equal(await page.isVisible("#results"), true);
    const match = await linksByGiver(page);
    for (const g of names) {
      assert.notEqual(match[g].m, g);
      assert.notEqual(match[match[g].m].m, g, "swap found: " + g);
    }
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("pre-draw rule check flags impossible setups before drawing and suggests a fix", async () => {
  const { context, page, errors } = await openPage();
  await page.fill("#names", "Ann\nBen\nCy");
  await page.waitForTimeout(50);
  assert.equal(await page.isVisible("#rule-check"), true);
  assert.match(await page.textContent("#rule-check"), /a valid draw is possible/);
  assert.match(await page.getAttribute("#rule-check", "class"), /\bok\b/);

  // Ann cannot draw Ben or Cy: flagged live, before Draw names is pressed.
  await drawWithAddOnly(page, [["Ann", "Ben"], ["Ann", "Cy"]]);
  assert.match(await page.getAttribute("#rule-check", "class"), /\berr\b/);
  const txt = await page.textContent("#rule-check");
  assert.match(txt, /cannot be drawn/);
  assert.match(txt, /Ann cannot draw anyone/);
  assert.match(txt, /Fix: remove a cannot-draw pair/);
  assert.equal(await page.isVisible("#results"), false);

  await page.click("#draw");
  assert.equal(await page.isVisible("#draw-error"), true);
  assert.match(await page.textContent("#draw-error"), /No valid draw is possible/);
  assert.match(await page.textContent("#draw-error"), /Fix:/);

  // Removing a pair clears the flag.
  await page.locator("#excl-list button", { hasText: "Remove" }).first().click();
  assert.match(await page.textContent("#rule-check"), /a valid draw is possible/);

  // Nobody can draw Cy.
  await page.locator("#excl-list button", { hasText: "Remove" }).first().click();
  await drawWithAddOnly(page, [["Ann", "Cy"], ["Ben", "Cy"]]);
  assert.match(await page.textContent("#rule-check"), /Nobody can draw Cy/);

  // Avoid-swaps makes a forced setup impossible; the fix hint names the option.
  await page.fill("#names", "Ann\nBen\nCy\nDee");
  while (await page.locator("#excl-list button", { hasText: "Remove" }).count()) {
    await page.locator("#excl-list button", { hasText: "Remove" }).first().click();
  }
  await drawWithAddOnly(page, [["Ann", "Cy"], ["Ann", "Dee"], ["Ben", "Cy"], ["Ben", "Dee"]]);
  assert.match(await page.textContent("#rule-check"), /a valid draw is possible/);
  await page.check("#avoid-swaps");
  assert.match(await page.textContent("#rule-check"), /Avoid two-person swaps/);
  assert.match(await page.textContent("#rule-check"), /Fix: turn off/);
  await page.uncheck("#avoid-swaps");
  assert.match(await page.textContent("#rule-check"), /a valid draw is possible/);
  assert.deepEqual(errors, []);
  await context.close();
});

async function drawWithAddOnly(page, pairs) {
  for (const [a, b, mutual] of pairs) {
    await page.selectOption("#excl-a", a);
    await page.selectOption("#excl-b", b);
    if (mutual) await page.check("#excl-mutual");
    else await page.uncheck("#excl-mutual");
    await page.click("#excl-add");
  }
}

test("one draw feeds pass-the-device, reveal links and printable slips; organizer view hides matches by default", async () => {
  const { context, page, errors } = await openPage(undefined, { width: 390, height: 844 });
  const names = ["Ann", "Ben", "Cy", "Dee"];
  await page.fill("#note", "About $20 each");
  await drawWith(page, names, []);
  const match = await linksByGiver(page);

  // Organizer view hidden by default; results text shows no pairings.
  assert.equal(await page.isVisible("#organizer-list"), false);
  assert.equal(await page.getAttribute("#organizer-toggle", "aria-expanded"), "false");
  const resultsText = await page.innerText("#results");
  for (const g of names) assert.equal(resultsText.includes(g + " buys a gift for"), false);
  const preview = await page.textContent("#slips-preview");
  for (const g of names) assert.ok(preview.includes("For: " + g));
  assert.equal(await page.locator("#slips-preview .slip").count(), 4);
  for (const g of names) assert.equal(preview.includes("buying a gift for: " + match[g].m), false, "slip preview hides matches");

  // Printable slips carry the same draw, plus the note, and print CSS shows only slips.
  const slips = await page.$$eval("#print-slips .slip", (nodes) => nodes.map((n) => n.textContent));
  assert.equal(slips.length, 4);
  for (const g of names) {
    const slip = slips.find((t) => t.startsWith("Secret Santa slip for " + g));
    assert.ok(slip, g);
    assert.ok(slip.includes(g + ", you are buying a gift for: " + match[g].m), slip);
    assert.ok(slip.includes("Exchange note: About $20 each"));
  }
  const html = read(REL);
  assert.match(html, /@media print\{/);
  assert.match(html, /body\.print-slips main > \*:not\(#print-slips\)\{display:none !important\}/);
  await page.evaluate(() => { window.print = () => { window.__printed = document.body.classList.contains("print-slips") && !document.getElementById("print-slips").hidden; }; });
  await page.click("#print-slips-btn");
  assert.equal(await page.evaluate(() => window.__printed), true);
  assert.equal(await page.evaluate(() => document.body.classList.contains("print-slips")), false);
  assert.equal(await page.locator("#print-slips").isVisible(), false);

  // Pass-the-device uses the same draw.
  for (const g of names) {
    await page.locator("#name-buttons button", { hasText: g }).first().click();
    await page.click("#confirm-yes");
    assert.equal((await page.textContent("#reveal-match")).trim(), match[g].m);
    assert.match(await page.textContent("#reveal-note"), /About \$20 each/);
    await page.click("#reveal-hide");
  }

  // Copy all links lists every person's link from the same draw.
  const all = (await page.inputValue("#all-links")).split("\n");
  assert.equal(all.length, 4);
  for (const line of all) {
    const g = line.split(": ")[0];
    assert.equal(line.slice(g.length + 2), match[g].url);
  }

  // Organizer toggle shows and hides the pairings.
  await page.click("#organizer-toggle");
  assert.equal(await page.isVisible("#organizer-list"), true);
  const org = await page.textContent("#organizer-list");
  for (const g of names) assert.ok(org.includes(g + " buys a gift for " + match[g].m));
  await page.click("#organizer-toggle");
  assert.equal(await page.isVisible("#organizer-list"), false);
  assert.deepEqual(errors, []);
  await context.close();
});

test("copy all links has the encoded-not-encrypted warning and group chat warning directly above it", async () => {
  const { context, page } = await openPage();
  await drawWith(page, ["Ann", "Ben", "Cy"], []);
  const order = await page.evaluate(() => {
    const warn = document.getElementById("link-security-all");
    const area = document.getElementById("all-links");
    const heading = document.getElementById("all-links-h");
    return {
      warnBeforeArea: !!(warn.compareDocumentPosition(area) & Node.DOCUMENT_POSITION_FOLLOWING),
      headingBeforeWarn: !!(heading.compareDocumentPosition(warn) & Node.DOCUMENT_POSITION_FOLLOWING),
      between: (() => {
        let n = warn.nextElementSibling;
        const ids = [];
        while (n && n !== area) { ids.push(n.id || n.tagName); n = n.nextElementSibling; }
        return ids;
      })()
    };
  });
  assert.equal(order.headingBeforeWarn, true);
  assert.equal(order.warnBeforeArea, true);
  assert.deepEqual(order.between, ["LABEL"], "only the field label sits between the warning and the list");
  assert.equal(await page.isVisible("#link-security-all"), true);
  const warn = await page.textContent("#link-security-all");
  assert.ok(warn.includes("encoded (obfuscated), not encrypted"));
  assert.ok(warn.includes("Do not paste the full list of links into a group chat"));
  await context.close();
});

test("per-person Share uses navigator.share with only that person's link, falls back to copy, and ignores AbortError", async () => {
  const { context, page, errors } = await openPage();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await drawWith(page, ["Ann", "Ben", "Cy"], []);
  const match = await linksByGiver(page);
  const shareButtons = page.locator("#links-list button", { hasText: "Share" });
  assert.equal(await shareButtons.count(), 3);
  // There is no share button for the full list.
  assert.equal(await page.locator("#copy-all").textContent(), "Copy all links");
  assert.equal(await page.locator("button", { hasText: /share all/i }).count(), 0);

  await page.evaluate(() => {
    window.__shared = [];
    Object.defineProperty(navigator, "share", { configurable: true, value: (data) => { window.__shared.push(data); return Promise.resolve(); } });
  });
  const annIndex = await page.$$eval("#links-list li", (lis) => lis.findIndex((li) => li.querySelector("strong").textContent === "Ann"));
  await shareButtons.nth(annIndex).click();
  await page.waitForTimeout(100);
  const shared = await page.evaluate(() => window.__shared);
  assert.equal(shared.length, 1);
  assert.equal(shared[0].url, match.Ann.url);
  const blob = JSON.stringify(shared[0]);
  for (const g of ["Ben", "Cy"]) assert.equal(blob.includes(match[g].url), false, "share must not include another person's link");
  assert.equal((blob.match(/#r=/g) || []).length, 1, "exactly one link shared");

  // AbortError is silent.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: () => Promise.reject(Object.assign(new Error("cancel"), { name: "AbortError" })) });
  });
  const status = page.locator("#links-list li").nth(annIndex).locator("[role=status]");
  await shareButtons.nth(annIndex).click();
  await page.waitForTimeout(150);
  assert.equal((await status.textContent()).trim(), "");

  // Other share failure falls back to copy.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: () => Promise.reject(Object.assign(new Error("nope"), { name: "NotAllowedError" })) });
  });
  await shareButtons.nth(annIndex).click();
  await page.waitForTimeout(200);
  assert.match(await status.textContent(), /copied|Select the link/i);

  // No navigator.share: copy fallback.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
  });
  await shareButtons.nth(annIndex).click();
  await page.waitForTimeout(200);
  assert.match(await status.textContent(), /copied|Select the link/i);
  assert.deepEqual(errors, []);
  await context.close();
});

test("reveal link view shows the budget or note on the reveal screen", async () => {
  const { context, page } = await openPage();
  await page.fill("#note", "Budget $25");
  await drawWith(page, ["Ann", "Ben", "Cy"], []);
  const match = await linksByGiver(page);
  const p2 = await context.newPage();
  await blockExternalOnPage(p2);
  await p2.goto(match.Ann.url, { waitUntil: "load" });
  assert.equal(await p2.isVisible("#link-note"), false);
  await p2.click("#link-reveal");
  assert.equal(await p2.isVisible("#link-note"), true);
  assert.match(await p2.textContent("#link-note"), /Budget \$25/);
  await context.close();
});

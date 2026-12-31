// Share-this-result link on the 1099-NEC or 1099-K check.
// Answers live in the URL hash only. The query string is left alone.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { test } from "node:test";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const REL = "tools/1099-nec-or-1099-k-check/index.html";
const html = readFileSync(path.join(ROOT, REL), "utf8");
const HASH = "#a=purpose:business,who:contractor,method:noncard,noncard:least";
const HELPER = "Send it to your bookkeeper. The link holds only your answers to these questions, nothing else.";
const BUTTON = "Copy a link to this result";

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

function radioValues(name) {
  const re = new RegExp(`<input type="radio" name="${name}" value="([^"]+)">`, "g");
  return [...html.matchAll(re)].map((match) => match[1]);
}

function startServer() {
  return new Promise((resolve) => {
    const srv = createServer((req, res) => {
      let rel = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
      if (rel.endsWith("/")) rel += "index.html";
      rel = rel.replace(/^\/+/, "");
      if (!rel || rel.includes("..")) {
        res.writeHead(400);
        return res.end("bad");
      }
      const file = path.join(ROOT, rel);
      if (!file.startsWith(ROOT + path.sep) || !existsSync(file)) {
        res.writeHead(404);
        return res.end("nf");
      }
      const ext = path.extname(file);
      const types = {
        ".html": "text/html; charset=utf-8",
        ".png": "image/png",
        ".ico": "image/x-icon",
        ".svg": "image/svg+xml",
        ".webp": "image/webp"
      };
      res.writeHead(200, {
        "content-type": types[ext] || "application/octet-stream",
        "cache-control": "no-store"
      });
      res.end(readFileSync(file));
    });
    srv.listen(0, "127.0.0.1", () => resolve({ srv, origin: `http://127.0.0.1:${srv.address().port}` }));
  });
}

const api = loadApi();

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

test("the share hash writes only whitelisted radio answers, in field order", () => {
  assert.deepEqual(radioValues("purpose"), ["business", "personal", "unsure"]);
  assert.deepEqual(radioValues("who"), ["contractor", "attorney", "employee", "corporation", "unsure"]);
  assert.deepEqual(radioValues("method"), ["noncard", "card", "mixed", "unsure"]);
  assert.deepEqual(radioValues("noncard"), ["under", "least", "none", "unsure"]);
  assert.equal(
    api.hashFromAnswers({ purpose: "business", who: "contractor", method: "noncard", noncard: "least" }),
    HASH
  );
  assert.equal(api.hashFromAnswers({ purpose: "personal", method: "card" }), "#a=purpose:personal,method:card");
  assert.equal(api.hashFromAnswers({}), "");
  assert.equal(
    api.hashFromAnswers({
      purpose: "business",
      who: "hacker",
      method: "noncard",
      noncard: "least",
      email: "owner@example.com",
      name: "Pat",
      amount: "2000"
    }),
    "#a=purpose:business,method:noncard,noncard:least"
  );
});

test("the share hash reader drops unknown keys and values and ignores other fragments", () => {
  assert.deepEqual(plain(api.answersFromHash(HASH)), {
    purpose: "business",
    who: "contractor",
    method: "noncard",
    noncard: "least"
  });
  assert.deepEqual(plain(api.answersFromHash("#a=who:hacker")), {});
  assert.deepEqual(plain(api.answersFromHash("#a=who:hacker,purpose:business,email:owner@example.com,amount:2000")), {
    purpose: "business"
  });
  assert.deepEqual(plain(api.answersFromHash("#a=purpose:business,purpose:personal")), { purpose: "business" });
  assert.equal(api.answersFromHash("#signup"), null);
  assert.equal(api.answersFromHash(""), null);
  assert.deepEqual(plain(api.answersFromHash("#a=")), {});
});

test("share and shared-open events use the page's test-visit prefix and no other route", () => {
  assert.equal(api.shareEventPath("share/1099-nec-check", ""), "share/1099-nec-check");
  assert.equal(api.shareEventPath("share/1099-nec-check", "?utm_source=newsletter"), "share/1099-nec-check");
  assert.equal(api.shareEventPath("share/1099-nec-check", "?fmp_test=12"), "share/1099-nec-check");
  assert.equal(api.shareEventPath("share/1099-nec-check", "?fmp_test=1"), "TEST-EXCLUDE/share/1099-nec-check");
  assert.equal(
    api.shareEventPath("share/1099-nec-check", "?utm_campaign=kit&fmp_test=1"),
    "TEST-EXCLUDE/share/1099-nec-check"
  );
  assert.equal(
    api.shareEventPath("shared-open/1099-nec-check", "?utm_source=fmp_test_exclude"),
    "TEST-EXCLUDE/shared-open/1099-nec-check"
  );
  assert.equal(
    api.shareEventPath("shared-open/1099-nec-check", "?utm_source=fmp_test_exclude&utm_medium=email"),
    "TEST-EXCLUDE/shared-open/1099-nec-check"
  );
  assert.equal(api.shareEventPath("share/1099-nec-check", "").startsWith("cta/"), false);
  assert.equal(api.shareEventPath("shared-open/1099-nec-check", "").includes("gumroad-click"), false);
  assert.equal(api.shareEventPath("share/1099-nec-check", "").includes("signup/"), false);
});

test("the copy control sits after the workbook link and the reminder form does not touch the hash", () => {
  const cardStart = html.indexOf('id="result-cta"');
  const signupAt = html.indexOf('id="signup"', cardStart);
  const card = html.slice(cardStart, signupAt);
  const bridgeAt = card.indexOf('id="result-bridge"');
  const copyAt = card.indexOf('id="copy-result"');
  const disclaimerAt = card.indexOf('class="disclaimer"');
  const thanksAt = card.lastIndexOf('class="thanks"');
  assert.ok(bridgeAt !== -1 && bridgeAt < copyAt && copyAt < disclaimerAt && disclaimerAt < thanksAt);
  assert.equal(card.includes(">" + BUTTON + "</button>"), true);
  assert.equal(card.includes(HELPER), true);
  const block = card.slice(copyAt, disclaimerAt);
  assert.equal(block.includes("data-goatcounter-click"), false);
  assert.equal(block.includes("EMAIL"), false);
  assert.equal(block.includes("location.search"), false);
  const reminderAt = html.indexOf('id="deadline-reminder-events"');
  const reminder = html.slice(reminderAt, html.indexOf("</script>", reminderAt));
  assert.equal(reminder.includes("location.hash"), false);
  assert.equal(reminder.includes("replaceState"), false);
  const checkerAt = html.indexOf("var SHARE_FIELDS");
  const checker = html.slice(checkerAt, html.indexOf("window.FMP_1099", checkerAt));
  assert.equal(checker.includes("reminder-email"), false);
  assert.equal(checker.includes('name="EMAIL"'), false);
  assert.equal(checker.includes("history.replaceState"), true);
});

test("a copied hash restores the same result, rejects an unknown value, and leaves the query string alone", async () => {
  const { srv, origin } = await startServer();
  const chromium = await importChromium();
  const browser = await chromium.launch(chromiumLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addInitScript(() => {
      window.__shareEvents = [];
      window.goatcounter = {
        count(payload) {
          window.__shareEvents.push({
            path: payload && payload.path,
            title: payload && payload.title,
            event: !!(payload && payload.event)
          });
        }
      };
    });
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (err) => errors.push(String(err)));
    await blockExternalOnPage(page);
    await page.goto(origin + "/tools/1099-nec-or-1099-k-check/?utm_source=newsletter", { waitUntil: "load" });

    assert.equal(await page.locator("#results").isVisible(), false);
    assert.equal(await page.locator("#copy-result-link").isVisible(), false);
    await page.locator('input[name="purpose"][value="business"]').check();
    await page.locator('input[name="who"][value="contractor"]').check();
    await page.locator('input[name="method"][value="noncard"]').check();
    await page.locator('input[name="noncard"][value="least"]').check();
    await page.locator("#go").click();
    await page.locator("#reminder-email").fill("owner@example.com");
    await page.locator("#go").click();

    const shown = await page.evaluate(() => ({
      hash: location.hash,
      search: location.search,
      href: location.href,
      headline: document.getElementById("result-problem").textContent,
      button: document.getElementById("copy-result-link").textContent,
      help: document.getElementById("copy-result-help").textContent,
      email: document.getElementById("reminder-email").value,
      source: document.querySelector('#deadline-reminder-form input[name="SIGNUP_SOURCE"]').value,
      bridgeHref: document.getElementById("result-bridge-link").getAttribute("href"),
      kids: [...document.getElementById("result-cta").children].map((el) => el.id || el.className.split(" ")[0])
    }));
    assert.equal(shown.hash, HASH);
    assert.equal(shown.search, "?utm_source=newsletter");
    assert.equal(shown.href.includes("owner@example.com"), false);
    assert.equal(shown.href.includes("purpose="), false);
    assert.equal(shown.headline, "1099-NEC is likely yours to file");
    assert.equal(shown.button, BUTTON);
    assert.equal(shown.help, HELPER);
    assert.equal(shown.email, "owner@example.com");
    assert.equal(shown.source, "1099-nec-or-1099-k");
    assert.equal(shown.bridgeHref.includes("wanted=true"), true);
    assert.equal(shown.bridgeHref.includes("utm_content=result-bridge"), true);
    assert.equal(shown.kids[shown.kids.length - 1], "thanks");
    assert.ok(shown.kids.indexOf("result-bridge") < shown.kids.indexOf("copy-result"));
    const bridgeBottom = await page.locator("#result-bridge").boundingBox();
    const copyTop = await page.locator("#copy-result-link").boundingBox();
    assert.ok(bridgeBottom && copyTop && copyTop.y >= bridgeBottom.y + bridgeBottom.height - 1);

    await page.evaluate(() => {
      window.__copied = [];
      const clip = navigator.clipboard;
      const orig = clip.writeText.bind(clip);
      clip.writeText = (text) => {
        window.__copied.push(text);
        return orig(text);
      };
    });
    await page.locator("#copy-result-link").click();
    const copied = await page.evaluate(() => window.__copied.slice());
    assert.deepEqual(copied, [shown.href]);
    const eventsAfterCopy = await page.evaluate(() => window.__shareEvents.map((item) => item.path));
    assert.deepEqual(eventsAfterCopy, ["share/1099-nec-check"]);
    assert.equal(await page.evaluate(() => location.search), "?utm_source=newsletter");
    assert.equal(await page.evaluate(() => location.hash), HASH);

    const again = await context.newPage();
    const againErrors = [];
    again.on("pageerror", (err) => againErrors.push(String(err)));
    await blockExternalOnPage(again);
    await again.goto(shown.href, { waitUntil: "load" });
    const restored = await again.evaluate(() => {
      function value(name) {
        const nodes = document.getElementsByName(name);
        for (let i = 0; i < nodes.length; i++) if (nodes[i].checked) return nodes[i].value;
        return "";
      }
      return {
        hash: location.hash,
        search: location.search,
        headline: document.getElementById("result-problem").textContent,
        hidden: document.getElementById("results").hidden,
        purpose: value("purpose"),
        who: value("who"),
        method: value("method"),
        noncard: value("noncard"),
        email: document.getElementById("reminder-email").value,
        source: document.querySelector('#deadline-reminder-form input[name="SIGNUP_SOURCE"]').value,
        events: window.__shareEvents.map((item) => item.path),
        button: document.getElementById("copy-result-link").textContent
      };
    });
    assert.equal(restored.hidden, false);
    assert.equal(restored.hash, HASH);
    assert.equal(restored.search, "?utm_source=newsletter");
    assert.equal(restored.headline, "1099-NEC is likely yours to file");
    assert.equal(restored.purpose, "business");
    assert.equal(restored.who, "contractor");
    assert.equal(restored.method, "noncard");
    assert.equal(restored.noncard, "least");
    assert.equal(restored.email, "");
    assert.equal(restored.source, "1099-nec-or-1099-k");
    assert.equal(restored.button, BUTTON);
    assert.deepEqual(restored.events, ["shared-open/1099-nec-check"]);
    assert.deepEqual(againErrors, []);

    const bad = await context.newPage();
    const badErrors = [];
    bad.on("pageerror", (err) => badErrors.push(String(err)));
    await blockExternalOnPage(bad);
    await bad.goto(origin + "/tools/1099-nec-or-1099-k-check/?utm_source=newsletter#a=who:hacker", { waitUntil: "load" });
    const ignored = await bad.evaluate(() => {
      function anyChecked() {
        const nodes = document.querySelectorAll('#questions input[type="radio"]');
        for (let i = 0; i < nodes.length; i++) if (nodes[i].checked) return true;
        return false;
      }
      return {
        hash: location.hash,
        search: location.search,
        hidden: document.getElementById("results").hidden,
        checked: anyChecked(),
        events: window.__shareEvents.map((item) => item.path)
      };
    });
    assert.equal(ignored.hash, "#a=who:hacker");
    assert.equal(ignored.search, "?utm_source=newsletter");
    assert.equal(ignored.hidden, true);
    assert.equal(ignored.checked, false);
    assert.deepEqual(ignored.events, []);
    assert.deepEqual(badErrors, []);

    const mixed = await context.newPage();
    await blockExternalOnPage(mixed);
    await mixed.goto(
      origin + "/tools/1099-nec-or-1099-k-check/?utm_source=newsletter#a=who:hacker,purpose:personal,email:owner@example.com",
      { waitUntil: "load" }
    );
    const partial = await mixed.evaluate(() => ({
      hash: location.hash,
      search: location.search,
      headline: document.getElementById("result-problem").textContent,
      email: document.getElementById("reminder-email").value
    }));
    assert.equal(partial.search, "?utm_source=newsletter");
    assert.equal(partial.hash, "#a=purpose:personal");
    assert.equal(partial.headline, "This check needs a clearer answer before it can pick one result.");
    assert.equal(partial.email, "");

    const testVisit = await context.newPage();
    await blockExternalOnPage(testVisit);
    await testVisit.goto(origin + "/tools/1099-nec-or-1099-k-check/?fmp_test=1" + HASH, { waitUntil: "load" });
    await testVisit.evaluate(() => {
      const gc = window.goatcounter && typeof window.goatcounter === "object" ? window.goatcounter : {};
      gc.count = (payload) => {
        window.__shareEvents.push({
          path: payload && payload.path,
          title: payload && payload.title,
          event: !!(payload && payload.event)
        });
      };
      window.goatcounter = gc;
    });
    await testVisit.locator("#copy-result-link").click();
    const testEvents = await testVisit.evaluate(() => window.__shareEvents.map((item) => item.path));
    assert.deepEqual(testEvents, [
      "TEST-EXCLUDE/shared-open/1099-nec-check",
      "TEST-EXCLUDE/share/1099-nec-check"
    ]);
    assert.equal(await testVisit.evaluate(() => location.search), "?fmp_test=1");

    const exclude = await context.newPage();
    await blockExternalOnPage(exclude);
    await exclude.goto(
      origin + "/tools/1099-nec-or-1099-k-check/?utm_source=fmp_test_exclude" + HASH,
      { waitUntil: "load" }
    );
    const excludeEvents = await exclude.evaluate(() => window.__shareEvents.map((item) => item.path));
    assert.deepEqual(excludeEvents, ["TEST-EXCLUDE/shared-open/1099-nec-check"]);

    const embed = await context.newPage();
    await blockExternalOnPage(embed);
    await embed.goto(origin + "/tools/1099-nec-or-1099-k-check/?embed=1" + HASH, { waitUntil: "load" });
    const embedState = await embed.evaluate(() => ({
      embed: document.documentElement.classList.contains("fmp-embed"),
      nav: getComputedStyle(document.querySelector(".site-nav")).display,
      button: document.getElementById("copy-result-link").textContent,
      search: location.search,
      hash: location.hash,
      events: window.__shareEvents.map((item) => item.path)
    }));
    assert.equal(embedState.embed, true);
    assert.equal(embedState.nav, "none");
    assert.equal(embedState.button, BUTTON);
    assert.equal(embedState.search, "?embed=1");
    assert.equal(embedState.hash, HASH);
    assert.deepEqual(embedState.events, ["shared-open/1099-nec-check"]);

    const late = await context.newPage();
    await late.addInitScript(() => {
      window.goatcounter = {};
      window.__shareEvents = [];
      setTimeout(() => {
        window.goatcounter.count = (payload) => {
          window.__shareEvents.push(payload && payload.path);
        };
      }, 300);
    });
    await blockExternalOnPage(late);
    await late.goto(origin + "/tools/1099-nec-or-1099-k-check/" + HASH, { waitUntil: "load" });
    await late.waitForFunction(() => window.__shareEvents.includes("shared-open/1099-nec-check"));
    assert.deepEqual(await late.evaluate(() => window.__shareEvents), ["shared-open/1099-nec-check"]);
    assert.equal(await late.evaluate(() => location.search), "");

    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error("clipboard blocked"));
    });
    await page.locator("#copy-result-link").click();
    const fallback = await page.evaluate(() => ({
      hidden: document.getElementById("copy-result-status").hidden,
      text: document.getElementById("copy-result-status").textContent,
      href: location.href,
      search: location.search
    }));
    assert.equal(fallback.hidden, false);
    assert.equal(fallback.text, fallback.href);
    assert.equal(fallback.search, "?utm_source=newsletter");

    await page.setViewportSize({ width: 390, height: 844 });
    const box = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth
    }));
    assert.equal(box.sw, box.cw, JSON.stringify(box));
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    srv.close();
  }
});

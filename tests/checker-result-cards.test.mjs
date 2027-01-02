// Headless check that each in-scope deadline checker finishes and shows one priced kit button.
// Install once if playwright-core is not on the module path:
//   npm install --prefix /tmp/issue07-pw playwright-core
//   PLAYWRIGHT_CORE=/tmp/issue07-pw/node_modules/playwright-core/index.mjs node --test tests/checker-result-cards.test.mjs
import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

let browser;
before(async () => {
  const chromium = await importChromium();
  browser = await chromium.launch(chromiumLaunchOptions());
});

after(async () => {
  if (browser) await browser.close();
});

function toolNetwork(urls) {
  return urls.filter((url) => !/^https:\/\/(?:gc\.zgo\.at|firstmoverprojects\.goatcounter\.com)(?:[/?#]|$)/.test(url));
}

const BEFORE_CUTOFF = "2026-11-19T19:59:59.000Z";
const AFTER_CUTOFF = "2026-11-19T20:05:00.000Z";

async function open(rel, when) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await blockExternalOnPage(page);
  if (when) {
    await page.clock.install({ time: new Date(when) });
    await page.clock.setFixedTime(new Date(when));
  }
  const errors = [];
  const nets = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("request", (req) => {
    if (/^https?:/i.test(req.url())) nets.push(req.url());
  });
  await page.goto(pathToFileURL(path.join(ROOT, rel)).href, { waitUntil: "load" });
  return { page, errors, nets };
}

async function assertReminder(page, eventPath, rel, heading, buttonText) {
  const label = heading || "Get a reminder before this deadline";
  const submitLabel = buttonText || label;
  assert.equal(await page.locator("#results .deadline-reminder").isVisible(), true, rel);
  assert.equal(await page.locator("#result-cta #deadline-reminder-form").count(), 0, rel);
  assert.equal(await page.innerText("#deadline-reminder-h"), label, rel);
  assert.equal(eventPath.startsWith("/"), false, rel);
  assert.equal(await page.getAttribute(".deadline-reminder", "aria-labelledby"), "deadline-reminder-h", rel);
  assert.equal(await page.getAttribute("#reminder-email", "aria-describedby"), "reminder-note", rel);
  if (await page.locator("#kit-result").count()) {
    const kitClick = await page.getAttribute("#kit-result", "data-goatcounter-click");
    assert.equal(typeof kitClick === "string" && kitClick.startsWith("cta/"), true, rel);
  }
  const colors = await page.evaluate(() => {
    const heading = document.querySelector("#deadline-reminder-h");
    const button = document.querySelector("#deadline-reminder-form button");
    const email = document.getElementById("reminder-email");
    const label = document.querySelector('label[for="reminder-email"]');
    return {
      heading: getComputedStyle(heading).color,
      box: getComputedStyle(heading.closest(".deadline-reminder")).backgroundColor,
      btnBg: getComputedStyle(button).backgroundColor,
      btnColor: getComputedStyle(button).color,
      btnH: button.getBoundingClientRect().height,
      label: label ? label.textContent : "",
      button: button.textContent,
      required: email.required,
      type: email.type
    };
  });
  assert.equal(colors.heading, "rgb(12, 74, 110)", rel);
  assert.equal(colors.button, submitLabel, rel);
  assert.equal(colors.box, "rgb(240, 249, 255)", rel);
  assert.equal(colors.btnBg, "rgb(12, 74, 110)", rel);
  assert.equal(colors.btnColor, "rgb(255, 255, 255)", rel);
  assert.ok(colors.btnH >= 48, rel + " reminder button " + colors.btnH);
  assert.equal(colors.label, "Email address", rel);
  assert.equal(colors.required, true, rel);
  assert.equal(colors.type, "email", rel);
  if (await page.locator("#kit-result").isVisible()) {
    const kitBox = await page.locator("#kit-result").boundingBox();
    const formBox = await page.locator("#deadline-reminder-form").boundingBox();
    assert.ok(kitBox && formBox && kitBox.y + kitBox.height <= formBox.y + 1, rel);
  }
  const counts = await page.evaluate((path) => {
    const form = document.getElementById("deadline-reminder-form");
    form.addEventListener("submit", (ev) => ev.preventDefault(), true);
    const seen = [];
    window.goatcounter = window.goatcounter || {};
    window.goatcounter.count = (payload) => { seen.push(payload); };
    form.requestSubmit();
    const blocked = seen.slice();
    document.getElementById("reminder-email").value = "lead-test@example.com";
    document.getElementById("reminder-opt-in").checked = true;
    form.requestSubmit();
    return { blocked, sent: seen.slice(blocked.length), event: form.getAttribute("data-goatcounter-submit"), path };
  }, eventPath);
  assert.deepEqual(counts.blocked, [], rel);
  assert.equal(counts.event, eventPath, rel);
  assert.deepEqual(counts.sent, [{
    path: eventPath,
    title: "Deadline reminder signup: " + eventPath.slice("signup/".length),
    event: true
  }], rel);
}

async function assertNoHScroll(page) {
  const box = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth
  }));
  assert.equal(box.sw, box.cw, JSON.stringify(box));
}

test("Etsy, FIRE, and Amazon checkers show one tagged kit button", async () => {
  const cases = [
    {
      rel: "tools/etsy-photo-audit-check/index.html",
      click: "#example",
      problem: /mockup|computer picture/i,
      deadline: /Oct 22, 2026/,
      button: "Get my photo-fix checklist (PDF + CSV in a ZIP)",
      slug: "/l/lnfgc",
      campaign: "etsy-photo-audit-check",
      resultContent: "etsy-photo-result-mockup",
      stepMatch: /unedited photo of the real item/,
      skipWeeklyEmail: true,
      thanks: true,
      contrast: true,
      reminder: "signup/etsy-photo-audit-check",
      reminderHeading: "Get the free weekly deadline email"
    },
    {
      rel: "tools/fire-to-iris-check/index.html",
      click: "#example",
      problem: /You still need a separate IRIS Application for TCC\. FIRE filing ended Nov 19, 2026 at 3 p\.m\. ET\./,
      deadline: /Nov 19, 2026 at 3 p\.m\. Eastern was the last day to file information returns through FIRE/,
      button: "Get the $9 checklist (PDF in a ZIP)",
      slug: "/l/fire-to-iris-switch-checklist",
      campaign: "fire-to-iris-check",
      resultContent: "fire-result-need-tcc",
      reminder: "signup/fire-to-iris-check",
      when: AFTER_CUTOFF,
      closedKit: true,
      reminderHeading: "The FIRE deadline has passed. Get the weekly email for the next deadline",
      reminderButton: "Get the weekly deadline email"
    },
    {
      rel: "tools/fire-to-iris-check/index.html",
      click: "#example",
      problem: /You still need a separate IRIS Application for TCC\. FIRE filing ended Nov 19, 2026 at 3 p\.m\. ET\./,
      deadline: /Nov 19, 2026 at 3 p\.m\. Eastern was the last day to file information returns through FIRE/,
      button: "Get the $9 checklist (PDF in a ZIP)",
      slug: "/l/fire-to-iris-switch-checklist",
      campaign: "fire-to-iris-check",
      resultContent: "fire-result-need-tcc",
      reminder: "signup/fire-to-iris-check",
      when: BEFORE_CUTOFF
    },
    {
      rel: "tools/amazon-coi-check/index.html",
      click: "#sample",
      problem: /to fix/,
      deadline: /Nov 2, 2026/,
      button: "Get the $19 kit with broker email",
      before: async (page) => {
        await page.locator('input[name="q1"][value="yes"]').check();
      },
      slug: "/l/amazon-1m-insurance-readiness-kit",
      campaign: "amazon-coi-check",
      resultContent: "amazon-coi-result-fix",
      nameStep: /insured name|legal business name/i,
      skipWeeklyEmail: true,
      reminder: "signup/amazon-coi-check"
    }
  ];
  for (const item of cases) {
    const { page, errors, nets } = await open(item.rel, item.when);
    if (item.before) await item.before(page);
    await page.click(item.click);
    assert.equal(await page.locator("#results").isVisible(), true, item.rel);
    assert.equal(await page.locator("#result-cta").isVisible(), true, item.rel);
    if (item.rel === "tools/fire-to-iris-check/index.html") {
      // Dec 19, 2026 buyer-path fix: one static $9 top CTA is back on the FIRE check.
      // Jan 2, 2027 result kit step: the hidden #result-kit-cta link is a second $9 kit link in the DOM;
      // the #example result (self-file, no IRIS TCC) shows it, so two kit links are visible.
      assert.equal(await page.locator("a[href*='fire-to-iris-switch-checklist']").count(), 2, item.rel);
      assert.equal(await page.locator("a[href*='gumroad.com']:visible").count(), 2, item.rel);
      assert.equal(await page.locator("#kit-top").isVisible(), true, item.rel);
      assert.equal(await page.locator("#results a[href*='gumroad.com']").count(), 1, item.rel);
      assert.equal(await page.locator("#result-kit-cta").isVisible(), true, item.rel);
      assert.match(await page.innerText("#result-problem"), item.problem, item.rel);
      assert.match(await page.innerText("#result-deadline"), item.deadline, item.rel);
      const steps = await page.locator("#next-steps li").count();
      assert.ok(steps >= 2 && steps <= 3, item.rel + " steps " + steps);
      assert.match(await page.innerText("#result-cta"), /free weekly deadline email/);
      if (item.reminder) await assertReminder(page, item.reminder, item.rel, item.reminderHeading, item.reminderButton);
      assert.deepEqual(errors, [], item.rel);
      assert.deepEqual(toolNetwork(nets), [], item.rel);
      await assertNoHScroll(page);
      await page.setViewportSize({ width: 1280, height: 900 });
      await assertNoHScroll(page);
      await page.close();
      continue;
    }
    assert.equal(await page.locator("#result-cta a.btn").count(), 1, item.rel);
    assert.equal(await page.locator("#kit-result").isVisible(), item.closedKit !== true, item.rel);
    if (item.closedKit) {
      assert.equal(await page.locator("a[href*='gumroad.com']:visible").count(), 0, item.rel);
      const answer = await page.locator("#aeo-answer").innerText();
      assert.match(answer, /FIRE filing ended Nov 19, 2026 at 3 p\.m\. ET\./, item.rel);
      assert.match(answer, /IRIS/, item.rel);
      assert.equal(await page.evaluate(() => window.FMP_FIRE_KIT_KEEP_SELLING), false, item.rel);
    }
    assert.match(await page.innerText("#result-problem"), item.problem, item.rel);
    assert.match(await page.innerText("#result-deadline"), item.deadline, item.rel);
    assert.equal(await page.innerText("#kit-result"), item.button, item.rel);
    const resultHref = await page.getAttribute("#kit-result", "href");
    const footerHref = await page.getAttribute("#paid-link", "href");
    for (const href of [resultHref, footerHref]) {
      const url = new URL(href);
      assert.equal(url.pathname.endsWith(item.slug), true, href);
      assert.equal(url.searchParams.get("utm_source"), "site", href);
      assert.equal(
        url.searchParams.get("utm_medium"),
        item.rel === "tools/fire-to-iris-check/index.html" ? "site" : "offer_page",
        href
      );
      assert.equal(url.searchParams.get("wanted"), "true", href);
      assert.equal(url.searchParams.get("utm_campaign"), item.campaign, href);
    }
    assert.equal(new URL(resultHref).searchParams.get("utm_content"), item.resultContent || "result-card");
    assert.equal(new URL(footerHref).searchParams.get("utm_content"), "footer");
    if (item.resultContent) {
      const bridgeLinks = await page.locator("#results #result-bridge-link").count();
      assert.equal(await page.locator("#results a[href*='gumroad.com']").count(), 1 + bridgeLinks, item.rel);
      assert.match(await page.innerText("#result-cta"), /General guidance, not legal, tax or IT advice/);
      const steps = await page.locator("#next-steps li").count();
      assert.ok(steps >= 2 && steps <= 3, item.rel + " steps " + steps);
      if (item.nameStep) assert.match(await page.innerText("#next-steps"), item.nameStep, item.rel);
      if (item.stepMatch) assert.match(await page.innerText("#next-steps"), item.stepMatch, item.rel);
    }
    if (item.thanks) {
      const cardText = await page.innerText("#result-cta");
      assert.match(cardText, /Thanks for your time\. If this isn't right for you, please share it with someone it could help\./);
      const kitTop = await page.locator("#kit-result").boundingBox();
      const thanksTop = await page.locator("#result-cta .thanks").boundingBox();
      assert.ok(kitTop && thanksTop && kitTop.y < thanksTop.y, item.rel);
    }
    if (item.contrast) {
      const colors = await page.evaluate(() => {
        const card = document.querySelector("#result-cta");
        const heading = document.querySelector("#result-problem");
        const btn = document.querySelector("#kit-result");
        return {
          bg: getComputedStyle(card).backgroundColor,
          text: getComputedStyle(heading).color,
          thanks: getComputedStyle(document.querySelector("#result-cta .thanks")).color,
          btnBg: getComputedStyle(btn).backgroundColor,
          btnColor: getComputedStyle(btn).color,
          btnH: btn.getBoundingClientRect().height
        };
      });
      assert.equal(colors.bg, "rgb(255, 255, 255)", item.rel);
      assert.equal(colors.text, "rgb(7, 27, 49)", item.rel);
      assert.equal(colors.thanks, "rgb(7, 27, 49)", item.rel);
      assert.equal(colors.btnBg, "rgb(0, 85, 255)", item.rel);
      assert.equal(colors.btnColor, "rgb(255, 255, 255)", item.rel);
      assert.ok(colors.btnH >= 44, item.rel + " button " + colors.btnH);
    }
    if (item.skipWeeklyEmail) {
      assert.equal(/free weekly deadline email/.test(await page.innerText("#result-cta")), false, item.rel);
      assert.equal(await page.locator("#results .follow-bar, #results .kit-conv-box, #results .email-cap-box, #results .btn-buy-now").count(), 0, item.rel);
    } else {
      assert.match(await page.innerText("#result-cta"), /free weekly deadline email/);
    }
    if (item.reminder) await assertReminder(page, item.reminder, item.rel, item.reminderHeading, item.reminderButton);
    assert.deepEqual(errors, [], item.rel);
    assert.deepEqual(toolNetwork(nets), [], item.rel);
    await assertNoHScroll(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await assertNoHScroll(page);
    await page.close();
  }
});

test("EU product ID checker shows one result, the November 1 rule, and the reminder signup", async () => {
  const { page, errors, nets } = await open("tools/eu-product-id-check/index.html");
  assert.match(await page.locator("#what").innerText(), /^This is a free checker that tells you /);
  const targets = await page.evaluate(() => {
    return ["#go", "#example", "#clear"].map((sel) => {
      const el = document.querySelector(sel);
      const box = el.getBoundingClientRect();
      return { sel, h: box.height, w: box.width };
    });
  });
  for (const target of targets) {
    assert.ok(target.h >= 48, target.sel + " height " + target.h);
    assert.ok(target.w >= 44, target.sel + " width " + target.w);
  }

  await page.click("#example");
  assert.equal(await page.locator("#results").isVisible(), true);
  await assertReminder(page, "signup/eu-product-id-check", "tools/eu-product-id-check/index.html");
  assert.equal(await page.locator("#result-cta").isVisible(), true);
  assert.equal(await page.locator("#result-cta a").count(), 1);
  assert.deepEqual(await page.locator("#result-cta a").evaluateAll((els) => els.map((el) => el.getAttribute("href"))), ["/tools/etsy-photo-audit-check/"]);
  assert.equal(await page.locator("#kit-result, #paid-link, a[href*='fetwsm'], a[href*='gumroad.com']").count(), 0);
  assert.equal(await page.locator("#results .follow-bar, #results .kit-conv-box, #results .email-cap-box, #results .btn-buy-now").count(), 0);
  assert.match(await page.innerText("#result-problem"), /4 of 6 rows need a fix\. Product identifiers have been mandatory since November 1, 2026/);
  assert.match(await page.innerText("#result-deadline"), /November 1, 2026/);
  assert.match(await page.innerText("#result-deadline"), /EUR 150/);
  assert.match(await page.innerText("#next-steps"), /Y081/);
  assert.equal(await page.locator("#next-steps li").count(), 3);
  const cardText = await page.innerText("#result-cta");
  assert.equal(cardText.includes("$29"), false);
  assert.match(cardText, /Thanks for your time\. If this isn't right for you, please share it with someone it could help\./);
  assert.match(cardText, /General guidance, not legal, tax or IT advice/);
  assert.match(await page.innerText("footer"), /Not affiliated with or endorsed by the European Commission/);
  const colors = await page.evaluate(() => {
    return {
      bg: getComputedStyle(document.querySelector("#result-cta")).backgroundColor,
      text: getComputedStyle(document.querySelector("#result-problem")).color,
      thanks: getComputedStyle(document.querySelector("#result-cta .thanks")).color
    };
  });
  assert.equal(colors.bg, "rgb(255, 255, 255)");
  assert.equal(colors.text, "rgb(7, 27, 49)");
  assert.equal(colors.thanks, "rgb(7, 27, 49)");
  assert.deepEqual(errors, []);
  assert.deepEqual(toolNetwork(nets), []);
  await assertNoHScroll(page);

  await page.fill("#inp", "FAKE-MUG-BLUE,NOT-A-REAL-MFR-200,4006381333931");
  await page.click("#go");
  assert.match(await page.innerText("#result-problem"), /No problems found in these checks/);
  assert.match(await page.innerText("#result-problem"), /November 1, 2026/);
  assert.equal(await page.locator("#result-cta a").count(), 1);
  assert.deepEqual(await page.locator("#result-cta a").evaluateAll((els) => els.map((el) => el.getAttribute("href"))), ["/tools/etsy-photo-audit-check/"]);

  await page.fill("#inp", "");
  await page.click("#go");
  assert.match(await page.innerText("#result-problem"), /No rows were checked/);
  await page.click("#clear");
  assert.equal(await page.locator("#results").isVisible(), false);

  await page.setViewportSize({ width: 1280, height: 900 });
  await assertNoHScroll(page);
  await page.close();
});

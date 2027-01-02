// Subscription Dodge: static safety checks, a 390x844 mobile fit, and a full play loop in Chromium.
// Browser checks load the game with ?qa=1, which exposes a QA hook.
import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { startServer } from "./e2e/harness.mjs";
import { chromiumLaunchOptions, importChromium } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PAGE = "games/subscription-dodge/index.html";
const HOUSE = "Thanks for your time. If this isn't right for you, please share it with someone it could help.";
const SERVICES = ["BingeLlama Plus", "MysteryTurnip Box", "GherkinCloud Max", "RutabagaFit VIP", "PuddingFax Pro", "YodelStream Ultra", "KazooVault Gold", "BanjoNotes Club"];
const REAL_BRANDS = [
  "Netflix", "Spotify", "Hulu", "Disney", "Amazon", "Apple", "YouTube", "Peloton", "Adobe", "Dropbox",
  "iCloud", "HBO", "Paramount", "Audible", "Microsoft", "Google", "Xbox", "PlayStation", "Nintendo",
  "SiriusXM", "DoorDash", "Uber", "HelloFresh", "Peacock", "Crunchyroll", "Evernote", "Notion", "Strava",
  "Calm", "Headspace", "Duolingo", "LinkedIn", "Tinder", "Patreon", "Substack", "Canva", "Grammarly"
];

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

let browser;
let origin;
let server;

before(async () => {
  const started = await startServer();
  server = started.server;
  origin = started.origin;
  const chromium = await importChromium();
  browser = await chromium.launch(chromiumLaunchOptions());
});

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
});

async function open(suffix, opts = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, ...opts });
  const page = await context.newPage();
  const errors = [];
  const external = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("request", (req) => {
    const url = req.url();
    if (url.startsWith(origin) || url.startsWith("data:") || url.startsWith("blob:")) return;
    external.push(url);
  });
  const response = await page.goto(origin + "/games/subscription-dodge/" + suffix, { waitUntil: "load" });
  assert.equal(response.status(), 200);
  return { context, page, errors, external };
}

function notable(errors) {
  return errors.filter((line) => !/favicon/i.test(line));
}

test("Subscription Dodge page is static, safe, and uses only made-up service names", () => {
  const html = read(PAGE);
  for (const name of SERVICES) assert.ok(html.includes(JSON.stringify(name)), name);
  const copy = html.replace(/<style>[\s\S]*?<\/style>/, "");
  for (const brand of REAL_BRANDS) {
    assert.equal(new RegExp("\\b" + brand + "\\b", "i").test(copy), false, "real brand: " + brand);
  }
  for (const bad of ["inner" + "HTML", "outer" + "HTML", "insertAdjacent" + "HTML", "document." + "write", "eval(", "new Function"]) {
    assert.equal(html.includes(bad), false, bad);
  }
  const utmAt = html.indexOf('<script id="fmp-utm">');
  assert.ok(utmAt !== -1, "site-wide fmp-utm pass-through is present");
  assert.equal(html.split('id="fmp-utm"').length - 1, 1);
  const game = html.slice(0, utmAt);
  assert.equal(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|goatcounter|gumroad|sessionStorage|document\.cookie/i.test(game), false);
  assert.equal(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|https?:/.test(html.slice(utmAt)), false);
  assert.equal(/<script[^>]+src=/i.test(html), false, "no external or extra scripts");
  assert.equal(/[\u2013\u2014]/.test(html), false, "no en or em dashes");
  assert.equal(new RegExp(["dan", "no"].join("") + "|" + ["chris", "tine"].join(""), "i").test(html), false, "no personal names");
  assert.equal(html.includes("FAQ" + "Page"), false);
  assert.equal(/card number|routing|social security|\bSSN\b|<input|<form/i.test(html), false);
  assert.equal(/\$9(?![\d.])|buy now|checkout|add to cart/i.test(html), false, "no paid kit pricing");
  assert.ok(html.includes("A fictional parody game. Fake dollars only, no real charges."));
  assert.ok(html.includes("Not affiliated with or endorsed by any real subscription service."));
  assert.ok(html.includes('href="/tools/trial-cancel-tracker/"'));
  assert.ok(html.includes(">Track real trials with our free Trial Cancel Tracker</a>"));
  assert.ok(html.includes(HOUSE));
  assert.ok(html.includes('<link rel="canonical" href="https://firstmoverprojects.com/games/subscription-dodge/" />'));
  assert.ok(html.includes('<meta property="og:image" content="https://firstmoverprojects.com/assets/fmp-logo-460.png" />'));
  assert.ok(html.includes('"@type": "VideoGame"'));
  assert.ok(html.includes("prefers-reduced-motion: reduce"));

  // Naming update: display title is Subscription Dodge everywhere; the slug stays /games/subscription-dodge/.
  assert.ok(html.includes("<title>Subscription Dodge, a subscription reflex game that lasts 60 seconds</title>"));
  assert.ok(html.includes('<h1 id="title">Subscription Dodge</h1>'));
  assert.ok(html.includes('"name": "Subscription Dodge"'));
  assert.equal(html.split('content="Subscription Dodge, a subscription reflex game that lasts 60 seconds"').length - 1, 2);
  assert.equal(html.includes(["Cancel", "It!"].join(" ")), false, "old display title is gone");
  assert.equal(read("llms.txt").includes(["Cancel", "It!"].join(" ")), false);
  assert.equal(read("games/index.html").includes(["Cancel", "It!"].join(" ")), false);
  assert.ok(read("llms.txt").includes("- [Subscription Dodge](https://firstmoverprojects.com/games/subscription-dodge/):"));

  // Difficulty picker lives on the start screen only.
  const startAt = html.indexOf('<section id="start"');
  const playAt = html.indexOf('<section id="play"');
  const levelsAt = html.indexOf('id="levels"');
  assert.ok(startAt < levelsAt && levelsAt < playAt, "difficulty picker is inside the start screen");
  for (const lv of ["easy", "normal", "hard"]) assert.ok(html.includes('data-level="' + lv + '"'), lv);
  const playMarkup = html.slice(playAt, html.indexOf('<section id="end"'));
  assert.equal(/Easy|Normal|Hard|Difficulty/.test(playMarkup), false, "no difficulty text on the play screen");

  // Fair decoys: fixed look per role (shape, outline, border style), no random loud color, no movement.
  assert.equal(html.includes('" loud"') || html.includes(".choice.loud"), false);
  assert.match(html, /\.choice\[data-role="cancel"\] \{[^}]*border-style: solid/);
  assert.match(html, /\.choice\[data-decoy="keep"\] \{[^}]*border-style: dashed/);
  assert.match(html, /\.choice\[data-decoy="stay"\] \{[^}]*border-style: double/);
  assert.equal(/animation:[^;]*infinite/.test(html), false, "no looping animation");
  assert.equal(/transition[^;]*(left|top|transform|all)/.test(html), false, "buttons do not move");
});

test("games index card and sitemap list Subscription Dodge", () => {
  const card = read("games/index.html");
  const sitemap = read("sitemap.xml");
  assert.match(card, /href="\/games\/subscription-dodge\/"/);
  assert.match(card, />Play Subscription Dodge<\/a>/);
  assert.ok(card.includes('<h2 id="sd-h">Subscription Dodge</h2>'));
  assert.ok(card.includes("Eight short games"));
  const start = card.indexOf('<section aria-labelledby="sd-h">');
  const end = card.indexOf("</section>", start);
  assert.ok(start !== -1 && end !== -1);
  const section = card.slice(start, end);
  assert.equal(section.includes("$"), false);
  assert.equal(section.includes(HOUSE), false);
  assert.ok(section.includes("Not affiliated with or endorsed by any real subscription service."));
  assert.equal(/[\u2013\u2014]/.test(card + sitemap), false);
  assert.equal(sitemap.split("<loc>https://firstmoverprojects.com/games/subscription-dodge/</loc>").length - 1, 1);
  assert.match(sitemap, /<loc>https:\/\/firstmoverprojects\.com\/games\/subscription-dodge\/<\/loc>\s*<lastmod>2026-12-25<\/lastmod>/);
});

test("Subscription Dodge fits 390x844 with big touch targets and a short HUD", async () => {
  const opened = await open("?qa=1&fresh=1");
  const { page } = opened;
  try {
    await page.waitForFunction(() => window.SubscriptionDodgeQA && window.SubscriptionDodgeQA.ready);
    const startView = await page.evaluate(() => {
      const btn = document.getElementById("start-btn");
      const r = btn.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        visible: r.top >= 0 && r.bottom <= window.innerHeight && r.width > 0,
        w: r.width, h: r.height
      };
    });
    assert.ok(startView.overflow <= 0, "horizontal overflow " + startView.overflow);
    assert.ok(startView.visible, "Play button is in the first screen");
    assert.ok(startView.w >= 44 && startView.h >= 44);

    await page.tap("#start-btn");
    const playView = await page.evaluate(() => {
      const play = document.getElementById("play");
      const words = play.innerText.split(/\s+/).filter(Boolean);
      const buttons = [...play.querySelectorAll("button")].map((b) => {
        const r = b.getBoundingClientRect();
        return { w: r.width, h: r.height, bottom: r.bottom };
      });
      return {
        words: words.length,
        text: words.join(" "),
        buttons,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        footerShown: getComputedStyle(document.querySelector("footer")).display !== "none",
        vh: window.innerHeight
      };
    });
    assert.ok(playView.words <= 20, playView.words + " words: " + playView.text);
    assert.equal(playView.buttons.length, 3);
    for (const b of playView.buttons) {
      assert.ok(b.w >= 44 && b.h >= 44, JSON.stringify(b));
      assert.ok(b.bottom <= playView.vh, "button on screen " + JSON.stringify(b));
    }
    assert.ok(playView.overflow <= 0);
    assert.equal(playView.footerShown, false, "footer hides during play");
    assert.equal(/\[|\]|\{|\}/.test(playView.text), false, "no bracket codes in the HUD");
    assert.deepEqual(opened.external, [], opened.external.join("\n"));
    assert.deepEqual(notable(opened.errors), [], notable(opened.errors).join("\n"));
  } finally {
    await opened.context.close();
  }
});

test("Subscription Dodge play loop: cancel, decoy, keyboard, miss, end screen, and saved best", async () => {
  const opened = await open("?qa=1", { permissions: ["clipboard-read", "clipboard-write"] });
  const { page } = opened;
  try {
    await page.waitForFunction(() => window.SubscriptionDodgeQA && window.SubscriptionDodgeQA.ready);
    await page.evaluate(() => localStorage.clear());
    await page.click("#start-btn");
    const nextPopup = () => page.waitForFunction(() => window.SubscriptionDodgeQA.state().done === false);

    await nextPopup();
    await page.click('#choices button[data-role="cancel"]');
    let st = await page.evaluate(() => window.SubscriptionDodgeQA.state());
    assert.ok(st.saved > 0, JSON.stringify(st));
    assert.equal(st.streak, 1);
    assert.equal(await page.textContent("#feedback"), "Saved!");
    const savedAfterOne = st.saved;

    await nextPopup();
    await page.click('#choices button[data-role="cancel"]');
    st = await page.evaluate(() => window.SubscriptionDodgeQA.state());
    assert.equal(st.streak, 2);

    await nextPopup();
    await page.click('#choices button[data-role="decoy"] >> nth=0');
    st = await page.evaluate(() => window.SubscriptionDodgeQA.state());
    assert.equal(st.streak, 0);
    assert.ok(st.charged > 0);
    assert.equal(await page.textContent("#feedback"), "Charged!");
    assert.ok(st.saved >= savedAfterOne);

    await nextPopup();
    const keyIndex = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll("#choices button")];
      const at = buttons.findIndex((b) => b.dataset.role === "cancel");
      return { key: buttons[at].getAttribute("aria-keyshortcuts"), label: buttons[at].textContent };
    });
    assert.match(keyIndex.key, /^[123]$/);
    assert.ok(keyIndex.label.endsWith("Cancel"));
    await page.keyboard.press(keyIndex.key);
    st = await page.evaluate(() => window.SubscriptionDodgeQA.state());
    assert.equal(st.streak, 1);
    assert.equal(st.bestStreak, 2);

    const savedBeforeEnd = st.saved;
    await page.evaluate(() => window.SubscriptionDodgeQA.endNow());
    await page.waitForSelector("#end:not([hidden])");
    const end = await page.evaluate(() => ({
      share: document.getElementById("share-text").textContent,
      saved: document.getElementById("r-saved").textContent,
      streak: document.getElementById("r-streak").textContent,
      best: document.getElementById("r-best").textContent,
      link: document.getElementById("tracker-link").getAttribute("href"),
      linkText: document.getElementById("tracker-link").textContent,
      linkH: document.getElementById("tracker-link").getBoundingClientRect().height,
      thanks: document.querySelector("#end .thanks").textContent,
      playHidden: document.getElementById("play").hidden
    }));
    const dollars = "$" + (savedBeforeEnd / 100).toFixed(2);
    assert.equal(end.saved, dollars);
    assert.equal(end.best, dollars);
    assert.equal(end.streak, "2");
    assert.ok(end.share.includes("I saved " + dollars + " in fake dollars"), end.share);
    assert.ok(end.share.includes("Subscription Dodge"));
    assert.equal(end.share.includes(["Cancel", "It!"].join(" ")), false);
    assert.ok(end.share.endsWith("https://firstmoverprojects.com/games/subscription-dodge/"));
    assert.equal(end.link, "/tools/trial-cancel-tracker/");
    assert.equal(end.linkText, "Track real trials with our free Trial Cancel Tracker");
    assert.ok(end.linkH >= 44);
    assert.equal(end.thanks, HOUSE);
    assert.equal(end.playHidden, true);

    await page.click("#copy");
    await page.waitForFunction(() => document.getElementById("copy-status").textContent.length > 0);
    const status = await page.textContent("#copy-status");
    assert.ok(status === "Copied" || status === "Copy failed. Select the text.", status);

    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("subdodge_v1")));
    assert.equal(stored.best, savedBeforeEnd);
    assert.equal(stored.bestStreak, 2);

    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => window.SubscriptionDodgeQA && window.SubscriptionDodgeQA.ready);
    assert.equal(await page.textContent("#best-line"), "Personal best: " + dollars);

    await page.click("#start-btn");
    await page.waitForFunction(() => window.SubscriptionDodgeQA.state() && window.SubscriptionDodgeQA.state().done === false);
    st = await page.evaluate(() => window.SubscriptionDodgeQA.state());
    assert.equal(st.saved, 0);
    assert.equal(st.streak, 0);
    assert.deepEqual(opened.external, [], opened.external.join("\n"));
    assert.deepEqual(notable(opened.errors), [], notable(opened.errors).join("\n"));
  } finally {
    await opened.context.close();
  }
});

test("Subscription Dodge difficulty picker on the start screen changes speed and decoys", async () => {
  const opened = await open("?qa=1");
  const { page } = opened;
  try {
    await page.waitForFunction(() => window.SubscriptionDodgeQA && window.SubscriptionDodgeQA.ready);
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => window.SubscriptionDodgeQA && window.SubscriptionDodgeQA.ready);
    const picker = await page.evaluate(() => {
      const btns = [...document.querySelectorAll("#start #levels .level")];
      return btns.map((b) => {
        const r = b.getBoundingClientRect();
        return { label: b.textContent, pressed: b.getAttribute("aria-pressed"), w: r.width, h: r.height, bottom: r.bottom };
      });
    });
    assert.deepEqual(picker.map((b) => b.label), ["Easy", "Normal", "Hard"]);
    assert.deepEqual(picker.map((b) => b.pressed), ["false", "true", "false"]);
    for (const b of picker) {
      assert.ok(b.w >= 44 && b.h >= 44, JSON.stringify(b));
      assert.ok(b.bottom <= 844, "picker on the first screen");
    }

    const seen = {};
    for (const lv of ["easy", "hard", "normal"]) {
      await page.click('#levels .level[data-level="' + lv + '"]');
      assert.equal(await page.getAttribute('#levels .level[data-level="' + lv + '"]', "aria-pressed"), "true");
      await page.click("#start-btn");
      await page.waitForFunction(() => window.SubscriptionDodgeQA.state() && window.SubscriptionDodgeQA.state().done === false);
      const st = await page.evaluate(() => {
        const s = window.SubscriptionDodgeQA.state();
        const buttons = [...document.querySelectorAll("#choices button")];
        return {
          level: s.level,
          dur: s.dur,
          count: buttons.length,
          styles: buttons.map((b) => {
            const cs = getComputedStyle(b);
            return {
              role: b.dataset.role,
              decoy: b.dataset.decoy || "",
              border: cs.borderTopStyle,
              mark: b.querySelector(".mark") ? getComputedStyle(b.querySelector(".mark i")).borderTopWidth + "/" + getComputedStyle(b.querySelector(".mark i")).borderBottomWidth : "none",
              anim: cs.animationName,
              pos: cs.position
            };
          }),
          playWords: document.getElementById("play").innerText.split(/\s+/).filter(Boolean).length,
          pickerVisible: document.getElementById("levels").offsetParent !== null
        };
      });
      assert.equal(st.level, lv);
      assert.equal(st.pickerVisible, false, "picker hidden during play");
      assert.ok(st.playWords <= 20, lv + " play words " + st.playWords);
      for (const b of st.styles) {
        assert.equal(b.anim, "none");
        if (b.role === "cancel") assert.equal(b.border, "solid");
        else if (b.decoy === "keep") assert.equal(b.border, "dashed");
        else assert.equal(b.border, "double");
        assert.notEqual(b.mark, "none");
      }
      assert.equal(st.styles.filter((b) => b.role === "cancel").length, 1);
      seen[lv] = st;
      await page.evaluate(() => window.SubscriptionDodgeQA.endNow());
      await page.waitForSelector("#end:not([hidden])");
      await page.click("#again");
      await page.evaluate(() => window.SubscriptionDodgeQA.endNow());
      await page.reload({ waitUntil: "load" });
      await page.waitForFunction(() => window.SubscriptionDodgeQA && window.SubscriptionDodgeQA.ready);
    }
    assert.equal(seen.easy.count, 2, "Easy shows one decoy");
    assert.equal(seen.normal.count, 3);
    assert.equal(seen.hard.count, 3);
    assert.ok(seen.easy.dur > seen.normal.dur && seen.normal.dur > seen.hard.dur, JSON.stringify([seen.easy.dur, seen.normal.dur, seen.hard.dur]));
    assert.equal(await page.evaluate(() => window.SubscriptionDodgeQA.level()), "normal", "last choice is remembered");
    assert.deepEqual(notable(opened.errors), [], notable(opened.errors).join("\n"));
  } finally {
    await opened.context.close();
  }
});

test("Subscription Dodge end screen shows yearly saved and a Share button with copy fallback", async () => {
  const opened = await open("?qa=1", { permissions: ["clipboard-read", "clipboard-write"] });
  const { page } = opened;
  try {
    await page.waitForFunction(() => window.SubscriptionDodgeQA && window.SubscriptionDodgeQA.ready);
    await page.evaluate(() => localStorage.clear());
    await page.click("#start-btn");
    await page.waitForFunction(() => window.SubscriptionDodgeQA.state().done === false);
    await page.click('#choices button[data-role="cancel"]');
    const saved = await page.evaluate(() => window.SubscriptionDodgeQA.state().saved);
    await page.evaluate(() => window.SubscriptionDodgeQA.endNow());
    await page.waitForSelector("#end:not([hidden])");
    const end = await page.evaluate(() => {
      const share = document.getElementById("share").getBoundingClientRect();
      const copy = document.getElementById("copy").getBoundingClientRect();
      return {
        year: document.getElementById("r-year").textContent,
        label: document.getElementById("r-year").previousElementSibling.textContent,
        text: document.getElementById("share-text").textContent,
        shareLabel: document.getElementById("share").textContent,
        shareBox: { w: share.width, h: share.height, top: share.top },
        copyTop: copy.top
      };
    });
    assert.equal(end.label, "Fake dollars saved per year");
    assert.equal(end.year, "$" + ((saved * 12) / 100).toFixed(2));
    assert.ok(end.text.includes("Yearly: " + end.year), end.text);
    assert.equal(end.shareLabel, "Share");
    assert.ok(end.shareBox.w >= 44 && end.shareBox.h >= 44);
    assert.equal(Math.round(end.shareBox.top), Math.round(end.copyTop), "Share sits beside Copy score");

    // Headless Chromium has no share sheet, so Share falls back to copying.
    await page.click("#share");
    await page.waitForFunction(() => document.getElementById("copy-status").textContent.length > 0);
    const fallback = await page.textContent("#copy-status");
    assert.ok(fallback === "Copied" || fallback === "Copy failed. Select the text.", fallback);

    // With a native share sheet available, Share passes the score text to it.
    await page.evaluate(() => {
      window.__shared = null;
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: (data) => { window.__shared = data; return Promise.resolve(); }
      });
    });
    await page.click("#share");
    await page.waitForFunction(() => window.__shared !== null);
    const shared = await page.evaluate(() => window.__shared);
    assert.equal(shared.text, end.text);
    assert.equal(shared.title, "Subscription Dodge");
    await page.waitForFunction(() => document.getElementById("copy-status").textContent === "Shared");
    assert.deepEqual(opened.external, [], opened.external.join("\n"));
    assert.deepEqual(notable(opened.errors), [], notable(opened.errors).join("\n"));
  } finally {
    await opened.context.close();
  }
});

test("Subscription Dodge decoys stay put under the pointer", async () => {
  const opened = await open("?qa=1");
  const { page } = opened;
  try {
    await page.waitForFunction(() => window.SubscriptionDodgeQA && window.SubscriptionDodgeQA.ready);
    await page.click("#start-btn");
    await page.waitForFunction(() => window.SubscriptionDodgeQA.state().done === false);
    const boxes = () => page.evaluate(() => [...document.querySelectorAll("#choices button")].map((b) => {
      const r = b.getBoundingClientRect();
      return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)].join(",");
    }));
    await page.waitForTimeout(400);
    const before = await boxes();
    const decoy = page.locator('#choices button[data-role="decoy"]').first();
    await decoy.hover();
    await page.waitForTimeout(300);
    assert.deepEqual(await boxes(), before, "hover does not move buttons");
    const box = await decoy.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(150);
    assert.deepEqual(await boxes(), before, "press does not move buttons");
    await page.mouse.move(5, 5);
    await page.mouse.up();
    assert.equal(await page.evaluate(() => window.SubscriptionDodgeQA.state().done), false);
    assert.deepEqual(notable(opened.errors), [], notable(opened.errors).join("\n"));
  } finally {
    await opened.context.close();
  }
});

test("Subscription Dodge charges a missed popup and ends on its own clock", async () => {
  const opened = await open("?qa=1&popup=250&secs=2");
  const { page } = opened;
  try {
    await page.waitForFunction(() => window.SubscriptionDodgeQA && window.SubscriptionDodgeQA.ready);
    await page.click("#start-btn");
    await page.waitForFunction(() => window.SubscriptionDodgeQA.state().charged > 0, null, { timeout: 5000 });
    const st = await page.evaluate(() => window.SubscriptionDodgeQA.state());
    assert.equal(st.streak, 0);
    await page.waitForSelector("#end:not([hidden])", { timeout: 6000 });
    assert.equal(await page.evaluate(() => window.SubscriptionDodgeQA.state().over), true);
    assert.deepEqual(notable(opened.errors), [], notable(opened.errors).join("\n"));
  } finally {
    await opened.context.close();
  }
});

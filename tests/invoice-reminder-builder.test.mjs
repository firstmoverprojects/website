// Late Invoice Reminder Builder: schedule dates, tones, Final Notice guardrails,
// .ics export, XSS safety, disclaimers, and the house line.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium, isAllowedAnalyticsUrl } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PAGE = "tools/invoice-reminder-builder/index.html";
const ROUTE = "/tools/invoice-reminder-builder/";
const THANKS = "Thanks for your time. If this isn't right for you, please share it with someone it could help.";
const ADVICE = "General guidance, not legal, tax or IT advice.";
const GUARDRAIL = /\b(credit[- ]?(bureau|report|score)|experian|equifax|transunion|attorney|lawyer|law\s*firm|legal\s+action|collection(s)?\s+agenc|sue|lawsuit|court|small\s+claims|garnish|lien|prosecut|police|penalt(y|ies)\s+of|late\s+fee\s+of\s+\$?\d|interest\s+of\s+\d)/i;

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

function startServer() {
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
    res.writeHead(200, { "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream", "cache-control": "no-store" });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, origin: "http://127.0.0.1:" + server.address().port }));
  });
}

let origin;
let server;
let browser;
const externalRequests = [];

before(async () => {
  ({ server, origin } = await startServer());
  const chromium = await importChromium();
  browser = await chromium.launch(chromiumLaunchOptions(["--disable-background-networking"]));
});

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
});

async function open(opts = {}) {
  const context = await browser.newContext({ acceptDownloads: true, viewport: opts.viewport || { width: 1280, height: 900 } });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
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
  page.on("request", (req) => {
    const url = req.url();
    if (/^https?:/i.test(url) && !url.startsWith(origin) && !isAllowedAnalyticsUrl(url)) externalRequests.push(url);
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", (d) => {
    errors.push("dialog: " + d.message());
    d.dismiss();
  });
  await page.goto(origin + ROUTE);
  page.__errors = errors;
  page.__context = context;
  return page;
}

async function fill(page, { client = "Alex", invoice = "INV-1042", amount = "$450.00", due = "2026-12-15", sender = "Sample Studio", terms = "" } = {}) {
  await page.fill("#client", client);
  await page.fill("#invoice", invoice);
  await page.fill("#amount", amount);
  await page.fill("#due", due);
  await page.fill("#sender", sender);
  await page.fill("#terms", terms);
  await page.click("#build");
  await page.waitForSelector("#results:not([hidden])");
}

async function scheduleDates(page) {
  return page.$$eval("#schedule-body td[data-date]", (tds) => tds.map((td) => td.getAttribute("data-date")));
}

async function allDraftText(page) {
  return page.$$eval("#drafts textarea", (tas) => tas.map((t) => t.value).join("\n"));
}

test("page shell: canonical, og:image, WebApplication JSON-LD, no FAQPage", () => {
  const html = read(PAGE);
  assert.ok(html.includes('<link rel="canonical" href="https://firstmoverprojects.com/tools/invoice-reminder-builder/">'));
  assert.ok(html.includes('<meta property="og:image" content="https://firstmoverprojects.com/assets/fmp-logo-460.png">'));
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0]["@type"], "WebApplication");
  assert.equal(/FAQPage/.test(html), false);
});

test("required disclaimers, privacy warning, and house line are present", () => {
  const html = read(PAGE);
  assert.ok(html.includes(ADVICE));
  assert.match(html, /not legal or debt-collection advice/);
  assert.match(html, /sends nothing automatically/);
  assert.match(html, /copy-only templates/);
  assert.match(html, /stays in this browser only/);
  assert.match(html, /Do not paste bank, routing, card, tax ID, Social Security, or other account numbers/);
  assert.equal(html.split(THANKS).length - 1, 1);
  const tools = read("tools/index.html");
  assert.ok(tools.includes('href="/tools/invoice-reminder-builder/"'));
  const sitemap = read("sitemap.xml");
  assert.ok(sitemap.includes("<loc>https://firstmoverprojects.com/tools/invoice-reminder-builder/</loc>"));
});

function withoutGoatCounter(html) {
  return html
    .replace(/<script data-goatcounter="[\s\S]*?<\/script>\s*/g, "")
    .replace(/<script>\s*\(function \(\) \{[\s\S]*?function trackGumroadClick[\s\S]*?<\/script>\s*/g, "");
}

test("no sensitive-number fields, no unsafe HTML sinks, no external calls, clean copy", () => {
  const html = read(PAGE);
  const names = [...html.matchAll(/<(?:input|textarea|select)\b[^>]*>/g)].map((m) => m[0]).join(" ");
  assert.equal(/\b(bank|routing|card|iban|ssn|social|tax[-_ ]?id|ein|account)\b/i.test(names), false, names);
  assert.equal(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(html), false);
  assert.equal(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(withoutGoatCounter(html)), false);
  assert.match(html, /src="https:\/\/gc\.zgo\.at\/count\.js"/);
  assert.match(html, /data-goatcounter="https:\/\/firstmoverprojects\.goatcounter\.com\/count"/);
  for (const rel of [PAGE, "tests/invoice-reminder-builder.test.mjs"]) {
    const s = read(rel);
    assert.equal(s.includes("\u2014"), false, rel + " em-dash");
    assert.equal(s.includes("\u2013"), false, rel + " en-dash");
    const names = ["Dan" + "no", "Chris" + "tine"];
    assert.equal(names.some((n) => s.includes(n)), false, rel + " name");
  }
  const added = read("tools/index.html").split("\n").filter((l, i, arr) => arr.slice(Math.max(0, i - 8), i + 3).join("\n").includes("invoice-reminder-builder")).join("\n");
  assert.equal(/[\u2013\u2014]|\$\d/.test(added) || ["Dan" + "no", "Chris" + "tine"].some((n) => added.includes(n)), false);
});

test("3-step schedule is Day +1, Day +7, Day +14 across month and year ends", async () => {
  const page = await open();
  await fill(page, { due: "2026-12-15" });
  assert.deepEqual(await scheduleDates(page), ["2026-12-16", "2026-12-22", "2026-12-29"]);
  const labels = await page.$$eval("#schedule-body td[data-date]", (tds) => tds.map((td) => td.textContent));
  assert.deepEqual(labels, ["Wednesday, December 16, 2026", "Tuesday, December 22, 2026", "Tuesday, December 29, 2026"]);
  const offsets = await page.$$eval("#schedule-body tr td:first-of-type", (tds) => tds.map((td) => td.textContent));
  assert.deepEqual(offsets, ["Day +1", "Day +7", "Day +14"]);

  await page.fill("#due", "2026-12-28");
  assert.deepEqual(await scheduleDates(page), ["2026-12-29", "2027-01-04", "2027-01-11"]);
  await page.fill("#due", "2028-02-28");
  assert.deepEqual(await scheduleDates(page), ["2028-02-29", "2028-03-06", "2028-03-13"]);

  await page.fill("#due", "");
  await page.click("#build");
  assert.equal(await page.locator("#results").isHidden(), true);
  assert.match(await page.locator("#form-error").textContent(), /due date/);
  assert.deepEqual(page.__errors, []);
  await page.__context.close();
});

test("tone switching rewrites subject, body, and text drafts for every step", async () => {
  const page = await open();
  await fill(page);
  assert.equal(await page.locator("#drafts .step").count(), 3);
  assert.equal(await page.locator("#drafts textarea").count(), 9);
  assert.equal(await page.locator('#drafts button[data-copy-target]').count(), 9);

  await page.check("#tone-friendly");
  let subjects = await page.$$eval('#drafts textarea[id^="subject-"]', (t) => t.map((x) => x.value));
  assert.deepEqual(subjects, Array(3).fill("Friendly reminder: invoice INV-1042"));
  assert.match(await page.inputValue("#body-1"), /^Hi Alex,\n/);
  assert.match(await page.inputValue("#body-1"), /Invoice INV-1042 for \$450\.00 was due on Tuesday, December 15, 2026/);
  assert.match(await page.inputValue("#body-3"), /Sample Studio$/);
  assert.match(await page.inputValue("#sms-2"), /friendly reminder/);

  await page.check("#tone-firm");
  subjects = await page.$$eval('#drafts textarea[id^="subject-"]', (t) => t.map((x) => x.value));
  assert.deepEqual(subjects, Array(3).fill("Follow-up: invoice INV-1042 is past due"));
  assert.match(await page.inputValue("#body-2"), /which was due on Tuesday, December 15, 2026 \(7 days overdue as of Tuesday, December 22, 2026\)/);
  assert.match(await page.inputValue("#sms-1"), /following up/);
  assert.match(await page.locator("#summary").textContent(), /Firm Follow-Up/);

  await page.check("#tone-final");
  subjects = await page.$$eval('#drafts textarea[id^="subject-"]', (t) => t.map((x) => x.value));
  assert.deepEqual(subjects, Array(3).fill("Final notice: invoice INV-1042 remains unpaid"));
  assert.match(await page.inputValue("#body-3"), /still unpaid as of Tuesday, December 29, 2026/);
  assert.match(await page.inputValue("#sms-3"), /final notice/);
  assert.match(await page.locator("#summary").textContent(), /Final Notice/);
  assert.deepEqual(page.__errors, []);
  await page.__context.close();
});

test("Final Notice guardrails: factual copy, placeholder terms, no threats or agency claims", async () => {
  const page = await open();
  await fill(page);
  await page.check("#tone-final");
  let text = await allDraftText(page);
  assert.equal(GUARDRAIL.test(text), false, text);
  for (const n of [1, 2, 3]) assert.ok((await page.inputValue("#body-" + n)).includes("[optional: per our signed agreement, ...]"));

  await page.fill("#terms", "Per our signed agreement, payment is due by bank transfer to the details on the invoice.");
  text = await allDraftText(page);
  assert.ok((await page.inputValue("#body-1")).includes("Per our signed agreement, payment is due by bank transfer"));
  assert.equal((await page.inputValue("#body-1")).includes("[optional:"), false);

  for (const tone of ["#tone-friendly", "#tone-firm", "#tone-final"]) {
    await page.check(tone);
    const t = await allDraftText(page);
    assert.equal(GUARDRAIL.test(t), false, tone + ": " + t);
  }
  const html = read(PAGE);
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
  assert.equal(GUARDRAIL.test(visible), false);
  assert.deepEqual(page.__errors, []);
  await page.__context.close();
});

test(".ics download has 3 valid RFC 5545 all-day reminders", async () => {
  const page = await open();
  await fill(page, { due: "2026-12-28", invoice: "INV-7; A,B" });
  const dl = page.waitForEvent("download");
  await page.click("#ics");
  const download = await dl;
  assert.equal(download.suggestedFilename(), "invoice-reminders.ics");
  const ics = readFileSync(await download.path(), "utf8");
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.equal(/(^|[^\r])\n/.test(ics), false, "bare LF");
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 3);
  assert.equal((ics.match(/END:VEVENT/g) || []).length, 3);
  const unfolded = ics.replace(/\r\n[ ]/g, "");
  for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line, "utf8") <= 75, line);
  const starts = [...unfolded.matchAll(/DTSTART;VALUE=DATE:(\d{8})/g)].map((m) => m[1]);
  const ends = [...unfolded.matchAll(/DTEND;VALUE=DATE:(\d{8})/g)].map((m) => m[1]);
  assert.deepEqual(starts, ["20261229", "20270104", "20270111"]);
  assert.deepEqual(ends, ["20261230", "20270105", "20270112"]);
  assert.equal((unfolded.match(/UID:/g) || []).length, 3);
  assert.equal((unfolded.match(/DTSTAMP:\d{8}T\d{6}Z/g) || []).length, 3);
  assert.ok(unfolded.includes("INV-7\\; A\\,B"));
  assert.match(await page.locator("#ics-state").textContent(), /3 reminder dates/);
  assert.deepEqual(page.__errors, []);
  await page.__context.close();
});

test("XSS payloads in every field render as text only", async () => {
  const page = await open();
  const payload = '<img src=x onerror="window.__xss=1"><script>window.__xss=2<\/script>';
  await fill(page, { client: payload, invoice: payload, amount: payload, sender: payload, terms: payload });
  await page.check("#tone-final");
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.equal(await page.locator("#results img, #results script").count(), 0);
  assert.ok((await page.inputValue("#body-1")).includes("<img src=x"));
  const dl = page.waitForEvent("download");
  await page.click("#ics");
  const ics = readFileSync(await (await dl).path(), "utf8");
  assert.ok(ics.includes("BEGIN:VCALENDAR"));
  assert.deepEqual(page.__errors, []);
  await page.__context.close();
});

test("copy button copies the draft and the page makes no external requests", async () => {
  const page = await open({ viewport: { width: 390, height: 844 } });
  await fill(page);
  await page.click('button[data-copy-target="subject-1"]');
  await page.waitForFunction(() => document.getElementById("subject-1-status").textContent !== "");
  const status = await page.locator("#subject-1-status").textContent();
  if (status === "Copied.") {
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "Friendly reminder: invoice INV-1042");
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 1, "horizontal overflow " + overflow);
  assert.ok((await page.locator("body").innerText()).includes(THANKS));
  assert.deepEqual(externalRequests, []);
  assert.deepEqual(page.__errors, []);
  await page.__context.close();
});

async function subjectsOf(page) {
  return page.$$eval('#drafts textarea[id^="subject-"]', (t) => t.map((x) => x.value));
}

test("default tone escalates by step and the tone picker overrides all steps", async () => {
  const page = await open();
  await fill(page);
  assert.equal(await page.isChecked("#tone-escalate"), true);
  assert.deepEqual(await subjectsOf(page), [
    "Friendly reminder: invoice INV-1042",
    "Follow-up: invoice INV-1042 is past due",
    "Final notice: invoice INV-1042 remains unpaid"
  ]);
  assert.deepEqual(await page.$$eval("#drafts .step", (d) => d.map((x) => x.getAttribute("data-tone"))), ["friendly", "firm", "final"]);
  assert.match(await page.locator("#summary").textContent(), /escalating by step/);
  assert.ok((await page.inputValue("#body-3")).includes("[optional: per our signed agreement, ...]"));

  await page.check("#tone-friendly");
  assert.deepEqual(await subjectsOf(page), Array(3).fill("Friendly reminder: invoice INV-1042"));
  await page.check("#tone-escalate");
  assert.deepEqual(await subjectsOf(page), [
    "Friendly reminder: invoice INV-1042",
    "Follow-up: invoice INV-1042 is past due",
    "Final notice: invoice INV-1042 remains unpaid"
  ]);
  assert.deepEqual(page.__errors, []);
  await page.__context.close();
});

test("optional friendly heads-up before the due date, off by default", async () => {
  const page = await open();
  await fill(page, { due: "2026-12-15" });
  assert.equal(await page.isChecked("#headsup"), false);
  assert.equal(await page.locator("#drafts .step").count(), 3);
  await page.check("#headsup");
  assert.deepEqual(await scheduleDates(page), ["2026-12-12", "2026-12-16", "2026-12-22", "2026-12-29"]);
  assert.equal(await page.locator('#drafts .step[data-step="pre"]').getAttribute("data-tone"), "heads");
  assert.equal(await page.inputValue("#subject-pre"), "Upcoming due date: invoice INV-1042");
  assert.match(await page.inputValue("#body-pre"), /is due on Tuesday, December 15, 2026, 3 days from now/);
  assert.equal(await page.locator('[data-overdue-step="pre"]').textContent(), "3 days before due");
  await page.selectOption("#headsup-days", "-1");
  assert.deepEqual(await scheduleDates(page), ["2026-12-14", "2026-12-16", "2026-12-22", "2026-12-29"]);
  assert.match(await page.inputValue("#body-pre"), /1 day from now/);
  const dl = page.waitForEvent("download");
  await page.click("#ics");
  const ics = readFileSync(await (await dl).path(), "utf8").replace(/\r\n[ ]/g, "");
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 4);
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20261214"));
  assert.ok(ics.includes("headsup@firstmoverprojects.com"));
  await page.uncheck("#headsup");
  assert.equal(await page.locator("#drafts .step").count(), 3);
  assert.deepEqual(page.__errors, []);
  await page.__context.close();
});

test("each step shows N days overdue, a Copy subject button, and an encoded mailto link with no recipient", async () => {
  const page = await open();
  await fill(page, { client: 'Al & "Bo" <x>' });
  const timing = await page.$$eval("#schedule-body tr", (rows) => rows.map((r) => r.children[3].textContent));
  assert.deepEqual(timing, ["1 day overdue", "7 days overdue", "14 days overdue"]);
  for (const k of ["1", "2", "3"]) {
    const btn = page.locator('button[data-copy-target="subject-' + k + '"]');
    assert.equal(await btn.textContent(), "Copy subject");
    const href = await page.locator("#mailto-" + k).getAttribute("href");
    assert.ok(href.startsWith("mailto:?subject="), href);
    assert.equal(/^mailto:[^?]/.test(href), false, "recipient must be blank");
    const q = new URLSearchParams(href.slice("mailto:?".length));
    assert.deepEqual([...q.keys()].sort(), ["body", "subject"]);
    assert.equal(q.get("subject"), await page.inputValue("#subject-" + k));
    assert.equal(q.get("body").replace(/\r\n/g, "\n"), await page.inputValue("#body-" + k));
    assert.ok(href.includes("%26%20%22Bo%22%20%3Cx%3E"), href);
    assert.equal(/[<>"]/.test(href), false);
  }
  await page.fill("#subject-2", "Edited & subject?");
  const href2 = await page.locator("#mailto-2").getAttribute("href");
  assert.equal(new URLSearchParams(href2.slice(8)).get("subject"), "Edited & subject?");
  await page.click('button[data-copy-target="subject-2"]');
  await page.waitForFunction(() => document.getElementById("subject-2-status").textContent !== "");
  if ((await page.locator("#subject-2-status").textContent()) === "Copied.") {
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "Edited & subject?");
  }
  const html = read(PAGE);
  assert.match(html, /encodeURIComponent\(subject\)/);
  assert.match(html, /encodeURIComponent\(body/);
  assert.ok(html.includes("Nothing is sent until you press send there."));
  assert.match(html, /sends nothing automatically/);
  assert.deepEqual(externalRequests, []);
  assert.deepEqual(page.__errors, []);
  await page.__context.close();
});

test("sent-status tracker saves in this browser, highlights the next step due, and Clear removes saved state", async () => {
  const page = await open();
  await fill(page);
  const notice = await page.locator("#tracker-privacy").textContent();
  assert.ok(notice.includes("stays in this browser only; do not enter bank, routing, card, tax, or SSN details"), notice);
  assert.equal(await page.locator("#schedule-body tr.next-due").getAttribute("data-step"), "1");
  assert.match(await page.locator("#next-step").textContent(), /^Next step due: Step 1/);

  await page.check("#sent-1");
  assert.equal(await page.locator("#schedule-body tr.next-due").getAttribute("data-step"), "2");
  let stored = await page.evaluate(() => localStorage.getItem("fmp-invoice-reminder-sent-v1"));
  assert.match(stored, /"1":"\d{4}-\d{2}-\d{2}"/);
  assert.equal(stored.includes("Alex"), false);

  await page.reload();
  await fill(page);
  assert.equal(await page.isChecked("#sent-1"), true);
  assert.equal(await page.locator("#schedule-body tr.next-due").getAttribute("data-step"), "2");

  await page.check("#sent-2");
  await page.check("#sent-3");
  assert.equal(await page.locator("#schedule-body tr.next-due").count(), 0);
  assert.equal(await page.locator("#next-step").textContent(), "All steps are marked sent.");
  await page.uncheck("#sent-2");
  assert.equal(await page.locator("#schedule-body tr.next-due").getAttribute("data-step"), "2");

  await page.click("#reset-sent");
  stored = await page.evaluate(() => localStorage.getItem("fmp-invoice-reminder-sent-v1"));
  assert.equal(stored, null);
  assert.equal(await page.locator("#schedule-body input[data-sent-step]:checked").count(), 0);
  assert.equal(await page.locator("#schedule-body tr.next-due").getAttribute("data-step"), "1");
  assert.match(await page.locator("#tracker-state").textContent(), /cleared/);

  await page.evaluate(() => localStorage.setItem("fmp-invoice-reminder-sent-v1", '{"<img src=x onerror=alert(1)>":{"1":"<b>x</b>"}}'));
  await page.reload();
  await fill(page);
  assert.equal(await page.locator("#results img, #results b").count(), 0);
  assert.deepEqual(page.__errors, []);
  await page.__context.close();
});

test("Copy all copies the whole sequence, and the built-in guard and before-you-send checklist are shown", async () => {
  const page = await open();
  await fill(page);
  await page.click("#copy-all");
  await page.waitForFunction(() => document.getElementById("copy-all-status").textContent !== "");
  if ((await page.locator("#copy-all-status").textContent()) === "Copied.") {
    const txt = await page.evaluate(() => navigator.clipboard.readText());
    for (const part of ["Step 1: Day +1", "Step 2: Day +7", "Step 3: Day +14", "1 day overdue", "Friendly reminder: invoice INV-1042", "Final notice: invoice INV-1042 remains unpaid", "Text message:"]) {
      assert.ok(txt.includes(part), part);
    }
  }
  assert.match(await page.locator("#guard-note").textContent(), /no draft adds late fees, interest, or consequences/);
  const FEE = /\b(late fee|interest|penalt|consequence)/i;
  let drafts = await allDraftText(page);
  assert.equal(FEE.test(drafts), false, drafts);
  await page.check("#headsup");
  drafts = await allDraftText(page);
  assert.equal(FEE.test(drafts), false, drafts);
  assert.equal(GUARDRAIL.test(drafts), false, drafts);
  const items = await page.$$eval("#checklist li", (lis) => lis.map((li) => li.getAttribute("data-ok") + " " + li.textContent));
  assert.equal(items.length, 6);
  assert.ok(items.every((x) => x.startsWith("yes ")), items.join(" | "));
  await page.fill("#amount", "");
  const amountItem = await page.$$eval("#checklist li", (lis) => lis.map((li) => li.textContent).find((x) => x.includes("Amount")));
  assert.ok(amountItem.startsWith("Check:"), amountItem);
  await page.fill("#terms", "Per our signed agreement, the late fee is the amount stated in that agreement.");
  assert.match(await page.locator("#guard-note").textContent(), /exactly as you typed them/);
  assert.ok((await page.inputValue("#body-3")).includes("Per our signed agreement, the late fee is the amount stated in that agreement."));
  assert.deepEqual(page.__errors, []);
  await page.__context.close();
});

test("escalating Final Notice keeps the anti-threat guardrail", async () => {
  const page = await open();
  await fill(page);
  assert.equal(await page.locator('#drafts .step[data-step="3"]').getAttribute("data-tone"), "final");
  const step3 = await page.$$eval('.step[data-step="3"] textarea', (t) => t.map((x) => x.value).join("\n"));
  assert.equal(GUARDRAIL.test(step3), false, step3);
  assert.equal(/\b(late fee|interest|penalt)/i.test(step3), false, step3);
  assert.match(step3, /still unpaid as of/);
  const href = decodeURIComponent(await page.locator("#mailto-3").getAttribute("href"));
  assert.equal(GUARDRAIL.test(href), false, href);
  assert.deepEqual(page.__errors, []);
  await page.__context.close();
});

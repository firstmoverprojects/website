// Trial and Subscription Cancel-By Tracker: static checks plus a headless browser run.
// Fixtures are made up. The page must keep the list in this browser only and must
// render imported text as plain text.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium, isAllowedAnalyticsUrl } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PAGE = "tools/trial-cancel-tracker/index.html";
const URL_PATH = "/tools/trial-cancel-tracker/";
const KEY = "fmp-trial-cancel-tracker-v1";
const HOUSE = "Thanks for your time. If this isn't right for you, please share it with someone it could help.";
const read = (rel) => readFileSync(path.join(ROOT, rel), "utf8");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8"
};

test("page has the canonical, logo social image, WebApplication JSON-LD and no FAQPage", () => {
  const html = read(PAGE);
  assert.ok(html.includes('<link rel="canonical" href="https://firstmoverprojects.com/tools/trial-cancel-tracker/">'));
  assert.ok(html.includes('<meta property="og:image" content="https://firstmoverprojects.com/assets/fmp-logo-460.png">'));
  assert.ok(html.includes('"@type": "WebApplication"'));
  assert.equal(html.includes("FAQPage"), false);
  assert.equal(/<a\b[^>]*gumroad/i.test(html), false, "no paid kit links");
  assert.equal(/kit|\bbuy\b|checkout/i.test(html.replace(/<style>[\s\S]*?<\/style>/, "").replace(/<script[\s\S]*?<\/script>/g, "")), false, "no kit pricing or buy buttons");
  assert.match(html, /data-goatcounter="https:\/\/firstmoverprojects\.goatcounter\.com\/count"/);
  assert.match(html, /function trackGumroadClick/);
});

test("page carries every required Risk disclosure and the house line", () => {
  const html = read(PAGE);
  assert.ok(html.includes("saved only in this browser"), "privacy: this browser");
  assert.equal(/this browser tab/i.test(html), false, "must not say this browser tab");
  assert.ok(html.includes("Nothing is uploaded"));
  assert.ok(html.includes("Do not enter card or bank numbers or passwords."));
  assert.ok(html.includes("creates an .ics calendar file for your own calendar app"));
  assert.ok(html.includes("does not send push or email alerts"));
  assert.ok(html.includes("does not cancel subscriptions automatically"));
  assert.ok(html.includes("Not affiliated with or endorsed by any listed service."));
  assert.ok(html.includes("General guidance, not legal, tax or IT advice."));
  assert.ok(html.includes(HOUSE));
});

test("page renders with safe DOM APIs only and collects no sensitive fields", () => {
  const html = read(PAGE);
  const withoutGc = html
    .replace(/<script data-goatcounter="[\s\S]*?<\/script>\s*/g, "")
    .replace(/<script>\s*\(function \(\) \{[\s\S]*?function trackGumroadClick[\s\S]*?<\/script>\s*/g, "");
  for (const src of [withoutGc, read("tools/trial-cancel-tracker/app.js")]) {
    for (const bad of ["innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "eval(", "new Function"]) {
      assert.equal(src.includes(bad), false, "unsafe API: " + bad);
    }
    assert.equal(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(src), false, "no network calls outside analytics helper");
  }
  const inputs = [...html.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)].map((m) => m[0]).join("\n");
  assert.equal(/card|bank|routing|ssn|tax.?id|password|account/i.test(inputs), false, "no sensitive fields");
  assert.ok(read("tools/trial-cancel-tracker/app.js").includes("localStorage"));
});

test("no em-dashes, en-dashes, or personal names in the new files and added lines", () => {
  const dash = /[\u2013\u2014]/;
  const names = new RegExp("\\b(" + "Dan" + "no|" + "Chris" + "tine)\\b", "i");
  for (const rel of [PAGE, "tools/trial-cancel-tracker/app.js", "tests/trial-cancel-tracker.test.mjs"]) {
    assert.equal(dash.test(read(rel)), false, rel + " has a dash");
    assert.equal(names.test(read(rel)), false, rel + " has a name");
  }
  for (const line of read("tools/index.html").split("\n").concat(read("sitemap.xml").split("\n"))) {
    if (/trial-cancel-tracker|Cancel-By Tracker|cancel by\. See days left/.test(line)) {
      assert.equal(dash.test(line), false, "added line has a dash: " + line);
      assert.equal(names.test(line), false, "added line has a name: " + line);
    }
  }
});

test("sitemap and tools index list the tracker", () => {
  const sitemap = read("sitemap.xml");
  assert.equal(sitemap.split("<loc>https://firstmoverprojects.com/tools/trial-cancel-tracker/</loc>").length - 1, 1);
  assert.match(sitemap, /<loc>https:\/\/firstmoverprojects\.com\/tools\/trial-cancel-tracker\/<\/loc>\s*<lastmod>2026-12-25<\/lastmod>/);
  const index = read("tools/index.html");
  assert.ok(index.includes('href="/tools/trial-cancel-tracker/"'));
  assert.ok(index.includes('id="trial-cancel-tracker-card"'));
});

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
let tmp;

before(async () => {
  ({ server, origin } = await startServer());
  const chromium = await importChromium();
  browser = await chromium.launch(chromiumLaunchOptions(["--disable-background-networking"]));
  tmp = mkdtempSync(path.join(tmpdir(), "trial-cancel-tracker-"));
});

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

async function newPage() {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const page = await context.newPage();
  const external = [];
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("request", (req) => {
    const url = req.url();
    if (/^https?:/i.test(url) && !url.startsWith(origin) && !isAllowedAnalyticsUrl(url)) external.push(url);
  });
  page.on("dialog", (d) => d.accept());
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
  const response = await page.goto(origin + URL_PATH, { waitUntil: "load" });
  assert.equal(response.status(), 200);
  return { context, page, external, errors };
}

function shift(days) {
  return (async () => days);
}

async function dateFromToday(page, days) {
  return page.evaluate((n) => {
    const d = new Date();
    const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    const p = (x) => (x < 10 ? "0" : "") + x;
    return t.getFullYear() + "-" + p(t.getMonth() + 1) + "-" + p(t.getDate());
  }, days);
}
void shift;

async function addItem(page, { name, date, cycle, amount, notes }) {
  await page.fill("#f-name", name);
  await page.fill("#f-date", date);
  await page.selectOption("#f-cycle", cycle);
  await page.fill("#f-amount", String(amount));
  await page.fill("#f-notes", notes || "");
  await page.click("#save-btn");
}

async function downloadText(page, click) {
  const pending = page.waitForEvent("download");
  await click();
  const dl = await pending;
  return { name: dl.suggestedFilename(), text: readFileSync(await dl.path(), "utf8") };
}

const names = (page) => page.$$eval("#item-list .item-name", (els) => els.map((e) => e.textContent));

test("browser: add, edit, delete, countdown badges, totals, sorting and persistence", async () => {
  const { context, page, external, errors } = await newPage();
  try {
    assert.equal(await page.locator("#empty-note").isVisible(), true);
    const past = await dateFromToday(page, -2);
    const today = await dateFromToday(page, 0);
    const soon = await dateFromToday(page, 3);
    const later = await dateFromToday(page, 10);

    await addItem(page, { name: "Sample Video Plan", date: later, cycle: "monthly", amount: 15.49 });
    await addItem(page, { name: "Sample Music App", date: soon, cycle: "annual", amount: 59.88, notes: "Yearly plan" });
    await addItem(page, { name: "Sample Cloud Drive", date: today, cycle: "monthly", amount: 9.99 });
    await addItem(page, { name: "Sample Design Trial", date: past, cycle: "trial", amount: 12 });
    assert.equal(await page.locator("#item-list .item").count(), 4);

    // Sorted by urgency by default: soonest cancel-by first.
    assert.deepEqual(await names(page), ["Sample Design Trial", "Sample Cloud Drive", "Sample Music App", "Sample Video Plan"]);
    const badges = await page.$$eval("#item-list .countdown", (els) => els.map((e) => e.textContent));
    assert.deepEqual(badges, ["Past due (2 days ago)", "Due today", "3 days left", "10 days left"]);

    // Totals: monthly 15.49 + 9.99 + 59.88/12 = 30.47; annual = that times 12 = 365.64; trial 12.
    assert.equal(await page.textContent("#total-monthly"), "$30.47");
    assert.equal(await page.textContent("#total-annual"), "$365.64");
    assert.equal(await page.textContent("#total-trial"), "$12.00");

    await page.selectOption("#sort-by", "amount");
    assert.deepEqual(await names(page), ["Sample Music App", "Sample Video Plan", "Sample Design Trial", "Sample Cloud Drive"]);
    await page.selectOption("#sort-by", "urgency");
    assert.deepEqual(await names(page), ["Sample Design Trial", "Sample Cloud Drive", "Sample Music App", "Sample Video Plan"]);

    // Persistence in localStorage across a reload.
    const stored = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    assert.equal(stored.version, 2);
    assert.equal(stored.items.length, 4);
    await page.reload({ waitUntil: "load" });
    assert.equal(await page.locator("#item-list .item").count(), 4);
    assert.equal(await page.textContent("#total-monthly"), "$30.47");

    // Edit.
    await page.click('button[aria-label="Edit: Sample Video Plan"]');
    assert.equal(await page.inputValue("#f-name"), "Sample Video Plan");
    await page.fill("#f-amount", "20");
    await page.click("#save-btn");
    assert.equal(await page.locator("#item-list .item").count(), 4);
    assert.equal(await page.textContent("#total-monthly"), "$34.98");
    await page.reload({ waitUntil: "load" });
    assert.equal(await page.textContent("#total-monthly"), "$34.98");

    // Delete.
    await page.click('button[aria-label="Delete: Sample Design Trial"]');
    assert.deepEqual(await names(page), ["Sample Cloud Drive", "Sample Music App", "Sample Video Plan"]);
    assert.equal(await page.textContent("#total-trial"), "$0.00");

    // Invalid input is rejected.
    await page.fill("#f-name", "");
    await page.click("#save-btn");
    assert.equal(await page.locator("#form-error").isVisible(), true);
    assert.equal(await page.locator("#item-list .item").count(), 3);

    assert.deepEqual(external, [], "no external requests");
    assert.deepEqual(errors, [], "no page errors");
  } finally {
    await context.close();
  }
});

test("browser: sample items use fictional labels and disclosures are visible", async () => {
  const { context, page } = await newPage();
  try {
    await page.click("#sample-btn");
    const list = await names(page);
    assert.ok(list.length >= 3);
    for (const n of list) assert.match(n, /^Sample /);
    await page.click("#sample-btn");
    assert.equal((await names(page)).length, list.length, "samples are not duplicated");
    const text = await page.evaluate(() => document.body.innerText);
    for (const s of [
      "saved only in this browser",
      "Nothing is uploaded",
      "Do not enter card or bank numbers or passwords.",
      "creates an .ics calendar file for your own calendar app",
      "does not send push or email alerts",
      "does not cancel subscriptions automatically",
      "Not affiliated with or endorsed by any listed service.",
      "General guidance, not legal, tax or IT advice.",
      HOUSE
    ]) assert.ok(text.includes(s), "visible: " + s);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, "no horizontal overflow at 390px: " + overflow);
  } finally {
    await context.close();
  }
});

function unfold(ics) {
  return ics.replace(/\r\n[ \t]/g, "");
}

test("browser: .ics export for one item and for all items is valid RFC 5545", async () => {
  const { context, page } = await newPage();
  try {
    const d1 = await dateFromToday(page, 2);
    const d2 = await dateFromToday(page, 9);
    await addItem(page, { name: "Sample Cloud Drive, Plus; Plan", date: d1, cycle: "monthly", amount: 9.99, notes: "Line one\nLine two" });
    await addItem(page, { name: "Sample Video Plan With A Very Long Name That Forces Line Folding In The Calendar File Output", date: d2, cycle: "annual", amount: 59.88 });

    const one = await downloadText(page, () => page.click('button[aria-label="Calendar file: Sample Cloud Drive, Plus; Plan"]'));
    assert.match(one.name, /\.ics$/);
    assert.ok(one.text.startsWith("BEGIN:VCALENDAR\r\n"));
    assert.ok(one.text.endsWith("END:VCALENDAR\r\n"));
    assert.equal(/[^\r]\n/.test(one.text), false, "CRLF line endings");
    const u1 = unfold(one.text);
    assert.ok(u1.includes("VERSION:2.0\r\n"));
    assert.match(u1, /PRODID:/);
    assert.equal(u1.split("BEGIN:VEVENT").length - 1, 1);
    assert.ok(u1.includes("DTSTART;VALUE=DATE:" + d1.replace(/-/g, "")));
    assert.match(u1, /DTSTAMP:\d{8}T\d{6}Z\r\n/);
    assert.match(u1, /UID:[^\r\n]+\r\n/);
    assert.ok(u1.includes("SUMMARY:Cancel by today: Sample Cloud Drive\\, Plus\\; Plan"));
    assert.ok(u1.includes("Line one\\nLine two"));

    const all = await downloadText(page, () => page.click("#ics-all"));
    const u2 = unfold(all.text);
    assert.equal(u2.split("BEGIN:VEVENT").length - 1, 2);
    assert.equal(u2.split("END:VEVENT").length - 1, 2);
    assert.ok(u2.includes("DTSTART;VALUE=DATE:" + d2.replace(/-/g, "")));
    for (const line of all.text.split("\r\n")) {
      assert.ok(Buffer.byteLength(line, "utf8") <= 75, "folded line too long: " + line);
    }
    for (const key of ["UID", "DTSTAMP", "DTSTART", "SUMMARY"]) {
      assert.ok(u2.includes(key), key);
    }
  } finally {
    await context.close();
  }
});

test("browser: JSON export and import round trip, strict validation, and XSS payload stays plain text", async () => {
  const { context, page, errors } = await newPage();
  try {
    const d1 = await dateFromToday(page, 4);
    await addItem(page, { name: "Sample Cloud Drive", date: d1, cycle: "monthly", amount: 9.99, notes: "n1" });
    await addItem(page, { name: "Sample Video Plan", date: d1, cycle: "annual", amount: 59.88 });
    const exported = await downloadText(page, () => page.click("#json-export"));
    assert.match(exported.name, /\.json$/);
    const data = JSON.parse(exported.text);
    assert.equal(data.version, 2);
    assert.equal(data.items.length, 2);

    await page.click("#clear-all");
    assert.equal(await page.locator("#item-list .item").count(), 0);
    const good = path.join(tmp, "good.json");
    writeFileSync(good, exported.text);
    await page.setInputFiles("#json-import", good);
    await page.waitForFunction(() => document.querySelectorAll("#item-list .item").length === 2);
    assert.deepEqual((await names(page)).sort(), ["Sample Cloud Drive", "Sample Video Plan"]);
    assert.match(await page.textContent("#import-status"), /Imported 2 items/);

    // XSS payload in imported name and notes is rendered as text and never executed.
    const payload = '<img src=x onerror="window.__xss=1">';
    const xss = path.join(tmp, "xss.json");
    writeFileSync(xss, JSON.stringify({ app: "fmp-trial-cancel-tracker", version: 1, items: [
      { id: "x1", name: payload, cancelBy: d1, cycle: "monthly", amount: 1, notes: "<script>window.__xss=2<\/script><svg onload=window.__xss=3>" }
    ] }));
    await page.setInputFiles("#json-import", xss);
    await page.waitForFunction(() => document.querySelectorAll("#item-list .item").length === 1);
    assert.equal(await page.textContent("#item-list .item-name"), payload);
    assert.equal(await page.locator("#item-list img, #item-list svg, #item-list script").count(), 0);
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    await page.click('button[data-action="edit"]');
    assert.equal(await page.inputValue("#f-name"), payload);
    await page.click("#cancel-edit");

    // Strict validation: bad files are rejected and the list is unchanged.
    await page.click("#clear-all");
  await addItem(page, { name: "Sample Music App", date: d1, cycle: "annual", amount: 5 });
  const badFiles = {
      "notjson.json": "{nope",
      "badcycle.json": JSON.stringify({ version: 1, items: [{ name: "A", cancelBy: d1, cycle: "daily", amount: 1 }] }),
      "baddate.json": JSON.stringify({ version: 1, items: [{ name: "A", cancelBy: "2026-02-30", cycle: "monthly", amount: 1 }] }),
      "badamount.json": JSON.stringify({ version: 1, items: [{ name: "A", cancelBy: d1, cycle: "monthly", amount: "5" }] }),
      "extra.json": JSON.stringify({ version: 1, items: [{ name: "A", cancelBy: d1, cycle: "monthly", amount: 5, card: "x" }] }),
      "version.json": JSON.stringify({ version: 3, items: [] }),
      "array.json": JSON.stringify([{ name: "A" }])
    };
    for (const [file, text] of Object.entries(badFiles)) {
      const p = path.join(tmp, file);
      writeFileSync(p, text);
      await page.setInputFiles("#json-import", p);
      await page.waitForFunction(() => /not changed/.test(document.getElementById("import-status").textContent));
      assert.equal(await page.locator("#item-list .item").count(), 1, file);
      assert.equal(await page.textContent("#item-list .item-name"), "Sample Music App", file);
    }
    assert.deepEqual(errors, [], "no page errors");
  } finally {
    await context.close();
  }
});

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function shortDate(s, today) {
  let out = MONTHS[+s.slice(5, 7) - 1] + " " + +s.slice(8, 10);
  if (s.slice(0, 4) !== today.slice(0, 4)) out += ", " + s.slice(0, 4);
  return out;
}

async function addRenewal(page, { name, renewal, notice, cycle, amount }) {
  await page.fill("#f-name", name);
  await page.selectOption("#f-mode", "renewal");
  await page.fill("#f-renewal", renewal);
  await page.fill("#f-notice", String(notice ?? 0));
  await page.selectOption("#f-cycle", cycle);
  await page.fill("#f-amount", String(amount));
  await page.click("#save-btn");
}

const rowFor = (page, name) => page.locator("#item-list .item").filter({ has: page.getByText(name, { exact: true }) });

test("browser: safety buffer default 2 (0 to 14) and renewal minus notice minus buffer math on each row", async () => {
  const { context, page, errors } = await newPage();
  try {
    assert.equal(await page.inputValue("#buffer-days"), "2");
    assert.equal(await page.getAttribute("#buffer-days", "max"), "14");
    assert.equal(await page.getAttribute("#buffer-days", "min"), "0");
    const today = await dateFromToday(page, 0);
    const renewal = await dateFromToday(page, 10);
    await addRenewal(page, { name: "Sample Stream Trial", renewal, notice: 3, cycle: "monthly", amount: 10 });
    const cb = await dateFromToday(page, 5); // 10 - 3 - 2
    const row = rowFor(page, "Sample Stream Trial");
    assert.ok((await row.locator(".item-detail").textContent()).startsWith("Cancel by " + cb + " |"));
    assert.equal(await row.locator(".item-math").textContent(),
      "Renewal or trial end " + shortDate(renewal, today) + ", notice 3 days, buffer 2 days, cancel by " + shortDate(cb, today) + " (5 days left)");

    // Direct cancel-by entry still works and says so.
    const direct = await dateFromToday(page, 4);
    await addItem(page, { name: "Sample Direct Plan", date: direct, cycle: "monthly", amount: 5 });
    assert.equal(await rowFor(page, "Sample Direct Plan").locator(".item-math").textContent(),
      "Cancel-by date entered directly: cancel by " + shortDate(direct, today) + " (4 days left)");

    // Change buffer to 5: new renewal items use 5, saved item keeps its buffer 2.
    await page.fill("#buffer-days", "5");
    await page.dispatchEvent("#buffer-days", "change");
    await addRenewal(page, { name: "Sample News Trial", renewal, notice: 0, cycle: "annual", amount: 30 });
    const cb5 = await dateFromToday(page, 5);
    assert.ok((await rowFor(page, "Sample News Trial").locator(".item-math").textContent()).includes("buffer 5 days"));
    assert.ok((await rowFor(page, "Sample News Trial").locator(".item-detail").textContent()).startsWith("Cancel by " + cb5 + " |"));
    assert.ok((await rowFor(page, "Sample Stream Trial").locator(".item-math").textContent()).includes("buffer 2 days"));

    // Out of range buffer is rejected and the old value stays.
    await page.fill("#buffer-days", "15");
    await page.dispatchEvent("#buffer-days", "change");
    assert.equal(await page.inputValue("#buffer-days"), "5");
    assert.match(await page.textContent("#buffer-status"), /0 to 14/);
    await page.fill("#buffer-days", "0");
    await page.dispatchEvent("#buffer-days", "change");
    assert.equal(await page.inputValue("#buffer-days"), "0");

    // Buffer persists across reload.
    await page.reload({ waitUntil: "load" });
    assert.equal(await page.inputValue("#buffer-days"), "0");
    assert.equal(await page.locator("#item-list .item").count(), 3);
    assert.ok((await rowFor(page, "Sample Stream Trial").locator(".item-math").textContent()).includes("notice 3 days, buffer 2 days"));
    assert.deepEqual(errors, [], "no page errors");
  } finally {
    await context.close();
  }
});

test("browser: status Active / Cancelled / Keeping, saved per year, and totals count Active only", async () => {
  const { context, page, errors } = await newPage();
  try {
    const d = await dateFromToday(page, 6);
    await addItem(page, { name: "Sample Video Plan", date: d, cycle: "monthly", amount: 10 });
    await addItem(page, { name: "Sample Music App", date: d, cycle: "annual", amount: 60 });
    await addItem(page, { name: "Sample News Weekly", date: d, cycle: "weekly", amount: 3 });
    const opts = await rowFor(page, "Sample Video Plan").locator("select.status-select option").allTextContents();
    assert.deepEqual(opts, ["Active", "Cancelled", "Keeping"]);
    assert.equal(await page.textContent("#total-annual"), "$336.00"); // 120 + 60 + 156

    await rowFor(page, "Sample Music App").locator("select.status-select").selectOption("cancelled");
    assert.equal(await page.textContent("#total-saved"), "$60.00");
    assert.equal(await page.textContent("#total-annual"), "$276.00");
    assert.equal(await rowFor(page, "Sample Music App").locator(".badge.status").textContent(), "Cancelled");

    await rowFor(page, "Sample News Weekly").locator("select.status-select").selectOption("keeping");
    assert.equal(await page.textContent("#total-saved"), "$60.00");
    assert.equal(await page.textContent("#total-annual"), "$120.00");
    assert.equal(await page.textContent("#week-yearly"), "$120.00");
    assert.equal(await page.textContent("#year-active"), "$120.00");

    await page.reload({ waitUntil: "load" });
    assert.equal(await rowFor(page, "Sample Music App").locator("select.status-select").inputValue(), "cancelled");
    assert.equal(await rowFor(page, "Sample News Weekly").locator("select.status-select").inputValue(), "keeping");
    assert.equal(await page.textContent("#total-saved"), "$60.00");

    // Yearly cost view sorted by yearly cost, highest first.
    const order = await page.$$eval("#yearly-body tr .y-name", (els) => els.map((e) => e.textContent));
    assert.deepEqual(order, ["Sample News Weekly", "Sample Video Plan", "Sample Music App"]);

    // All-items calendar file leaves out cancelled items.
    const all = await downloadText(page, () => page.click("#ics-all"));
    assert.equal(all.text.split("BEGIN:VEVENT").length - 1, 2);
    assert.equal(all.text.includes("Sample Music App"), false);
    assert.deepEqual(errors, [], "no page errors");
  } finally {
    await context.close();
  }
});

test("browser: weekly cycle in totals and Due this week strip with overdue count", async () => {
  const { context, page, errors } = await newPage();
  try {
    assert.deepEqual(await page.$$eval("#f-cycle option", (els) => els.map((e) => e.value)), ["weekly", "monthly", "annual", "trial"]);
    await addItem(page, { name: "Sample News Weekly", date: await dateFromToday(page, 3), cycle: "weekly", amount: 3 });
    assert.equal(await page.textContent("#total-annual"), "$156.00");
    assert.equal(await page.textContent("#total-monthly"), "$13.00");
    await addItem(page, { name: "Sample Cloud Drive", date: await dateFromToday(page, 7), cycle: "monthly", amount: 9.99 });
    await addItem(page, { name: "Sample Video Plan", date: await dateFromToday(page, 8), cycle: "monthly", amount: 15.49 });
    await addItem(page, { name: "Sample Design Trial", date: await dateFromToday(page, -1), cycle: "trial", amount: 12 });
    await addItem(page, { name: "Sample Old Plan", date: await dateFromToday(page, -4), cycle: "monthly", amount: 7 });
    // Next 7 days: weekly (3) + cloud drive (9.99) = 12.99 across 2 items. Day 8 is outside.
    assert.equal(await page.textContent("#week-count"), "2");
    assert.equal(await page.textContent("#week-total"), "$12.99");
    assert.equal(await page.textContent("#week-overdue"), "2");
    // Yearly cost of active items: 156 + 9.99*12 + 15.49*12 + 7*12 = 545.76 (one-time trial not counted).
    assert.equal(await page.textContent("#week-yearly"), "$545.76");

    // Cancelled items drop out of the strip.
    await rowFor(page, "Sample Design Trial").locator("select.status-select").selectOption("cancelled");
    assert.equal(await page.textContent("#week-overdue"), "1");
    await page.selectOption("#sort-by", "yearly");
    assert.equal((await names(page))[0], "Sample Video Plan");
    assert.deepEqual(errors, [], "no page errors");
  } finally {
    await context.close();
  }
});

test("browser: CSV export next to JSON export, with formula injection neutralized", async () => {
  const { context, page, errors } = await newPage();
  try {
    const d = await dateFromToday(page, 5);
    const evil = "=CMD|'/C calc'!A0";
    await addItem(page, { name: evil, date: d, cycle: "monthly", amount: 1, notes: "@SUM(1,2)" });
    await addItem(page, { name: "+Plus Plan", date: d, cycle: "weekly", amount: 2, notes: "-minus" });
    await addItem(page, { name: "Sample Cloud Drive", date: d, cycle: "annual", amount: 60, notes: "plain, with comma" });
    const csv = await downloadText(page, () => page.click("#csv-export"));
    assert.match(csv.name, /\.csv$/);
    const lines = csv.text.split("\r\n").filter(Boolean);
    assert.equal(lines[0], "name,status,cycle,amount,date_mode,renewal_or_trial_end,notice_days,buffer_days,cancel_by,days_left,yearly_cost,notes");
    assert.equal(lines.length, 4);
    assert.ok(csv.text.includes("'" + evil + ","), "formula name prefixed with a single quote: " + csv.text);
    assert.ok(csv.text.includes('"\'@SUM(1,2)"'), "at-sign notes prefixed and quoted");
    assert.ok(csv.text.includes("'+Plus Plan,"));
    assert.ok(csv.text.includes(",'-minus"));
    assert.ok(csv.text.includes('Sample Cloud Drive,Active,Annual,60.00,cancel-by date,,,,' + d + ',5,60.00,"plain, with comma"'));
    for (const line of lines.slice(1)) {
      for (const cell of line.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []) {
        const value = cell.replace(/,$/, "").replace(/^"|"$/g, "");
        assert.equal(/^[=+\-@\t\r]/.test(value), false, "unsafe cell: " + value);
      }
    }
    // JSON export still works beside it.
    const json = await downloadText(page, () => page.click("#json-export"));
    assert.equal(JSON.parse(json.text).items.length, 3);
    assert.deepEqual(errors, [], "no page errors");
  } finally {
    await context.close();
  }
});

test("browser: Print button uses print CSS and hides controls", async () => {
  const { context, page, errors } = await newPage();
  try {
    await addItem(page, { name: "Sample Cloud Drive", date: await dateFromToday(page, 5), cycle: "monthly", amount: 9.99 });
    assert.equal(await page.locator("#print-btn").isVisible(), true);
    await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
    await page.click("#print-btn");
    assert.equal(await page.evaluate(() => window.__printed), 1);
    const html = read(PAGE);
    assert.match(html, /@media print\{/);
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator("#item-form").isVisible(), false);
    assert.equal(await page.locator("#print-btn").isVisible(), false);
    assert.equal(await page.locator(".follow-bar").first().isVisible(), false);
    assert.equal(await page.locator("#item-list .item").first().isVisible(), true);
    assert.equal(await page.locator("#week-strip").isVisible(), true);
    assert.equal(await page.locator("#yearly-table").isVisible(), true);
    await page.emulateMedia({ media: "screen" });
    const text = await page.evaluate(() => document.body.innerText);
    assert.ok(text.includes("saved only in this browser"));
    assert.ok(text.includes("Not affiliated with or endorsed by any listed service."));
    assert.deepEqual(errors, [], "no page errors");
  } finally {
    await context.close();
  }
});

test("browser: old version 1 backups still import, and bad new fields are rejected", async () => {
  const { context, page } = await newPage();
  try {
    const d = await dateFromToday(page, 5);
    const v1 = path.join(tmp, "v1.json");
    writeFileSync(v1, JSON.stringify({ app: "fmp-trial-cancel-tracker", version: 1, items: [{ id: "a1", name: "Sample Old Backup", cancelBy: d, cycle: "monthly", amount: 4, notes: "" }] }));
    await page.setInputFiles("#json-import", v1);
    await page.waitForFunction(() => document.querySelectorAll("#item-list .item").length === 1);
    assert.equal(await rowFor(page, "Sample Old Backup").locator("select.status-select").inputValue(), "active");
    const bad = {
      "badstatus.json": JSON.stringify({ version: 2, items: [{ name: "A", cancelBy: d, cycle: "monthly", amount: 1, status: "gone" }] }),
      "badnotice.json": JSON.stringify({ version: 2, items: [{ name: "A", dateMode: "renewal", renewalDate: d, noticeDays: -1, cycle: "monthly", amount: 1 }] }),
      "badbuffer.json": JSON.stringify({ version: 2, buffer: 20, items: [] }),
      "badmismatch.json": JSON.stringify({ version: 2, items: [{ name: "A", dateMode: "renewal", renewalDate: d, cancelBy: d, noticeDays: 0, bufferDays: 2, cycle: "monthly", amount: 1 }] })
    };
    for (const [file, text] of Object.entries(bad)) {
      const p = path.join(tmp, file);
      writeFileSync(p, text);
      await page.evaluate(() => { document.getElementById("import-status").textContent = ""; });
      await page.setInputFiles("#json-import", p);
      await page.waitForFunction(() => /not changed/.test(document.getElementById("import-status").textContent));
      assert.equal(await page.textContent("#item-list .item-name"), "Sample Old Backup", file);
    }
  } finally {
    await context.close();
  }
});

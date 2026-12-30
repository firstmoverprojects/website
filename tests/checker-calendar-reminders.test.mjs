// Calendar reminder lines on the Amazon 2027 fee check and FIRE to IRIS check.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const COMBINED = "deadlines/deadlines.ics";
const COMBINED_SHA256 = "cc69d5419a346fb539ce181c508b4274f47cc9b22920d0c5ff385d8daabf1006";

const CASES = [
  {
    id: "fee",
    page: "tools/amazon-2027-fee-check/index.html",
    ics: "deadlines/amazon-fba-fees-20270115.ics",
    uid: "amazon-fba-fees-20270115@firstmoverprojects.com",
    deadline: "2027-01-15",
    line: "Want a reminder? Add Jan 15, 2027 to your calendar:",
    googleClick: "click-cal-google-fee",
    icsClick: "click-cal-ics-fee",
    icsHref: "/deadlines/amazon-fba-fees-20270115.ics",
    dates: "20270115/20270116",
    summary: "Most 2027 US Amazon FBA fee changes take effect",
    returnUrl: "https://firstmoverprojects.com/tools/amazon-2027-fee-check/?utm_source=calendar&utm_medium=reminder&utm_campaign=amazon_fee_2027",
    house: "Not affiliated with or endorsed by Amazon.",
    before: "2027-01-15T05:59:59.000Z",
    onDayStart: "2027-01-15T06:00:00.000Z",
    onDayEnd: "2027-01-16T05:59:59.000Z",
    after: "2027-01-16T06:00:00.000Z",
    reveal: async (page) => {
      await page.locator("#go").click();
      await page.locator("#results").waitFor({ state: "visible" });
    }
  },
  {
    id: "fire",
    page: "tools/fire-to-iris-check/index.html",
    ics: "deadlines/irs-1099-nec-20270201.ics",
    uid: "irs-1099-nec-20270201@firstmoverprojects.com",
    deadline: "2027-02-01",
    line: "Want a reminder? Add Feb 1, 2027 to your calendar:",
    googleClick: "click-cal-google-fire",
    icsClick: "click-cal-ics-fire",
    icsHref: "/deadlines/irs-1099-nec-20270201.ics",
    dates: "20270201/20270202",
    summary: "Form 1099-NEC for 2026 payments due February 1, 2027",
    returnUrl: "https://firstmoverprojects.com/tools/fire-to-iris-check/?utm_source=calendar&utm_medium=reminder&utm_campaign=fire_iris_2027",
    house: "Not affiliated with or endorsed by the IRS.",
    before: "2027-02-01T05:59:59.000Z",
    onDayStart: "2027-02-01T06:00:00.000Z",
    onDayEnd: "2027-02-02T05:59:59.000Z",
    after: "2027-02-02T06:00:00.000Z",
    reveal: async () => {}
  }
];

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function unfold(text) {
  const physical = text.replace(/\r\n/g, "\n").split("\n");
  const logical = [];
  for (const line of physical) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && logical.length) logical[logical.length - 1] += line.slice(1);
    else if (line !== "") logical.push(line);
  }
  return logical;
}

function eventsFrom(text) {
  const logical = unfold(text);
  const events = [];
  let current = null;
  let alarm = null;
  for (const line of logical) {
    if (line === "BEGIN:VEVENT") current = { lines: [], alarm: [] };
    else if (line === "BEGIN:VALARM") alarm = [];
    else if (line === "END:VALARM") {
      current.alarm = alarm;
      alarm = null;
    } else if (line === "END:VEVENT") {
      events.push(current);
      current = null;
    } else if (alarm) alarm.push(line);
    else if (current) current.lines.push(line);
  }
  return events;
}

function field(lines, name) {
  const hit = lines.find((line) => line.startsWith(name + ":") || line.startsWith(name + ";"));
  assert.ok(hit, name);
  return hit.slice(hit.indexOf(":") + 1);
}

function unescapeIcs(value) {
  return value.replace(/\\n/g, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");
}

function assertIcsBytes(rel) {
  const bytes = readFileSync(path.join(ROOT, rel));
  const text = bytes.toString("utf8");
  assert.equal(text.endsWith("\r\n"), true, rel + " CRLF ending");
  const stripped = text.replaceAll("\r\n", "");
  assert.equal(stripped.includes("\n"), false, rel + " bare LF");
  assert.equal(stripped.includes("\r"), false, rel + " bare CR");
  const physical = text.split("\r\n").slice(0, -1);
  for (let i = 0; i < physical.length; i += 1) {
    assert.ok(Buffer.byteLength(physical[i], "utf8") <= 75, rel + " line " + (i + 1) + " is " + Buffer.byteLength(physical[i], "utf8") + " octets");
  }
  return text;
}

function expectedDescription(original, spec) {
  return unescapeIcs(original) + "\nBack to the free check: " + spec.returnUrl + "\n" + spec.house;
}

test("combined deadlines.ics is unchanged and still holds both source events", () => {
  const text = assertIcsBytes(COMBINED);
  const events = eventsFrom(text);
  for (const spec of CASES) {
    const event = events.find((item) => field(item.lines, "UID") === spec.uid);
    assert.ok(event, spec.uid);
    assert.equal(field(event.lines, "SUMMARY"), spec.summary.replace(/,/g, "\\,"));
    assert.equal(event.alarm.includes("TRIGGER:-P7D"), true, spec.uid + " 7-day alarm");
    assert.equal(unescapeIcs(field(event.lines, "DESCRIPTION")).includes("Back to the free check:"), false);
  }
  assert.equal(text.includes("utm_campaign=amazon_fee_2027"), false);
  assert.equal(text.includes("utm_campaign=fire_iris_2027"), false);
  const hash = createHash("sha256").update(readFileSync(path.join(ROOT, COMBINED))).digest("hex");
  assert.equal(hash, COMBINED_SHA256);
});

for (const spec of CASES) {
  test(spec.id + " standalone ics copies the combined event and adds the return link", () => {
    const combinedEvent = eventsFrom(read(COMBINED)).find((item) => field(item.lines, "UID") === spec.uid);
    const standaloneText = assertIcsBytes(spec.ics);
    const standaloneEvents = eventsFrom(standaloneText);
    assert.equal(standaloneEvents.length, 1, spec.ics + " one event");
    const standalone = standaloneEvents[0];
    assert.equal(field(standalone.lines, "UID"), spec.uid);
    for (const name of ["DTSTAMP", "DTSTART", "DTEND", "SUMMARY", "URL", "TRANSP"]) {
      const combinedLine = combinedEvent.lines.find((line) => line.startsWith(name));
      const standaloneLine = standalone.lines.find((line) => line.startsWith(name));
      assert.equal(standaloneLine, combinedLine, spec.id + " " + name);
    }
    assert.deepEqual(standalone.alarm, combinedEvent.alarm);
    assert.equal(standalone.alarm.includes("TRIGGER:-P7D"), true);
    assert.equal(standalone.alarm.includes("ACTION:DISPLAY"), true);
    const original = field(combinedEvent.lines, "DESCRIPTION");
    const added = field(standalone.lines, "DESCRIPTION");
    assert.equal(unescapeIcs(added), expectedDescription(original, spec));
    assert.equal(unescapeIcs(added).endsWith(spec.house), true);
    const originalFields = combinedEvent.lines.filter((line) => !line.startsWith("DESCRIPTION:"));
    const standaloneFields = standalone.lines.filter((line) => !line.startsWith("DESCRIPTION:"));
    assert.deepEqual(standaloneFields, originalFields);
  });

  test(spec.id + " page has one calendar line, Google details, tracking, and ics href", () => {
    const html = read(spec.page);
    assert.equal(html.split(spec.line).length - 1, 1, spec.id + " one calendar line");
    assert.equal(html.split('id="cal-reminder"').length - 1, 1);
    assert.equal(html.split('data-goatcounter-click="' + spec.googleClick + '"').length - 1, 1);
    assert.equal(html.split('data-goatcounter-click="' + spec.icsClick + '"').length - 1, 1);
    assert.equal(html.includes('data-goatcounter-click="/' + spec.googleClick + '"'), false);
    assert.equal(html.includes('data-goatcounter-click="/' + spec.icsClick + '"'), false);
    assert.match(html, new RegExp('id="cal-ics" href="' + spec.icsHref.replace(/\./g, "\\.") + '"[^>]*data-goatcounter-click="' + spec.icsClick + '"'));
    const google = html.match(/id="cal-google" href="([^"]+)"/);
    assert.ok(google, spec.id + " google href");
    const href = google[1].replaceAll("&amp;", "&");
    const url = new URL(href);
    assert.equal(url.origin + url.pathname, "https://calendar.google.com/calendar/render");
    assert.equal(url.searchParams.get("action"), "TEMPLATE");
    assert.equal(url.searchParams.get("text"), spec.summary);
    assert.equal(url.searchParams.get("dates"), spec.dates);
    const combinedEvent = eventsFrom(read(COMBINED)).find((item) => field(item.lines, "UID") === spec.uid);
    assert.equal(url.searchParams.get("details"), expectedDescription(field(combinedEvent.lines, "DESCRIPTION"), spec));
    assert.equal(html.includes("fmp_test=1|utm_source=fmp_test_exclude"), true);
    assert.equal(html.includes("TEST-EXCLUDE/"), true);
  });
}

test("fee calendar line sits at the end of #per-unit; fire line sits under .kit-note", () => {
  const fee = read(CASES[0].page);
  const perUnit = fee.slice(fee.indexOf('id="per-unit"'), fee.indexOf('id="result-bridge"'));
  assert.equal(perUnit.includes('id="cal-reminder"'), true);
  assert.ok(perUnit.indexOf('id="per-unit-checked"') < perUnit.indexOf('id="cal-reminder"'));
  assert.equal((perUnit.match(/Want a reminder\?/g) || []).length, 1);
  const fire = read(CASES[1].page);
  const kitNoteAt = fire.indexOf('class="kit-note"');
  const calAt = fire.indexOf('id="cal-reminder"');
  const nextAt = fire.indexOf('id="next-irs"');
  const kitTopAt = fire.indexOf('id="kit-top"');
  assert.ok(kitTopAt > 0 && kitNoteAt > kitTopAt && calAt > kitNoteAt && nextAt > calAt);
  assert.equal((fire.match(/Want a reminder\?/g) || []).length, 1);
});

test("calendar lines stay visible through the deadline day in America/Chicago and hide after midnight", async () => {
  const chromium = await importChromium();
  const browser = await chromium.launch(chromiumLaunchOptions());
  try {
    for (const spec of CASES) {
      const stamps = [
        { when: spec.before, visible: true, label: "before" },
        { when: spec.onDayStart, visible: true, label: "on-start" },
        { when: spec.onDayEnd, visible: true, label: "on-end" },
        { when: spec.after, visible: false, label: "after" }
      ];
      for (const stamp of stamps) {
        const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
        const errors = [];
        page.on("pageerror", (err) => errors.push(String(err)));
        await page.clock.install({ time: new Date(stamp.when) });
        await page.clock.setFixedTime(new Date(stamp.when));
        await blockExternalOnPage(page);
        await page.goto(pathToFileURL(path.join(ROOT, spec.page)).href + "?fmp_test=1", { waitUntil: "load" });
        await spec.reveal(page);
        const reminder = page.locator("#cal-reminder");
        if (stamp.visible) {
          await reminder.waitFor({ state: "visible" });
          assert.equal(await reminder.innerText(), spec.line + " Google Calendar · Apple/Outlook (.ics)");
          const googleBox = await page.locator("#cal-google").boundingBox();
          const icsBox = await page.locator("#cal-ics").boundingBox();
          assert.ok(googleBox && googleBox.height >= 44, spec.id + " " + stamp.label + " google tap");
          assert.ok(icsBox && icsBox.height >= 44, spec.id + " " + stamp.label + " ics tap");
          assert.equal(await page.getAttribute("#cal-google", "data-goatcounter-click"), spec.googleClick);
          assert.equal(await page.getAttribute("#cal-ics", "data-goatcounter-click"), spec.icsClick);
        } else {
          assert.equal(await reminder.isHidden(), true, spec.id + " hidden after " + spec.deadline);
        }
        const stillOpen = await page.evaluate((when) => window.FMP_CAL_REMINDER.stillOpen(new Date(when)), stamp.when);
        assert.equal(stillOpen, stamp.visible, spec.id + " " + stamp.label + " stillOpen");
        const scroll = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          cw: document.documentElement.clientWidth
        }));
        assert.equal(scroll.sw, scroll.cw, spec.id + " " + stamp.label + " " + JSON.stringify(scroll));
        assert.deepEqual(errors, [], spec.id + " " + stamp.label);
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
});

test("calendar clicks send the tracking ids, and test visits prefix TEST-EXCLUDE", async () => {
  const chromium = await importChromium();
  const browser = await chromium.launch(chromiumLaunchOptions());
  try {
    for (const spec of CASES) {
      const live = await browser.newPage();
      await live.addInitScript(() => {
        window.__gc = [];
        window.goatcounter = {
          count: (payload) => {
            window.__gc.push(payload && payload.path);
          }
        };
        document.addEventListener("click", (ev) => {
          const node = ev.target && ev.target.closest ? ev.target.closest("a") : null;
          if (node) ev.preventDefault();
        }, true);
      });
      await blockExternalOnPage(live);
      await live.goto(pathToFileURL(path.join(ROOT, spec.page)).href, { waitUntil: "load" });
      await spec.reveal(live);
      await live.locator("#cal-google").click();
      await live.locator("#cal-ics").click();
      const livePaths = await live.evaluate(() => window.__gc.slice());
      assert.equal(livePaths.includes(spec.googleClick), true, spec.id + " google " + JSON.stringify(livePaths));
      assert.equal(livePaths.includes(spec.icsClick), true, spec.id + " ics " + JSON.stringify(livePaths));
      await live.close();

      const excluded = await browser.newPage();
      await excluded.addInitScript(() => {
        document.addEventListener("click", (ev) => {
          const node = ev.target && ev.target.closest ? ev.target.closest("a") : null;
          if (node) ev.preventDefault();
        }, true);
      });
      await blockExternalOnPage(excluded);
      await excluded.goto(pathToFileURL(path.join(ROOT, spec.page)).href + "?fmp_test=1", { waitUntil: "load" });
      await spec.reveal(excluded);
      await excluded.locator("#cal-google").click();
      await excluded.locator("#cal-ics").click();
      assert.equal(await excluded.getAttribute("#cal-google", "data-goatcounter-click"), "TEST-EXCLUDE/" + spec.googleClick);
      assert.equal(await excluded.getAttribute("#cal-ics", "data-goatcounter-click"), "TEST-EXCLUDE/" + spec.icsClick);
      await excluded.close();
    }
  } finally {
    await browser.close();
  }
});

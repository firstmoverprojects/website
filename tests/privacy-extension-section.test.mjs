// Extension section on the existing privacy page (Risk addendum 42c17ca3).
// Asserts the new section and that existing privacy copy was not dropped.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const THANKS = "Thanks for your time. If this isn't right for you, please share it with someone it could help.";
const PRIVACY = "This extension collects no data and makes no network calls. It stores one setting on your device: which cards you hid. Links you click open the official source or firstmoverprojects.com in your browser, and those sites follow their own privacy rules.";
const ADVICE = "General guidance, not legal, tax or IT advice.";
const CREDIT = "Made by First Mover Projects with AI coding tools.";
const AFFIL = "Not affiliated with or endorsed by OpenAI, Shopify, Amazon, Microsoft, Meta or the U.S. Postal Service.";
const EMAIL = "firstmoverprojects@gmail.com";

const MONTHS = {
  January: 0, February: 1, March: 2, April: 3, May: 4, June: 5,
  July: 6, August: 7, September: 8, October: 9, November: 10, December: 11
};

function notFuture(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const today = new Date();
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const u = new Date(y, m - 1, d);
  assert.ok(u <= t, "date must not be in the future: " + iso);
}

test("privacy.html keeps the existing policy and adds the extension section", () => {
  const html = readFileSync(new URL("../privacy.html", import.meta.url), "utf8");
  for (const heading of [
    "Privacy Policy",
    "Information we may collect",
    "How we use information",
    "Service providers",
    "Newsletter",
    "Site analytics",
    "Data retention",
    "Your choices",
    "Contact",
    "Small Business Deadline Countdown browser extension"
  ]) {
    assert.ok(html.includes(heading), "missing heading: " + heading);
  }
  assert.match(html, /id="newsletter"/);
  assert.match(html, /id="small-business-deadline-countdown"/);
  assert.ok(html.includes(PRIVACY));
  assert.ok(html.includes(ADVICE));
  assert.ok(html.includes(CREDIT));
  assert.ok(html.includes(AFFIL));
  assert.ok(html.includes(THANKS));
  assert.ok(html.includes("The only permission it asks for is storage."));
  assert.ok(html.includes("remember which deadline cards you"));
  assert.ok(html.includes("chose to hide"));
  assert.ok(html.includes("the Site analytics section on this page applies to that visit"));
  assert.ok(html.includes('href="mailto:' + EMAIL + '"'));
  assert.equal((html.match(/mailto:firstmoverprojects@gmail.com/g) || []).length, 3);
  assert.equal((html.match(/mailto:/g) || []).length, 3);
  assert.ok(html.includes("We count page visits with GoatCounter"));
  assert.ok(html.includes("sessionStorage"));
  assert.equal(/\u2014/.test(html), false);
  const ban = /danno|christine|curiofinch|c\.j\. crispin/i;
  assert.equal(ban.test(html), false);
  const m = html.match(/Last updated: ([A-Z][a-z]+) (\d{1,2}), (\d{4})/);
  assert.ok(m, "last updated line");
  const mon = MONTHS[m[1]];
  assert.notEqual(mon, undefined, m[1]);
  const iso = m[3] + "-" + String(mon + 1).padStart(2, "0") + "-" + String(Number(m[2])).padStart(2, "0");
  notFuture(iso);
  // The extension section comes before Contact, and Contact is still present.
  const extAt = html.indexOf('id="small-business-deadline-countdown"');
  const contactAt = html.lastIndexOf("<h2>Contact</h2>");
  assert.ok(extAt !== -1 && contactAt > extAt);
});

test("sitemap keeps the existing privacy.html URL and does not add a fragment", () => {
  const xml = readFileSync(new URL("../sitemap.xml", import.meta.url), "utf8");
  assert.ok(xml.includes("<loc>https://firstmoverprojects.com/privacy.html</loc>"));
  assert.equal(xml.includes("privacy.html#"), false);
  const m = xml.match(/<loc>https:\/\/firstmoverprojects\.com\/privacy\.html<\/loc>\s*<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/);
  assert.ok(m, "privacy lastmod");
  notFuture(m[1]);
});

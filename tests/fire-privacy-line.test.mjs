import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = () => readFileSync(new URL("../tools/fire-to-iris-check/index.html", import.meta.url), "utf8");
const count = (text, part) => text.split(part).length - 1;
const intro = "The check runs in your browser. Your answers and pasted header row are not uploaded. GoatCounter analytics records visits, checks and clicks, plus the referring page and any parameters in this page's address.";
const answer = "No. The check runs in your browser, and your answers and pasted header row are not uploaded. GoatCounter analytics records visits, checks, clicks and email signups, plus the referring page and any parameters in this page's address. Your browser saves the source tag from this page's address for this session and adds it to Gumroad links you open. The optional email form sends Brevo your email address, your consent, a signup source, a language setting and an anti-spam field. Do not paste real taxpayer names, Social Security numbers, EINs, or TCCs. Paste only column header names.";

test("FIRE intro describes local checks and GoatCounter analytics", () => {
  const html = read();
  assert.equal(count(html, "<p>" + intro + "</p>"), 1);
  assert.equal(count(html, "Runs entirely in your browser. Nothing is uploaded, stored or sent anywhere."), 0);
});

test("FIRE visible FAQ and JSON-LD give the same privacy answer", () => {
  const html = read();
  const question = "Does this page upload a 1099 CSV?";
  assert.equal(count(html, "<h3>" + question + "</h3>" + String.fromCharCode(10) + "<p>" + answer + "</p>"), 1);
  const found = [];
  const walk = (value) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") {
      if (value.name === question && value.acceptedAnswer) found.push(value.acceptedAnswer.text);
      Object.values(value).forEach(walk);
    }
  };
  const blocks = html.split("<script").slice(1);
  let parsed = 0;
  for (const block of blocks) {
    const tag = block.slice(0, block.indexOf(">"));
    if (!tag.includes('type="application/ld+json"')) continue;
    walk(JSON.parse(block.slice(block.indexOf(">") + 1, block.indexOf("<\/script>"))));
    parsed++;
  }
  assert.ok(parsed > 0);
  assert.deepEqual(found, [answer]);
  assert.equal(count(html, "No. It runs entirely in your browser. Nothing is uploaded, stored or sent anywhere."), 0);
  assert.equal(count(html, "Nothing is uploaded, stored or sent anywhere."), 0);
});

test("FIRE email form note describes what it sends and keeps the privacy link", () => {
  const html = read();
  const expected = "<p id=\"reminder-note\">The weekly First Mover Projects email includes a reminder before deadlines like this one. Double opt-in. Unsubscribe any time. This check stays in your browser. If you submit this form, your email address, your consent and basic signup details are sent to Brevo. GoatCounter counts form submissions. <a href=\"https://firstmoverprojects.com/privacy.html\">Privacy Policy</a>.</p>";
  assert.equal(count(html, expected), 1);
  assert.equal(count(html, "The form sends only the email address you type."), 0);
});

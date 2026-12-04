// Visible FAQ questions on the FIRE to IRIS check match the FAQPage JSON-LD.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const html = readFileSync(path.join(ROOT, "tools/fire-to-iris-check/index.html"), "utf8");

function plain(fragment) {
  return fragment.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

test("the FIRE page visible FAQ questions equal its JSON-LD questions", () => {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((block) => JSON.parse(block[1]));
  const pages = blocks.filter((item) => item["@type"] === "FAQPage");
  assert.equal(pages.length, 1);
  const faq = pages[0];
  assert.equal(faq.dateModified, "2026-12-04");
  const visibleFaq = html.slice(html.indexOf('id="faq"'), html.indexOf("</section>", html.indexOf('id="faq"')));
  const questions = [...visibleFaq.matchAll(/<h3>([\s\S]*?)<\/h3>\s*<p>([\s\S]*?)<\/p>/g)];
  assert.equal(questions.length, faq.mainEntity.length);
  assert.equal(questions.length, 9);
  assert.deepEqual(faq.mainEntity.map((item) => item.name), questions.map((item) => item[1]));
  faq.mainEntity.forEach((item, i) => {
    assert.equal(plain(item.acceptedAnswer.text), plain(questions[i][2]));
  });
  assert.equal(questions[1][1], "Is there a deadline to apply for an IRIS TCC?");
  assert.equal(questions[2][1], "Can I use my FIRE TCC in IRIS?");
  assert.equal(faq.mainEntity[1].acceptedAnswer.text, "The IRS does not publish a cutoff date, but it says an IRIS TCC application may take up to 45 days to process. Forms 1099-NEC for 2026 are due Feb 1, 2027, so if you e-file your own 1099s, apply by about Dec 18, 2026. That date is our math (45 days before Feb 1), not an IRS deadline.");
  assert.equal(faq.mainEntity[2].acceptedAnswer.text, "No. A FIRE TCC does not work in IRIS, so you need a separate IRIS TCC. The IRS says IRIS TCCs start with the letter D, while FIRE TCCs start with a number. If software or a provider files for you, ask whether they use their own IRIS TCC.");
  assert.match(questions[1][2], /<a href="https:\/\/www\.irs\.gov\/filing\/e-file-information-returns" rel="noopener noreferrer">may take up to 45 days<\/a>/);
  assert.match(questions[2][2], /<a href="https:\/\/www\.irs\.gov\/filing\/e-file-information-returns" rel="noopener noreferrer">The IRS says<\/a>/);
  assert.equal(/<[^>]+>/.test(faq.mainEntity[1].acceptedAnswer.text), false);
  assert.equal(/<[^>]+>/.test(faq.mainEntity[2].acceptedAnswer.text), false);
  const leadEnd = html.indexOf("</p>", html.indexOf('id="aeo-answer"'));
  const next = html.slice(leadEnd, html.indexOf('<p class="subhead">Free check in your browser.</p>'));
  assert.match(next, /^<\/p>\n<p>Next due date: 2026 Forms 1099-NEC go to recipients and the IRS by Feb 1, 2027 \(Jan 31 is a Sunday\)\. Source: <a href="https:\/\/www\.irs\.gov\/pub\/irs-pdf\/i1099mec\.pdf" rel="noopener noreferrer">IRS Instructions for Forms 1099-MISC and 1099-NEC<\/a>\.<\/p>\n$/);
});

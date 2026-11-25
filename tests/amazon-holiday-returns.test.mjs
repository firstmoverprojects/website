// The 2026 holiday-returns page, read on Nov 25, 2026.
// The November 1 setting question is no longer a future deadline, and the
// checked line names that read date. Visible FAQ text and FAQPage JSON-LD
// stay the same words.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PAGE = "deadlines/amazon-holiday-returns-2026.html";
const html = readFileSync(path.join(ROOT, PAGE), "utf8");
const HOUSE = "First Mover Projects, PO Box 98, Firth, NE 68358. firstmoverprojects@gmail.com. General guidance, not legal, tax or IT advice. Check the official sources for your case. Not affiliated with any vendor or agency named on this page. Names are used only to describe compatibility.";

function jsonBlocks(source) {
  return [...source.matchAll(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/g)].map((block) => JSON.parse(block[1]));
}

test("before November 1, 2026 is gone and the checked date is Nov 25, 2026", () => {
  assert.equal(html.includes("before November 1, 2026"), false);
  assert.match(html, /Checked November 25, 2026\./);
  assert.equal(html.includes("Checked October 30, 2026"), false);
  assert.equal(html.includes("Before the separate Nov 2 insurance change"), false);
  assert.match(html, /The separate Nov 2 insurance change already took effect\./);
  assert.equal(html.includes("\u2014"), false);
  assert.equal(html.includes(HOUSE), true);
});

test("visible FAQ and FAQPage JSON-LD use the same text, without official", () => {
  const blocks = jsonBlocks(html);
  const faq = blocks.find((item) => item["@type"] === "FAQPage");
  const article = blocks.find((item) => item["@graph"])["@graph"].find((item) => item["@type"] === "Article");
  assert.equal(faq.dateModified, "2026-11-25");
  assert.equal(article.dateModified, "2026-11-25");
  const questions = [...html.matchAll(/<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>/g)];
  assert.equal(questions.length, faq.mainEntity.length);
  faq.mainEntity.forEach((item, i) => {
    assert.equal(item.name, questions[i][1]);
    assert.equal(item.acceptedAnswer.text, questions[i][2]);
    assert.equal(/\bofficial\b/i.test(item.name + " " + item.acceptedAnswer.text), false);
  });
  assert.equal(faq.mainEntity.some((item) => item.name === "What is the return-by date for the 2026 Amazon holiday window?"), true);
  assert.equal(faq.mainEntity.some((item) => item.name === "Do sellers have to change a setting for the holiday return window?"), true);
});

test("the Deadline Finder card for this return window uses the same checked date", () => {
  const finder = readFileSync(path.join(ROOT, "deadlines/finder/index.html"), "utf8");
  const card = finder.split('id="amazon-holiday-returns"')[1].split("</article>")[0];
  assert.equal(card.includes("before November 1, 2026"), false);
  assert.equal(card.includes("Before the separate Nov 2"), false);
  assert.match(card, /Last checked Nov 25, 2026\./);
  assert.equal(card.includes("Last checked Oct 30, 2026"), false);
  const data = JSON.parse(finder.match(/<script type="application\/json" id="finder-data">([\s\S]*?)<\/script>/)[1]);
  const item = data.items.find((entry) => entry.id === "amazon-holiday-returns");
  assert.equal(JSON.stringify(item).includes("before November 1, 2026"), false);
  assert.equal(JSON.stringify(item).includes("Before the separate Nov 2"), false);
});

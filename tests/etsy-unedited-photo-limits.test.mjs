// Visible limits and the next-listing line on the Etsy unedited photo check.
// The sentences stay in the page body. They are not copied into JSON-LD.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PAGE = path.join(ROOT, "tools/etsy-photo-audit-check/index.html");
const html = readFileSync(PAGE, "utf8");

const LIMITS = "What this check can do: walk you through Etsy's unedited photo rule, one listing at a time. What it can't do: see your photos, promise Etsy will approve or keep a listing, or promise more views or sales. Etsy decides, and Etsy can change the rule. Not affiliated with or endorsed by Etsy.";
const FOLLOW = "Next step: check your next listing. Follow @FirstMoverProj on X for the next seller deadline.";
const HOUSE = "Thanks for your time. If this isn't right for you, please share it with someone it could help.";
const X_LINK = '<a href="https://x.com/FirstMoverProj" rel="noopener noreferrer">@FirstMoverProj</a>';

function plain(fragment) {
  return fragment
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function section(source, id) {
  const at = source.indexOf(`id="${id}"`);
  assert.notEqual(at, -1, id);
  const start = source.lastIndexOf("<", at);
  const openEnd = source.indexOf(">", start);
  const tag = source.slice(start + 1, openEnd).split(/\s/)[0];
  const open = "<" + tag;
  const close = `</${tag}>`;
  let depth = 1;
  let i = openEnd + 1;
  while (depth) {
    const nxtOpen = source.indexOf(open, i);
    const nxtClose = source.indexOf(close, i);
    assert.notEqual(nxtClose, -1, tag);
    const after = nxtOpen === -1 ? "" : source.slice(nxtOpen + open.length, nxtOpen + open.length + 1);
    if (nxtOpen !== -1 && nxtOpen < nxtClose && (after === " " || after === ">" || after === "/")) {
      depth += 1;
      i = nxtOpen + open.length;
    } else {
      depth -= 1;
      i = nxtClose + close.length;
    }
  }
  return source.slice(start, i);
}

test("the can and can't sentence is visible near the top note and under the result, not in JSON-LD", () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((match) => match[1]);
  assert.ok(scripts.length >= 1);
  for (const script of scripts) {
    assert.equal(script.includes(LIMITS), false);
    assert.equal(script.includes("What this check can do"), false);
  }
  const visible = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  assert.equal(visible.split(LIMITS).length - 1, 2);

  const noteAt = visible.indexOf('class="kit-note"');
  const topAt = visible.indexOf('id="check-limits"');
  const fitAt = visible.indexOf('id="is-this-for-you"');
  assert.ok(noteAt !== -1 && topAt > noteAt && topAt < fitAt);
  assert.equal(visible.slice(topAt, visible.indexOf("</p>", topAt)).includes(LIMITS), true);

  const card = section(visible, "result-cta");
  const underAt = card.indexOf(LIMITS);
  const disclaimerAt = card.indexOf("General guidance, not legal, tax or IT advice.");
  const thanksAt = card.indexOf(HOUSE);
  assert.ok(disclaimerAt !== -1 && underAt > disclaimerAt && underAt < thanksAt);
  assert.equal(card.split(LIMITS).length - 1, 1);
  assert.equal(card.split(HOUSE).length - 1, 1);
});

test("the result area ends with the next-listing follow line", () => {
  const visible = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  const results = section(visible, "results");
  assert.equal(plain(results).split(FOLLOW).length - 1, 1);
  assert.equal(results.split(X_LINK).length - 1, 1);
  assert.equal(results.includes('href="https://x.com/FirstMoverProj"'), true);
  const followAt = results.indexOf('<p class="next-listing" id="next-listing">');
  const priceAt = results.indexOf("The checklist button is at the top of this result.");
  const houseAt = results.indexOf(HOUSE);
  assert.ok(houseAt !== -1 && priceAt > houseAt && followAt > priceAt);
  assert.equal(plain(results.slice(followAt)), FOLLOW);
  assert.equal(results.split(HOUSE).length - 1, 1);
});

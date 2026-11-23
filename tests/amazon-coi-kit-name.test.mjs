// The Amazon COI doorway must use the same product name as the Gumroad checkout.
// The checkout URL slug stays amazon-1m-insurance-readiness-kit.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PAGE = "tools/amazon-coi-check/index.html";

function count(html, phrase) {
  return html.split(phrase).length - 1;
}

test("the Amazon COI doorway names the kit the way the Gumroad checkout does", () => {
  const html = readFileSync(path.join(ROOT, PAGE), "utf8");
  assert.equal(html.includes("Amazon COI Preparation Kit"), true, PAGE);
  assert.equal(count(html, "Readiness Kit"), 0, PAGE);
  assert.equal(count(html, "Amazon $1M insurance kit"), 0, PAGE);
});

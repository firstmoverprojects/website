// Buy links in the result card show only when the kit fits the result:
// Etsy photo check (mockup results only) and Amazon COI check (Yes, with text, not clean).
// Also covers the empty Etsy run and the COI no-text, clean, blank-name and name-not-found cases.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ETSY = pathToFileURL(path.join(ROOT, "tools/etsy-photo-audit-check/index.html")).href + "?fmp_test=1";
const COI = pathToFileURL(path.join(ROOT, "tools/amazon-coi-check/index.html")).href + "?fmp_test=1";
const HEADER = "title,photos,primary,variations,disclosure";

const ETSY_EMPTY_LEAD = "Because you have not checked a listing row, paste up to 10 listing rows, or fill in one listing with the toggles.";
const ETSY_FIX_LEAD = "Because this check found something to fix on your listing, start with the free next steps above.";
const ETSY_CLEAN_LEAD = "Because these checks did not find a problem on the rows you entered, there is nothing to fix from this check.";
const COI_NO_TEXT_LEAD = "Because no certificate text was pasted, there is nothing to check yet.";
const COI_NO_TEXT_STEP = "Paste the text of your certificate, then run the check again.";
const COI_CLEAN_LEAD = "Because the sunset clause is the only key term left to check by hand, start with this free step.";
const COI_SUNSET_STEP = "Ask your broker to confirm in writing there is no sunset clause (a COI usually doesn't show this).";
const COI_NAME_STEP = "Enter the legal entity name from your Seller Central Account Info, then run the check again.";

const CLEAN_COI = [
  "CERTIFICATE OF LIABILITY INSURANCE",
  "Insured: Sample Goods LLC",
  "Commercial general liability",
  "Form: Occurrence",
  "Each occurrence: $1,000,000",
  "General aggregate: $1,000,000",
  "Deductible: $5,000",
  "Additional insured: Amazon.com Services LLC and its affiliates and assignees",
  "30 days notice of cancellation"
].join("\n");

function visible(page, selector) {
  return page.evaluate((sel) => {
    const node = document.querySelector(sel);
    if (!node || node.hidden) return false;
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return false;
    return !!(node.offsetWidth || node.offsetHeight || node.getClientRects().length);
  }, selector);
}

async function etsyState(page) {
  return {
    problem: await page.locator("#result-problem").textContent(),
    lead: await page.locator("#result-kit-lead").textContent(),
    bridge: await visible(page, "#result-bridge"),
    kit: await visible(page, "#kit-result"),
    offer: await visible(page, "#kit-offer"),
    after: await visible(page, "#kit-after-click"),
    checked: await page.getAttribute("#results", "data-checked")
  };
}

async function coiState(page) {
  return {
    problem: await page.locator("#result-problem").textContent(),
    lead: await page.locator("#result-kit-lead").textContent(),
    bridge: await visible(page, "#result-bridge"),
    kit: await visible(page, "#kit-result"),
    refund: await visible(page, "#kit-refund"),
    nofit: await visible(page, "#nofit-next"),
    next: await page.locator("#nofit-next-text").textContent()
  };
}

function assertEtsyHidden(state, label) {
  assert.equal(state.bridge, false, label + " bridge");
  assert.equal(state.kit, false, label + " kit-result");
  assert.equal(state.offer, false, label + " kit-offer");
  assert.equal(state.after, false, label + " after-click");
}

function assertCoiHidden(state, label) {
  assert.equal(state.bridge, false, label + " bridge");
  assert.equal(state.kit, false, label + " kit-result");
  assert.equal(state.refund, false, label + " refund");
  assert.equal(state.nofit, true, label + " nofit box");
}

async function openPage(browser, url, width) {
  const page = await browser.newPage({ viewport: { width, height: width < 500 ? 844 : 900 } });
  await blockExternalOnPage(page);
  await page.goto(url, { waitUntil: "load" });
  return page;
}

async function coiRun(page, { q1, text, name, expiry }) {
  await page.evaluate(({ q1, text, name, expiry }) => {
    document.querySelectorAll('input[name="q1"]').forEach((n) => { n.checked = n.value === q1; });
    document.getElementById("coi").value = text;
    document.getElementById("entity").value = name;
    document.getElementById("expiry").value = expiry || "";
  }, { q1, text, name, expiry });
  await page.click("#go");
}

test("Etsy and COI result buy links follow the kit-fit rules at 1280 and 390", { timeout: 240000 }, async () => {
  const chromium = await importChromium();
  const browser = await chromium.launch(chromiumLaunchOptions());
  try {
    for (const width of [1280, 390]) {
      const etsy = await openPage(browser, ETSY, width);

      // Nothing typed at all: existing empty result, no buy links.
      await etsy.click("#go");
      let s = await etsyState(etsy);
      assert.equal(s.problem, "No listing rows were checked.", width + " empty");
      assert.equal(s.lead, ETSY_EMPTY_LEAD, width + " empty lead");
      assert.equal(s.checked, "0", width + " empty checked");
      assertEtsyHidden(s, width + " empty");

      // Whitespace-only paste and untouched toggles: same empty result.
      await etsy.fill("#inp", "   \n  ");
      await etsy.click("#go");
      s = await etsyState(etsy);
      assert.equal(s.problem, "No listing rows were checked.", width + " whitespace");
      assert.equal(s.checked, "0", width + " whitespace checked");
      assertEtsyHidden(s, width + " whitespace");

      // Header row only: unchanged empty result.
      await etsy.fill("#inp", HEADER);
      await etsy.click("#go");
      s = await etsyState(etsy);
      assert.equal(s.problem, "No listing rows were checked.", width + " header");
      assertEtsyHidden(s, width + " header");

      // Partly answered toggles are not treated as empty.
      await etsy.click("#clear");
      await etsy.fill("#f-title", "Blue ceramic mug");
      await etsy.click("#go");
      s = await etsyState(etsy);
      assert.equal(s.problem, "This check found something to fix on your listing.", width + " partial toggles");
      assert.equal(s.lead, ETSY_FIX_LEAD, width + " partial toggles lead");
      assert.equal(s.checked, "1", width + " partial toggles checked");
      assertEtsyHidden(s, width + " partial toggles");

      // Whitespace paste with a toggle answered still uses the toggles.
      await etsy.fill("#inp", "  ");
      await etsy.click("#go");
      s = await etsyState(etsy);
      assert.equal(s.checked, "1", width + " whitespace plus toggle");
      assert.equal(s.problem, "This check found something to fix on your listing.", width + " whitespace plus toggle");

      // Something to fix, no mockup.
      await etsy.click("#clear");
      await etsy.fill("#inp", HEADER + "\nGift gift gift coaster set,8,real,none,not-needed");
      await etsy.click("#go");
      s = await etsyState(etsy);
      assert.equal(s.lead, ETSY_FIX_LEAD, width + " fix lead");
      assertEtsyHidden(s, width + " fix");

      // Clean.
      await etsy.fill("#inp", HEADER + "\nBlue ceramic mug,5,real,linked,not-needed");
      await etsy.click("#go");
      s = await etsyState(etsy);
      assert.equal(s.problem, "These checks did not find a problem on the rows you entered.", width + " clean");
      assert.equal(s.lead, ETSY_CLEAN_LEAD, width + " clean lead");
      assertEtsyHidden(s, width + " clean");

      // Disclosure missing, no mockup: hidden as before.
      await etsy.fill("#inp", HEADER + "\nBlue mug,8,real,none,missing");
      await etsy.click("#go");
      s = await etsyState(etsy);
      assertEtsyHidden(s, width + " disclosure");

      // Mockup: both buy links stay, as today.
      await etsy.fill("#inp", HEADER + "\nBotanical wall print,1,mockup,missing,not-needed");
      await etsy.click("#go");
      s = await etsyState(etsy);
      assert.equal(s.bridge, true, width + " mockup bridge");
      assert.equal(s.kit, true, width + " mockup kit-result");
      assert.equal(await etsy.getAttribute("#kit-result", "data-goatcounter-click"), "cta/etsy-photo-result-mockup", width + " mockup click");

      // Mockup followed by a clean run: buy links go away.
      await etsy.fill("#inp", HEADER + "\nBlue ceramic mug,5,real,linked,not-needed");
      await etsy.click("#go");
      s = await etsyState(etsy);
      assertEtsyHidden(s, width + " mockup then clean");
      await etsy.close();

      const coi = await openPage(browser, COI, width);

      // Yes, empty certificate box.
      await coiRun(coi, { q1: "yes", text: "", name: "" });
      let c = await coiState(coi);
      assert.equal(c.problem, "No certificate text was pasted.", width + " coi no text");
      assert.equal(c.lead, COI_NO_TEXT_LEAD, width + " coi no text lead");
      assert.equal(c.next, COI_NO_TEXT_STEP, width + " coi no text step");
      assertCoiHidden(c, width + " coi no text");

      // Yes, spaces only.
      await coiRun(coi, { q1: "yes", text: "   \n ", name: "" });
      c = await coiState(coi);
      assert.equal(c.problem, "No certificate text was pasted.", width + " coi spaces");
      assertCoiHidden(c, width + " coi spaces");

      // No text with category No: headline changes, free text stays as today.
      await coiRun(coi, { q1: "no", text: "", name: "" });
      c = await coiState(coi);
      assert.equal(c.problem, "No certificate text was pasted.", width + " coi no text category no");
      assert.equal(c.lead.startsWith("Because you said no"), true, width + " coi no text category no lead " + c.lead);
      assertCoiHidden(c, width + " coi no text category no");

      // Clean, name found.
      await coiRun(coi, { q1: "yes", text: CLEAN_COI, name: "Sample Goods LLC" });
      c = await coiState(coi);
      assert.equal(c.lead, COI_CLEAN_LEAD, width + " coi clean lead");
      assert.equal(c.next, COI_SUNSET_STEP, width + " coi clean step");
      assertCoiHidden(c, width + " coi clean");

      // Clean, name blank: sunset step plus name step.
      await coiRun(coi, { q1: "yes", text: CLEAN_COI, name: "" });
      c = await coiState(coi);
      assert.equal(c.lead, COI_CLEAN_LEAD, width + " coi clean blank name lead");
      assert.equal(c.next, COI_SUNSET_STEP + "\n" + COI_NAME_STEP, width + " coi clean blank name step");
      assertCoiHidden(c, width + " coi clean blank name");

      // Clean text, name entered and not found: kit fits, buy links stay.
      await coiRun(coi, { q1: "yes", text: CLEAN_COI, name: "Other Co" });
      c = await coiState(coi);
      assert.equal(c.bridge, true, width + " coi name not found bridge");
      assert.equal(c.kit, true, width + " coi name not found kit");
      assert.equal(c.nofit, false, width + " coi name not found nofit");

      // Clean text, name found, expiry in the past: kit fits.
      await coiRun(coi, { q1: "yes", text: CLEAN_COI, name: "Sample Goods LLC", expiry: "2020-01-01" });
      c = await coiState(coi);
      assert.equal(c.kit, true, width + " coi past expiry kit");

      // Built-in sample: buy links stay.
      await coiRun(coi, { q1: "yes", text: "", name: "" });
      await coi.click("#sample");
      c = await coiState(coi);
      assert.equal(c.bridge, true, width + " coi sample bridge");
      assert.equal(c.kit, true, width + " coi sample kit");

      // Sample, then clean without reload: buy links go away. Sample again: they come back.
      await coiRun(coi, { q1: "yes", text: CLEAN_COI, name: "Sample Goods LLC" });
      c = await coiState(coi);
      assertCoiHidden(c, width + " coi sample then clean");
      await coi.click("#sample");
      c = await coiState(coi);
      assert.equal(c.kit, true, width + " coi clean then sample");
      assert.equal(c.bridge, true, width + " coi clean then sample bridge");

      // Change category from Yes to No with a result open.
      await coi.locator('input[name="q1"][value="no"]').check();
      await coi.waitForTimeout(200);
      c = await coiState(coi);
      assert.equal(c.kit, false, width + " coi yes to no kit");
      assert.equal(c.bridge, false, width + " coi yes to no bridge");
      await coi.close();
    }
  } finally {
    await browser.close();
  }
});

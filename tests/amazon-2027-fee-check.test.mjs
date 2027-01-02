// Amazon 2027 fee change checker. Facts come from the page copy.
// Screenshots: AMAZON_FEE_SHOTS=/opt/cursor/artifacts node --test tests/amazon-2027-fee-check.test.mjs
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium } from "./playwright-helpers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const REL = "tools/amazon-2027-fee-check/index.html";
const SHOTS = process.env.AMAZON_FEE_SHOTS || "";

function read() {
  return readFileSync(path.join(ROOT, REL), "utf8");
}

test("the page is indexable and cites the official Amazon pages", () => {
  const html = read();
  assert.equal(/noindex/i.test(html), false);
  assert.match(html, /content="index, follow"/);
  assert.match(html, /<p id="last-checked">Last checked December 16, 2026\.<\/p>/);
  assert.equal(html.includes("Opened again on 2026-11-17"), false);
  assert.match(html, /"dateModified": "2026-12-23"/);
  assert.equal(html.includes("2026-11-17"), false);
  assert.match(html, /https:\/\/sellingpartners\.aboutamazon\.com\/update-to-us-referral-and-fulfillment-by-amazon-fees-for-2027/);
  assert.match(html, /https:\/\/sellercentral\.amazon\.com\/seller-forums\/discussions\/t\/da850a57-839d-4e38-a96f-298dbc450b69/);
  assert.match(html, /https:\/\/sellercentral\.amazon\.com\/help\/hub\/reference\/external\/G201411300/);
  assert.match(html, /https:\/\/sellercentral\.amazon\.com\/help\/hub\/reference\/external\/G200442350/);
  assert.match(html, /It lists more changes this check doesn't repeat as dollar rates\. Those include referral-fee percents, weight-by-weight fulfillment prices, storage dollar rates, and "Buy X, Get Y" details\. This check does not guess those numbers\. The per-unit illustrations use only the averages on the Global Selling notice above\./);
  assert.match(html, /<h3 id="per-unit-h">What it looks like per unit<\/h3>/);
  assert.match(html, /For FBA sellers: these are average fulfillment-fee changes Amazon published for each size and price group, shown as illustrations\. They are not your product's fee and not advice\. Your item's change depends on its exact size tier, weight and price, and Amazon says a single product can differ from its group's average\. These group averages cannot be added to the \$0\.19 overall average\. For your own number, use Amazon's FBA Revenue Calculator below\./);
  assert.match(html, /Small standard-size item, selling price \$10 to \$50: the average fulfillment fee is \$0\.40 more per unit, from January 15, 2027\./);
  assert.match(html, /Large standard-size item, selling price \$10 to \$50: the average fulfillment fee is \$0\.12 more per unit, from January 15, 2027\./);
  assert.match(html, /Large standard-size item that is not apparel, selling price under \$10: the average fulfillment fee stays the same, from January 15, 2027\./);
  assert.match(html, /The pages checked do not list a dollar rate for that change, so this block has no aged-storage dollar example\./);
  assert.match(html, /<a id="per-unit-revcal" href="https:\/\/sellercentral\.amazon\.com\/revcal">FBA Revenue Calculator<\/a>/);
  assert.match(html, /<p class="muted" id="per-unit-checked">Checked November 19, 2026\. Averages: <a href="https:\/\/globalselling\.amazon\.com\/news\/news-notics-261105">Amazon Global Selling notice \(in Chinese\), 2027 US referral and FBA fee changes<\/a>/);
  assert.match(html, /from February 1, 2027 that current surcharge applies to Amazon Warehousing and Distribution \(AWD\) transportation fees\./);
  assert.equal(html.includes("Multi-Channel Fulfillment transport"), false);
  assert.match(html, /<h2 id="feb1-h">February 1, 2027 changes<\/h2>/);
  assert.match(html, /https:\/\/sellercentral\.amazon\.com\/seller-forums\/discussions\/t\/bc3deccc-28c6-47c1-ade3-9fbed1f29316/);
  assert.equal((html.match(/"@type": "FAQPage"/g) || []).length, 1);
  const feb1Answer = "On February 1, 2027, Amazon eliminates the storage utilization surcharge and combines the aged inventory surcharge with monthly storage into one age-based rate. Effective February 1, the low-inventory-level fee applies only when inventory falls below 28 days of supply, based on actual shipments in the four weeks before the assessment date and the four weeks after it. If you use AWD: Amazon Global Selling's Chinese-language notice for the US store says the FBA fuel and logistics surcharge stays at 3.5%, and that from February 1, 2027 that current surcharge applies to Amazon Warehousing and Distribution (AWD) transportation fees.";
  assert.equal(html.split(feb1Answer).length - 1, 2);
  const faqBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1]));
  const faqPages = faqBlocks.filter((item) => item["@type"] === "FAQPage");
  assert.equal(faqPages.length, 1);
  assert.equal(faqPages[0].dateModified, "2026-12-23");
  const bundleAnswer = "Amazon's seller notice says that on January 11, 2027 most bundles listed as one product must be packed by the original manufacturer or brand. Exceptions include a letter of authorization, gifting browse nodes, camera product types, and Virtual Bundles. Noncompliant listings are turned off after that date. This is a packing rule, not a fee rate. Amazon says that after a violation notice, sellers have 30 days to resolve the issue or sell all the inventory before the listing is deactivated. Amazon also says the 30 days might not apply if a brand owner reports the listing. Amazon says sellers only need one letter of authorization per brand, not one for every bundle.";
  const bundleFaq = faqPages[0].mainEntity.find((item) => item.name === "What changes for bundles on January 11, 2027?");
  assert.equal(bundleFaq.acceptedAnswer.text, bundleAnswer);
  const visibleBundle = html.match(/<summary>What changes for bundles on January 11, 2027\?<\/summary>\s*<p>([\s\S]*?)<\/p>/);
  assert.ok(visibleBundle, "visible bundle FAQ");
  const visibleBundleText = visibleBundle[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  assert.equal(visibleBundleText, bundleAnswer);
  assert.match(visibleBundle[1], /<a href="https:\/\/sellercentral\.amazon\.com\/seller-forums\/discussions\/t\/845c15e6-c47b-4dd5-b515-c0dea03fd087">Amazon says that after a violation notice, sellers have 30 days to resolve the issue or sell all the inventory before the listing is deactivated\. Amazon also says the 30 days might not apply if a brand owner reports the listing\. Amazon says sellers only need one letter of authorization per brand, not one for every bundle\.<\/a>/);
  assert.match(html, /<a href="https:\/\/sellercentral\.amazon\.com\/seller-forums\/discussions\/t\/845c15e6-c47b-4dd5-b515-c0dea03fd087">Amazon's grace period clarification<\/a> says that after a violation notice, sellers have 30 days to resolve the issue or sell all the inventory before the listing is deactivated, that the 30 days might not apply if a brand owner reports the listing, and that sellers only need one letter of authorization per brand, not one for every bundle\./);
  assert.match(html, /Amazon says that after a violation notice, sellers have 30 days to resolve the issue or sell all the inventory before the listing is deactivated\. The 30 days might not apply if a brand owner reports the listing\. Amazon says sellers only need one letter of authorization per brand, not one for every bundle\./);
  const feb1Faq = faqPages[0].mainEntity.find((item) => item.name === "What changes on February 1, 2027?");
  assert.equal(feb1Faq.acceptedAnswer.text, feb1Answer);
  const perUnitAt = html.indexOf('id="per-unit"');
  const bridgeAt = html.indexOf('id="result-bridge"');
  const kitAt = html.indexOf('id="result-bridge-link"');
  assert.ok(perUnitAt > 0 && bridgeAt > perUnitAt && kitAt > bridgeAt, "per-unit block stays before the certificate bridge and kit link");
  assert.match(html, /"price": 19/);
  assert.match(html, /That policy page does not show the January 11 date, so this check uses the notice wording for the date\./);
  assert.equal(/login/i.test(html), false);
  assert.match(html, /Show what applies to me/);
  const shareDesc = "Free checker for US Amazon sellers: tick FBA, aged stock or bundles and see which 2027 FBA fee increases and policy changes apply, from Jan 15 and Feb 1.";
  assert.match(html, new RegExp(`<meta name="description" content="${shareDesc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}">`));
  assert.match(html, new RegExp(`<meta name="twitter:description" content="${shareDesc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}">`));
  assert.equal(/60-sec/i.test(html), false);
  assert.equal(html.includes("Show what hits me"), false);
  assert.equal(html.includes("hit you"), false);
  assert.equal(html.includes("hit that setup"), false);
  assert.equal(html.includes("marked as a hit"), false);
  assert.equal(html.includes("Unconfirmed here"), false);
  assert.equal(html.includes("$0.78"), false);
  assert.equal(html.includes("$2.78"), false);
  assert.equal(html.includes("$6.68"), false);
  assert.match(html, /amazon-1m-insurance-readiness-kit/);
  assert.match(html, /not a 2027 fee calculator/);
  assert.match(html, /It does not calculate 2027 fees/);
  assert.match(html, /It only helps if Amazon asks you for a \$1 million liability certificate\./);
  assert.match(html, /Separate insurance rule, updated November 2: has Amazon asked you for a \$1 million liability certificate\?/);
  assert.match(html, /Free certificate check<\/a> for the separate insurance rule\. Amazon's rule can apply before Amazon asks: if your Amazon\.com gross proceeds pass USD 10,000 in a month, or you list products in a category with enhanced safety listing requirements\./);
  assert.match(html, /<button type="button" id="bridge-yes"[^>]*aria-expanded="false"[^>]*aria-controls="bridge-yes-panel"[^>]*data-goatcounter-click="cta\/fee-check-bridge-yes"/);
  assert.match(html, /<button type="button" id="bridge-unsure"[^>]*aria-expanded="false"[^>]*aria-controls="bridge-unsure-panel"[^>]*data-goatcounter-click="cta\/fee-check-bridge-unsure"/);
  assert.match(html, /data-goatcounter-click="cta\/amazon-2027-fee-check-result-bridge"/);
  assert.match(html, /utm_content=result-bridge-yes/);
  assert.match(html, /utm_content=result-bridge-unsure/);
  assert.equal(html.includes("utm_content=result-bridge\""), false);
  assert.equal(html.includes("utm_content=result-bridge&"), false);
  assert.match(html, /The result-area buy button appears only after you say you sell with FBA and that Amazon has asked you for a \$1 million liability certificate\./);
  assert.match(html, /The optional link below the checker is for Amazon sellers that need to prepare that certificate\./);
  const kitLinkAt = html.indexOf('id="result-bridge-link"');
  const buyerFaqAt = html.indexOf('id="buyer-faq"');
  const yesEmailAt = html.indexOf('id="bridge-yes-email"');
  assert.ok(kitLinkAt > 0 && buyerFaqAt > kitLinkAt && yesEmailAt > buyerFaqAt, "buyer FAQ sits after the kit link and before the email reminder");
  const buyerFaq = html.slice(html.lastIndexOf("<section", buyerFaqAt), html.indexOf("</section>", buyerFaqAt) + "</section>".length);
  assert.match(buyerFaq, /<h2 id="buyer-faq-h">Before you buy<\/h2>/);
  assert.equal(buyerFaq.includes("<details"), false);
  assert.equal(buyerFaq.includes("<summary"), false);
  assert.equal(/gumroad\.com/i.test(buyerFaq), false);
  assert.equal(buyerFaq.includes("class=\"card\""), false);
  assert.match(buyerFaq, /<h3>What exactly is the \$19 kit\?<\/h3>\s*<p>The Amazon \$1M Insurance Readiness Kit is a downloadable ZIP of checklists and templates for Amazon's \$1 million commercial liability certificate\. It does not calculate 2027 fees\. A ZIP with 12 files: a policy-terms checklist that quotes Amazon word for word, a COI pre-submission checker, a category screen, a copy-paste broker email, and a spreadsheet workbook \(\.xlsx\)\. Price: \$19 plus any sales tax shown at checkout, one-time download\.<\/p>/);
  assert.match(buyerFaq, /<h3>Is this Amazon's advice\?<\/h3>\s*<p>No\. General guidance, not legal, tax or IT advice\. Not affiliated with or endorsed by Amazon\. This page shows the dated changes we could confirm on Amazon's own pages, and skips the rest\.<\/p>/);
  assert.match(buyerFaq, /<h3>How does delivery work\?<\/h3>\s*<p>Checkout opens on Gumroad, and the ZIP downloads right after payment\.<\/p>/);
  assert.match(buyerFaq, /<h3>Is there a refund on the \$19 kit\?<\/h3>\s*<p>Refunds: within 30 days if a file is corrupt or materially not as described\.<\/p>/);
  assert.match(buyerFaq, /<a href="\/refund-policy.html">Refund Policy<\/a>/);
  assert.equal(html.includes('id="buyer-faq-jsonld"'), false);
  assert.equal(html.includes("\u2014") || html.includes("\u2013"), false);
  const sitemap = readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  const feeBlock = sitemap.split("https://firstmoverprojects.com/tools/amazon-2027-fee-check/")[1] || "";
  assert.match(feeBlock.slice(0, 120), /<lastmod>2026-12-16<\/lastmod>/);
  const tools = readFileSync(path.join(ROOT, "tools/index.html"), "utf8");
  assert.match(tools, /changes Amazon has published that apply to that setup/);
  assert.equal(tools.includes("that hit that setup"), false);
});

test("none apply and some apply at phone and desktop widths", async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const chromium = await importChromium();
  const browser = await chromium.launch(chromiumLaunchOptions());
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: width < 500 ? 900 : 800 } });
      const errors = [];
      page.on("pageerror", (err) => errors.push(String(err)));
      await page.addInitScript(() => {
        window.__gc = [];
        const record = (payload) => {
          window.__gc.push({
            path: payload && payload.path,
            title: payload && payload.title,
            event: payload && payload.event
          });
        };
        window.goatcounter = { count: record };
        document.addEventListener("click", (ev) => {
          const node = ev.target && ev.target.closest ? ev.target.closest("a") : null;
          if (!node) return;
          const href = node.getAttribute("href") || "";
          if (href.indexOf("gumroad.com") !== -1) ev.preventDefault();
        }, true);
      });
      await blockExternalOnPage(page);
      await page.goto(pathToFileURL(path.join(ROOT, REL)).href, { waitUntil: "load" });
      assert.equal(await page.locator("#results").isHidden(), true, width + " before");
      assert.equal(await page.locator("#feb1-changes").isVisible(), true, width + " feb1 visible");
      assert.equal(await page.locator("#feb1-h").innerText(), "February 1, 2027 changes");
      const feb1Text = await page.locator("#feb1-changes").innerText();
      assert.match(feb1Text, /eliminate the storage utilization surcharge/);
      assert.match(feb1Text, /28 days of supply/);
      assert.match(feb1Text, /stays at 3\.5%/);
      assert.match(feb1Text, /AWD transportation fees/);
      assert.equal(await page.locator("#per-unit").isHidden(), true, width + " per-unit before");
      assert.equal(await page.locator("#result-bridge").isHidden(), true, width + " bridge before");

      assert.equal(await page.locator("#go").innerText(), "Show what applies to me");
      await page.locator("#go").click();
      await page.locator("#results").waitFor({ state: "visible" });
      assert.equal(await page.locator("#result-headline").innerText(), "None of these changes apply to you.");
      assert.equal(await page.locator("#result-hits article").count(), 0, width + " none apply");
      assert.equal(await page.locator("#per-unit").isVisible(), true, width + " per-unit none");
      assert.equal(await page.locator("#per-unit-h").innerText(), "What it looks like per unit");
      assert.match(await page.locator("#per-unit").innerText(), /\$0\.40 more per unit/);
      assert.match(await page.locator("#per-unit").innerText(), /\$0\.12 more per unit/);
      assert.match(await page.locator("#per-unit").innerText(), /stays the same/);
      assert.match(await page.locator("#per-unit").innerText(), /not advice/);
      assert.match(await page.locator("#per-unit").innerText(), /no aged-storage dollar example/);
      assert.equal(await page.locator("#per-unit-revcal").innerText(), "FBA Revenue Calculator");
      assert.equal(await page.getAttribute("#per-unit-revcal", "href"), "https://sellercentral.amazon.com/revcal");
      assert.match(await page.locator("#per-unit-checked").innerText(), /Checked November 19, 2026/);
      assert.equal(await page.locator("#result-bridge").isHidden(), true, width + " none bridge");
      const noneScroll = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth
      }));
      assert.equal(noneScroll.sw, noneScroll.cw, width + " none " + JSON.stringify(noneScroll));
      if (SHOTS) {
        await page.locator("#results").screenshot({ path: path.join(SHOTS, "amazon-2027-fee-none-" + width + ".png") });
        await page.locator("#per-unit").screenshot({ path: path.join(SHOTS, "amazon-2027-fee-per-unit-" + width + ".png") });
      }

      await page.locator("#fba").check();
      await page.locator("#age271").check();
      await page.locator("#bundles").check();
      await page.locator("#category").selectOption("other");
      await page.locator("#go").click();
      const text = await page.locator("#results").innerText();
      assert.match(text, /These changes apply to you\./);
      assert.match(text, /January 15, 2027/);
      assert.match(text, /February 1, 2027/);
      assert.match(text, /January 11, 2027/);
      assert.match(text, /Amazon says that after a violation notice, sellers have 30 days to resolve the issue or sell all the inventory before the listing is deactivated\. The 30 days might not apply if a brand owner reports the listing\. Amazon says sellers only need one letter of authorization per brand, not one for every bundle\./);
      assert.match(text, /older than 271 days/);
      assert.equal(await page.locator("#result-hits article").count(), 3, width + " some apply");
      assert.equal(await page.locator("#result-bridge").isVisible(), true, width + " question");
      assert.equal(await page.locator("#bridge-question").innerText(), "Separate insurance rule, updated November 2: has Amazon asked you for a $1 million liability certificate?");
      assert.equal(await page.locator("#bridge-yes").evaluate((el) => el.tagName), "BUTTON", width);
      assert.equal(await page.locator("#bridge-unsure").evaluate((el) => el.tagName), "BUTTON", width);
      assert.equal(await page.locator("#bridge-yes").innerText(), "Yes");
      assert.equal(await page.locator("#bridge-unsure").innerText(), "No / not sure");
      assert.equal(await page.getAttribute("#bridge-yes", "aria-expanded"), "false", width + " yes collapsed");
      assert.equal(await page.getAttribute("#bridge-unsure", "aria-expanded"), "false", width + " unsure collapsed");
      assert.equal(await page.locator("#result-bridge-link").isHidden(), true, width + " kit hidden");
      assert.equal(await page.locator("#buyer-faq").isHidden(), true, width + " faq hidden with kit");
      assert.equal(await page.locator("#bridge-coi-link").isHidden(), true, width + " certificate hidden");
      assert.equal(await page.locator("#result-bridge-free").innerText(), "Not a fit? The checker stays free.");
      const questionTop = await page.locator("#bridge-question").evaluate((el) => el.offsetTop);
      const scrollOk = async (label) => {
        const box = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          cw: document.documentElement.clientWidth
        }));
        assert.equal(box.sw, box.cw, width + " " + label + " " + JSON.stringify(box));
      };
      await scrollOk("question");
      const yesBox = await page.locator("#bridge-yes").boundingBox();
      const unsureBox = await page.locator("#bridge-unsure").boundingBox();
      assert.ok(yesBox && yesBox.height >= 48, width + " yes height");
      assert.ok(unsureBox && unsureBox.height >= 48, width + " unsure height");
      if (SHOTS) {
        await page.locator("#result-bridge").screenshot({ path: path.join(SHOTS, "amazon-2027-fee-question-" + width + ".png") });
      }

      await page.locator("#bridge-yes").click();
      assert.equal(await page.getAttribute("#bridge-yes", "aria-expanded"), "true", width);
      assert.equal(await page.getAttribute("#bridge-unsure", "aria-expanded"), "false", width);
      assert.equal(await page.locator("#bridge-yes-panel").isVisible(), true, width + " yes panel");
      assert.equal(await page.locator("#bridge-unsure-panel").isHidden(), true, width + " unsure still hidden");
      const kit = await page.locator("#result-bridge-kit").innerText();
      assert.match(kit, /The Amazon \$1M Insurance Readiness Kit is a downloadable kit/);
      assert.match(kit, /not a 2027 fee calculator/);
      assert.match(kit, /Price: \$19\./);
      assert.match(kit, /It only helps if Amazon asks you for a \$1 million liability certificate\./);
      assert.match(await page.locator("#bridge-yes-panel").innerText(), /The kit below is a separate insurance checklist, not a fee calculator\./);
      assert.equal(await page.locator("#result-bridge-link").innerText(), "Get the $19 kit with broker email");
      const href = await page.getAttribute("#result-bridge-link", "href");
      const url = new URL(href);
      assert.equal(url.pathname, "/l/amazon-1m-insurance-readiness-kit");
      assert.equal(url.searchParams.get("wanted"), "true");
      assert.equal(url.searchParams.get("utm_source"), "site");
      assert.equal(url.searchParams.get("utm_medium"), "checker_result");
      assert.equal(url.searchParams.get("utm_campaign"), "amazon-2027-fee-check");
      assert.equal(url.searchParams.get("utm_content"), "result-bridge-yes");
      assert.equal(await page.getAttribute("#bridge-yes-email", "href"), "/deadlines/#signup");
      assert.match(await page.locator("#bridge-yes-panel").innerText(), /Get Free Email Deadline Reminders/);
      assert.equal(await page.locator("#buyer-faq").isVisible(), true, width + " buyer faq");
      assert.equal(await page.locator("#buyer-faq details, #buyer-faq summary").count(), 0, width + " faq is plain text");
      const buyFit = await page.evaluate(() => {
        document.getElementById("bridge-question").scrollIntoView({ block: "start" });
        const question = document.getElementById("bridge-question").getBoundingClientRect();
        const link = document.getElementById("result-bridge-link").getBoundingClientRect();
        const faq = document.getElementById("buyer-faq").getBoundingClientRect();
        return {
          questionTop: question.top,
          linkTop: link.top,
          linkBottom: link.bottom,
          faqTop: faq.top,
          ih: window.innerHeight,
          sw: document.documentElement.scrollWidth,
          cw: document.documentElement.clientWidth
        };
      });
      assert.ok(buyFit.linkBottom <= buyFit.ih + 1, width + " buy button stays on the first screen " + JSON.stringify(buyFit));
      assert.ok(buyFit.linkBottom <= buyFit.faqTop + 1, width + " faq follows the buy button " + JSON.stringify(buyFit));
      assert.equal(buyFit.sw, buyFit.cw, width + " buyer faq scroll " + JSON.stringify(buyFit));
      assert.equal(await page.locator("#bridge-question").evaluate((el) => el.offsetTop), questionTop, width + " yes shift");
      await scrollOk("yes");
      const yesEvents = await page.evaluate(() => window.__gc.slice());
      const yesHit = yesEvents.filter((row) => row.path === "cta/fee-check-bridge-yes");
      assert.equal(yesHit.length, 1, width + " " + JSON.stringify(yesEvents));
      assert.equal(yesHit[0].title, "Fee check bridge yes");
      assert.equal(yesHit[0].event, true);
      if (SHOTS) {
        await page.locator("#result-bridge").screenshot({ path: path.join(SHOTS, "amazon-2027-fee-yes-" + width + ".png") });
      }

      await page.locator("#bridge-unsure").click();
      assert.equal(await page.getAttribute("#bridge-yes", "aria-expanded"), "false", width);
      assert.equal(await page.getAttribute("#bridge-unsure", "aria-expanded"), "true", width);
      assert.equal(await page.locator("#bridge-yes-panel").isHidden(), true, width + " kit closed");
      assert.equal(await page.locator("#result-bridge-link").isHidden(), true, width + " kit link closed");
      assert.equal(await page.locator("#buyer-faq").isHidden(), true, width + " faq closed");
      assert.equal(await page.locator("#bridge-unsure-panel").isVisible(), true, width + " unsure panel");
      assert.equal(await page.locator("#bridge-coi-link").innerText(), "Free certificate check");
      const coi = new URL(await page.getAttribute("#bridge-coi-link", "href"), "https://firstmoverprojects.com");
      assert.equal(coi.pathname, "/tools/amazon-coi-check/");
      assert.equal(coi.searchParams.get("utm_source"), "site");
      assert.equal(coi.searchParams.get("utm_medium"), "checker_result");
      assert.equal(coi.searchParams.get("utm_campaign"), "amazon-2027-fee-check");
      assert.equal(coi.searchParams.get("utm_content"), "result-bridge-unsure");
      assert.equal(await page.getAttribute("#bridge-unsure-email", "href"), "/deadlines/#signup");
      assert.match(await page.locator("#bridge-unsure-panel").innerText(), /Get Free Email Deadline Reminders/);
      assert.match(await page.locator("#bridge-unsure-panel").innerText(), /for the separate insurance rule\. Amazon's rule can apply before Amazon asks: if your Amazon\.com gross proceeds pass USD 10,000 in a month, or you list products in a category with enhanced safety listing requirements\./);
      assert.equal(await page.locator("#bridge-question").evaluate((el) => el.offsetTop), questionTop, width + " unsure shift");
      await scrollOk("unsure");
      const unsureEvents = await page.evaluate(() => window.__gc.slice());
      const unsureHit = unsureEvents.filter((row) => row.path === "cta/fee-check-bridge-unsure");
      assert.equal(unsureHit.length, 1, width + " " + JSON.stringify(unsureEvents));
      assert.equal(unsureHit[0].title, "Fee check bridge no");
      assert.equal(unsureHit[0].event, true);
      if (SHOTS) {
        await page.locator("#result-bridge").screenshot({ path: path.join(SHOTS, "amazon-2027-fee-no-" + width + ".png") });
      }

      await page.locator("#bridge-yes").click();
      await page.locator("#result-bridge-link").click();
      const kitEvents = await page.evaluate(() => window.__gc.map((row) => row.path));
      assert.equal(kitEvents.filter((item) => item === "cta/amazon-2027-fee-check-result-bridge").length, 1, width + " " + kitEvents.join(","));
      assert.equal(kitEvents.filter((item) => item === "click-amazon-kit").length, 1, width);
      assert.equal(kitEvents.filter((item) => item === "cta/fee-check-bridge-yes").length, 2, width);

      await page.locator("#go").click();
      assert.equal(await page.locator("#result-bridge").isVisible(), true, width + " asked again");
      assert.equal(await page.getAttribute("#bridge-yes", "aria-expanded"), "false", width + " reset");
      assert.equal(await page.locator("#result-bridge-link").isHidden(), true, width + " reset kit");
      assert.equal(await page.locator("#buyer-faq").isHidden(), true, width + " reset faq");
      assert.equal(await page.locator("#bridge-coi-link").isHidden(), true, width + " reset certificate");
      await page.locator("#bridge-yes").focus();
      await page.keyboard.press("Space");
      assert.equal(await page.getAttribute("#bridge-yes", "aria-expanded"), "true", width + " keyboard");
      assert.equal(await page.locator("#bridge-yes-panel").isVisible(), true, width + " keyboard panel");
      await page.locator("#bridge-unsure").focus();
      await page.keyboard.press("Enter");
      assert.equal(await page.getAttribute("#bridge-unsure", "aria-expanded"), "true", width + " keyboard unsure");
      assert.equal(await page.locator("#result-bridge-link").isHidden(), true, width + " keyboard kit hidden");
      assert.equal(await page.locator("#buyer-faq").isHidden(), true, width + " keyboard faq hidden");
      assert.equal(await page.locator("#bridge-coi-link").isVisible(), true, width + " keyboard certificate");

      await page.locator("#fba").uncheck();
      await page.locator("#go").click();
      assert.match(await page.locator("#result-headline").innerText(), /These changes apply to you\./);
      assert.equal(await page.locator("#result-bridge").isHidden(), true, width + " non-fba bridge");
      assert.equal(await page.locator("#result-bridge-link").isHidden(), true, width + " non-fba kit");
      assert.equal(await page.locator("#buyer-faq").isHidden(), true, width + " non-fba faq");
      const someScroll = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth
      }));
      assert.equal(someScroll.sw, someScroll.cw, width + " some " + JSON.stringify(someScroll));
      if (SHOTS) {
        await page.locator("#results").screenshot({ path: path.join(SHOTS, "amazon-2027-fee-some-" + width + ".png") });
      }
      assert.deepEqual(errors, [], width);
      await page.close();
    }

    const narrow = await browser.newPage({ viewport: { width: 375, height: 900 } });
    await blockExternalOnPage(narrow);
    await narrow.goto(pathToFileURL(path.join(ROOT, REL)).href, { waitUntil: "load" });
    await narrow.locator("#fba").check();
    await narrow.locator("#go").click();
    await narrow.locator("#per-unit").waitFor({ state: "visible" });
    const narrowScroll = await narrow.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth
    }));
    assert.equal(narrowScroll.sw, narrowScroll.cw, "375 " + JSON.stringify(narrowScroll));
    const revcalBox = await narrow.locator("#per-unit-revcal").boundingBox();
    assert.ok(revcalBox && revcalBox.width > 0 && revcalBox.x >= 0, "375 calculator link");
    assert.ok(revcalBox.x + revcalBox.width <= 375 + 1, "375 calculator link inside viewport");
    if (SHOTS) {
      await narrow.locator("#per-unit").screenshot({ path: path.join(SHOTS, "amazon-2027-fee-per-unit-375.png") });
    }
    await narrow.close();

    const page = await browser.newPage();
    await blockExternalOnPage(page);
    await page.goto(pathToFileURL(path.join(ROOT, REL)).href, { waitUntil: "load" });
    const cases = await page.evaluate(() => {
      const ev = window.FMP_FBA_2027.evaluate;
      return {
        exempt: ev({ bundles: true, category: "camera" }),
        young: ev({ fba: true }),
        media: ev({ bundles: true, category: "media" }),
        agedOnly: ev({ age365: true })
      };
    });
    assert.equal(cases.exempt.none, true);
    assert.equal(cases.exempt.showKit, false);
    assert.match(cases.exempt.notes.join(" "), /does not apply to you/);
    assert.match(cases.young.notes.join(" "), /not marked as applying to you/);
    assert.match(cases.agedOnly.notes.join(" "), /does not apply to you/);
    assert.equal(cases.young.showKit, true);
    assert.equal(cases.young.hits.map((hit) => hit.id).join(","), "fba-jan15,storage-feb1");
    assert.match(cases.young.hits[1].action, /under six months/);
    assert.match(cases.media.hits[0].action, /Books, Music, Video, DVD, and Video Games/);
    assert.match(cases.media.hits[0].action, /Amazon says that after a violation notice, sellers have 30 days to resolve the issue or sell all the inventory before the listing is deactivated\. The 30 days might not apply if a brand owner reports the listing\. Amazon says sellers only need one letter of authorization per brand, not one for every bundle\./);
    assert.equal(/30 days to resolve/.test(cases.exempt.notes.join(" ")), false);
    assert.equal(cases.agedOnly.none, true);
    assert.match(cases.agedOnly.notes.join(" "), /do not sell with FBA/);
    await page.close();
  } finally {
    await browser.close();
  }
});

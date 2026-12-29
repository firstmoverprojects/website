// Jan 1, 2027 rollover: three passed 2026 deadline pages get a visible 2027
// next-step block, and llms.txt moves genuinely passed date-based entries.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function localPath(href) {
  const clean = href.split("#")[0].split("?")[0];
  if (clean.startsWith("https://firstmoverprojects.com/")) {
    return clean.slice("https://firstmoverprojects.com/".length);
  }
  if (clean.startsWith("/")) return clean.slice(1);
  return clean;
}

function resolveLocal(href) {
  let rel = localPath(href);
  if (!rel || rel.endsWith("/")) rel += "index.html";
  return rel;
}

const PAGES = [
  {
    file: "deadlines/form-941-q3-due-nov-2.html",
    title: "When is Form 941 for the third quarter of 2026 due?",
    h1: "When is Form 941 for the third quarter of 2026 due?",
    links: [
      "/deadlines/file-1099-nec-2027-iris.html",
      "/tools/1099-nec-or-1099-k-check/",
      "/tools/fire-to-iris-check/"
    ],
    facts: [
      "February 1, 2027",
      "separate from Form 941",
      "do not prepare or file Form 941"
    ]
  },
  {
    file: "deadlines/eu-product-identifiers-nov-1.html",
    title: "EU Product Identifiers for Low-Value Imports: Nov 1, 2026",
    h1: "EU product identifiers become mandatory for low-value e-commerce imports (Nov 1, 2026)",
    links: [
      "/tools/eu-product-id-check/",
      "/tools/etsy-photo-audit-check/",
      "/deadlines/amazon-fba-fees-2027.html",
      "/deadlines/finder/"
    ],
    facts: ["January 15, 2027"]
  },
  {
    file: "deadlines/whiteboard-azure-oct-16.html",
    title: "Agent prompt: track this deadline — Old Whiteboards still in Azure (ended Oct 16, 2026) | First Mover Projects",
    h1: "Agent prompt: track this deadline — Old Whiteboards still in Azure (ended Oct 16, 2026)",
    links: [
      "/deadlines/exchange-online-ews-retirement-apr-1.html",
      "/deadlines/windows-server-2016-end-of-support.html",
      "/deadlines/finder/",
      "/tools/"
    ],
    facts: ["April 1, 2027", "January 12-13, 2027"]
  }
];

const PASSED_LLMS = [
  "https://firstmoverprojects.com/deadlines/eu-product-identifiers-nov-1.html",
  "https://firstmoverprojects.com/deadlines/amazon-insurance-nov-2.html",
  "https://firstmoverprojects.com/deadlines/zenbusiness-banking-closure.html",
  "https://firstmoverprojects.com/deadlines/form-941-q3-due-nov-2.html",
  "https://firstmoverprojects.com/deadlines/federal-tax-payments-dec-15.html",
  "https://firstmoverprojects.com/deadlines/ebay-payments-terms-nov-4.html"
];

const KEPT_UPCOMING = [
  "https://firstmoverprojects.com/deadlines/custom-gpt-retirement-dec-11.html",
  "https://firstmoverprojects.com/tools/custom-gpt-retirement-checker/",
  "https://firstmoverprojects.com/tools/eu-product-id-check/",
  "https://firstmoverprojects.com/deadlines/amazon-holiday-returns-2026.html",
  "https://firstmoverprojects.com/deadlines/file-1099-nec-2027-iris.html",
  "https://firstmoverprojects.com/deadlines/amazon-fba-fees-2027.html"
];

test("each dead-end 2026 page shows a 2027 next-step block after the hero", () => {
  for (const page of PAGES) {
    const html = read(page.file);
    assert.equal(html.includes(`<title>${page.title}</title>`), true, page.file);
    assert.equal(html.includes(`<h1>${page.h1}</h1>`), true, page.file);
    const main = html.slice(html.indexOf('<main id="main">'), html.indexOf("</main>"));
    const heroEnd = main.indexOf("</section>");
    const nextAt = main.indexOf('id="next-2027-h"');
    const faqAt = main.indexOf('id="faq-h"');
    assert.ok(heroEnd !== -1 && nextAt > heroEnd, page.file + " next-step should follow the hero");
    if (faqAt !== -1) assert.ok(nextAt < faqAt, page.file + " next-step should sit above the FAQ");
    const block = main.slice(nextAt, main.indexOf("</section>", nextAt));
    assert.match(block, /2027/);
    assert.match(block, /Next step for 2027/);
    assert.equal(block.includes("60-second"), false, page.file);
    assert.equal(/gumroad\.com\/l\//i.test(block), false, page.file);
    for (const href of page.links) {
      assert.equal(block.includes(`href="${href}"`), true, page.file + " " + href);
      assert.equal(existsSync(path.join(ROOT, resolveLocal(href))), true, href);
    }
    for (const fact of page.facts) {
      assert.equal(block.includes(fact), true, page.file + " " + fact);
    }
  }
});

test("Form 941 next-step date matches the linked 1099-NEC 2027 page", () => {
  const target = read("deadlines/file-1099-nec-2027-iris.html");
  assert.equal(target.includes("For 2026 payments, Form 1099-NEC is due February 1, 2027"), true);
  assert.equal(read("deadlines/form-941-q3-due-nov-2.html").includes("February 1, 2027"), true);
});

test("llms.txt keeps every prior firstmoverprojects.com link and lists the IRIS self-filer page once", () => {
  const llms = read("llms.txt");
  const urls = [...llms.matchAll(/https:\/\/firstmoverprojects\.com\/[^)\s]+/g)].map((match) => match[0]);
  const unique = new Set(urls);
  const required = [
    "https://firstmoverprojects.com/deadlines/custom-gpt-retirement-dec-11.html",
    "https://firstmoverprojects.com/tools/custom-gpt-retirement-checker/",
    "https://firstmoverprojects.com/deadlines/eu-product-identifiers-nov-1.html",
    "https://firstmoverprojects.com/tools/eu-product-id-check/",
    "https://firstmoverprojects.com/deadlines/amazon-insurance-nov-2.html",
    "https://firstmoverprojects.com/deadlines/zenbusiness-banking-closure.html",
    "https://firstmoverprojects.com/deadlines/iris-tcc-application-how-long.html",
    "https://firstmoverprojects.com/deadlines/fire-to-iris-transition-checklist.html",
    "https://firstmoverprojects.com/deadlines/file-1099-nec-2027-iris.html",
    "https://firstmoverprojects.com/deadlines/amazon-ads-legacy-reports-dec-31.html",
    "https://firstmoverprojects.com/deadlines/exchange-online-ews-retirement-apr-1.html",
    "https://firstmoverprojects.com/deadlines/form-941-q3-due-nov-2.html",
    "https://firstmoverprojects.com/deadlines/federal-tax-payments-dec-15.html",
    "https://firstmoverprojects.com/deadlines/amazon-holiday-returns-2026.html",
    "https://firstmoverprojects.com/deadlines/ebay-payments-terms-nov-4.html",
    "https://firstmoverprojects.com/deadlines/pennsylvania-annual-report-2027.html",
    "https://firstmoverprojects.com/deadlines/texas-franchise-tax-forfeiture-reinstatement.html",
    "https://firstmoverprojects.com/tools/tx-franchise-forfeiture-check/",
    "https://firstmoverprojects.com/deadlines/etsy-listing-photo-requirements.html",
    "https://firstmoverprojects.com/deadlines/amazon-fba-fees-2027.html",
    "https://firstmoverprojects.com/deadlines/loom-creator-lite-deprecation.html",
    "https://firstmoverprojects.com/deadlines/windows-server-2016-end-of-support.html",
    "https://firstmoverprojects.com/tools/windows-server-2016-check/",
    "https://firstmoverprojects.com/deadlines/irs-fire-retirement-nov-19.html",
    "https://firstmoverprojects.com/deadlines/whiteboard-azure-oct-16.html",
    "https://firstmoverprojects.com/deadlines/office-2021-windows-11-24h2-oct-13.html",
    "https://firstmoverprojects.com/tools/amazon-coi-check/",
    "https://firstmoverprojects.com/tools/amazon-2027-fee-check/",
    "https://firstmoverprojects.com/tools/ews-setting-decoder/",
    "https://firstmoverprojects.com/tools/etsy-photo-audit-check/",
    "https://firstmoverprojects.com/tools/after-hours-gap-check/",
    "https://firstmoverprojects.com/tools/loom-seat-audit-calculator/",
    "https://firstmoverprojects.com/tools/grok-bot-team-check/",
    "https://firstmoverprojects.com/tools/missed-lead-text-samples/",
    "https://firstmoverprojects.com/tools/etsy-profit-per-listing/",
    "https://firstmoverprojects.com/tools/eudr-scope-check/",
    "https://firstmoverprojects.com/tools/print-file-preflight/",
    "https://firstmoverprojects.com/tools/trial-cancel-tracker/",
    "https://firstmoverprojects.com/tools/prompt-fixer/",
    "https://firstmoverprojects.com/tools/invoice-reminder-builder/",
    "https://firstmoverprojects.com/tools/secret-santa/",
    "https://firstmoverprojects.com/tools/",
    "https://firstmoverprojects.com/help/shopify-quickbooks-connector-migration-problems.html",
    "https://firstmoverprojects.com/deadlines/finder/",
    "https://firstmoverprojects.com/games/",
    "https://firstmoverprojects.com/games/bidwick/",
    "https://firstmoverprojects.com/games/heapwell/",
    "https://firstmoverprojects.com/games/subscription-dodge/",
    "https://firstmoverprojects.com/deadlines/deadlines.ics",
    "https://firstmoverprojects.com/deadlines/feed.xml",
    "https://firstmoverprojects.com/deadlines/",
    "https://firstmoverprojects.com/tools/fire-to-iris-check/",
    "https://firstmoverprojects.com/tools/1099-nec-or-1099-k-check/",
    "https://firstmoverprojects.com/deadlines/iris-taxpayer-portal-1099-nec-self-filers.html"
  ];
  for (const url of required) assert.equal(unique.has(url), true, url);
  const iris = "https://firstmoverprojects.com/deadlines/iris-taxpayer-portal-1099-nec-self-filers.html";
  assert.equal(urls.filter((url) => url === iris).length, 1);
  const irisPage = read("deadlines/iris-taxpayer-portal-1099-nec-self-filers.html");
  assert.equal(
    irisPage.includes("Tax year 2026: apply for an IRIS Taxpayer Portal TCC (FIRE TCC cannot be used there), allow up to 45 calendar days, file 1099-NEC by Feb 1, 2027, as we read it."),
    true
  );
  assert.equal(
    llms.includes("- [How do you e-file your own 1099-NECs in the IRIS Taxpayer Portal for tax year 2026?](https://firstmoverprojects.com/deadlines/iris-taxpayer-portal-1099-nec-self-filers.html): Tax year 2026: apply for an IRIS Taxpayer Portal TCC (FIRE TCC cannot be used there), allow up to 45 calendar days, file 1099-NEC by Feb 1, 2027, as we read it."),
    true
  );
});

test("passed 2026 llms.txt deadline entries sit under Past and 2027 windows stay upcoming", () => {
  const llms = read("llms.txt");
  const upcoming = llms.split("## Deadlines (upcoming)")[1].split("## Past")[0];
  const past = llms.split("## Past")[1].split("## Free browser tools")[0];
  for (const url of PASSED_LLMS) {
    assert.equal(past.includes(url), true, url);
    assert.equal(upcoming.includes(url), false, url);
  }
  for (const url of KEPT_UPCOMING) {
    assert.equal(upcoming.includes(url), true, url);
  }
  assert.equal(upcoming.includes("https://firstmoverprojects.com/deadlines/iris-taxpayer-portal-1099-nec-self-filers.html"), true);
  assert.equal(llms.includes("- [Free 60-Second AI Agent Team & 12-Routine Savings Calculator](https://firstmoverprojects.com/tools/grok-bot-team-check/)"), true);
});

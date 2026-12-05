// Cyber Monday list page: free checks first, then real kit links, then the sale end.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { test } from "node:test";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const REL = "cyber-monday/index.html";
const html = readFileSync(path.join(ROOT, REL), "utf8");
const THANKS = "Thanks for your time. If this isn't right for you, please share it with someone it could help.";
const WS_DATE = "January 13, 2027 (some Microsoft notices say January 12)";
const END_MS = Date.parse("2026-12-01T06:00:00.000Z");

const KITS = [
  {
    id: "kit-etsy",
    slug: "lnfgc",
    price: 9,
    name: "Unedited Photo Checklist for Etsy Sellers: Real-Photo Listing Audit Kit"
  },
  {
    id: "kit-1099",
    slug: "qzkgfo",
    price: 19,
    name: "Small-Business Income and Expense Workbook (2026 Contractor Log)"
  },
  {
    id: "kit-inventory",
    slug: "zpgoi",
    price: 29,
    name: "Inventory Count Reconciliation: Offline CSV Review Tool"
  },
  {
    id: "kit-ws2016",
    slug: "windows-server-2016-end-of-support-kit",
    price: 19,
    name: "Windows Server 2016 planning checklist"
  },
  {
    id: "kit-crm",
    slug: "itdkk",
    price: 19,
    name: "Contact Collision Checker: Offline CSV Review Tool"
  }
];

function article(id) {
  const start = html.indexOf(`id="${id}"`);
  assert.notEqual(start, -1, id);
  const open = html.lastIndexOf("<article", start);
  const end = html.indexOf("</article>", start);
  assert.ok(open !== -1 && end !== -1, id);
  return html.slice(open, end);
}

function saleScript() {
  const match = html.match(/<script id="cyber-monday-sale">\n([\s\S]*?)\n<\/script>/);
  assert.ok(match, "sale script");
  return match[1];
}

function loadSale() {
  const nodes = {};
  function make(id, hidden) {
    nodes[id] = { id, hidden };
    return nodes[id];
  }
  make("sale", true);
  make("sale-ended", true);
  const sandbox = {
    document: {
      getElementById(id) {
        return nodes[id] || null;
      }
    },
    Date,
    window: {}
  };
  sandbox.window = sandbox;
  vm.runInNewContext(saleScript(), sandbox, { filename: REL });
  return { api: sandbox.FMP_CYBER_MONDAY, nodes };
}

test("the headline is plain and the free checks come before the kits", () => {
  assert.match(html, /<h1>Cyber Monday: free deadline checks, then the Cyber Monday sale has ended<\/h1>/);
  const h1 = html.indexOf("<h1>");
  const checks = html.indexOf('id="free-checks"');
  const sale = html.indexOf('id="sale"');
  assert.ok(h1 !== -1 && h1 < checks && checks < sale);
  assert.equal(html.includes("setInterval"), false);
  assert.equal(/countdown|hours left|last chance|hurry/i.test(html), false);
  assert.equal(/was\s+\$/i.test(html), false);
  assert.equal(/text-decoration:\s*line-through|<s>|<del>/i.test(html), false);
});

test("free checks link to tool pages and skip the frozen COI and FIRE pages", () => {
  const checks = html.slice(html.indexOf('id="free-checks"'), html.indexOf('id="sale"'));
  for (const href of [
    "/tools/etsy-photo-audit-check/",
    "/tools/1099-nec-or-1099-k-check/",
    "/tools/windows-server-2016-check/",
    "/tools/custom-gpt-retirement-checker/",
    "/tools/eu-product-id-check/",
    "/tools/ews-setting-decoder/",
    "/tools/eudr-scope-check/",
    "/tools/amazon-2027-fee-check/",
    "/tools/tx-franchise-forfeiture-check/",
    "/tools/loom-seat-audit-calculator/",
    "/tools/"
  ]) {
    assert.ok(checks.includes(`href="${href}"`), href);
  }
  for (const banned of [
    "/tools/amazon-coi-check",
    "/tools/fire-to-iris-check",
    "/deadlines/irs-fire",
    "/deadlines/fire-to-iris",
    "/deadlines/amazon-insurance",
    "gumroad.com/l/amazon-1m-insurance-readiness-kit",
    "gumroad.com/l/fire-to-iris"
  ]) {
    assert.equal(html.includes(banned), false, banned);
  }
});

test("the five kits use the repo link and the repo price", () => {
  const data = JSON.parse(html.match(/<script type="application\/ld\+json" id="product-jsonld">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data["@graph"].length, 5);
  for (const kit of KITS) {
    const card = article(kit.id);
    assert.ok(card.includes(kit.name), kit.id);
    assert.match(card, new RegExp(`Listed price \\$${kit.price}\\.`));
    const href = `https://firstmoverprojects.gumroad.com/l/${kit.slug}?wanted=true&amp;utm_source=site&amp;utm_medium=site&amp;utm_campaign=cyber-monday&amp;utm_content=card`;
    assert.ok(card.includes(href), kit.id);
    const product = data["@graph"].find((item) => item.offers.url.endsWith("/" + kit.slug));
    assert.ok(product, kit.slug);
    assert.equal(product.name, kit.name);
    assert.equal(product.offers.price, kit.price);
    assert.equal(product.offers.priceCurrency, "USD");
  }
  assert.match(html, /code CYBER26 takes 25% off the listed price/);
  assert.match(html, /Monday, November 30, 2026 at 11:59 PM Central/);
  assert.ok(html.includes(WS_DATE));
  assert.match(article("kit-ws2016"), new RegExp(WS_DATE.replace(/[()]/g, "\\$&")));
});

test("the CRM card is the $19 duplicate-contacts CSV check and the TODO is gone", () => {
  const card = article("kit-crm");
  assert.match(card, /It checks a CSV export of your contacts for duplicates\. It doesn't change your CRM\./);
  assert.equal(html.includes("TODO"), false);
  assert.equal(article("kit-1099").includes("helps you prepare for 1099-NEC"), false);
});

test("the ended sale is in the title and description, and the head no longer says 25% off", () => {
  const head = html.slice(html.indexOf("<head>"), html.indexOf("</head>"));
  const title = "Cyber Monday 2026 sale ended: free deadline checks stay free";
  const ended = "This sale ended Monday, November 30, 2026 at 11:59 PM Central. Code CYBER26 is no longer offered on this page.";
  assert.equal(head.includes("25% off"), false);
  assert.match(head, new RegExp(`<title>${title}</title>`));
  assert.match(head, new RegExp(`<meta property="og:title" content="${title}">`));
  assert.match(head, new RegExp(`<meta name="twitter:title" content="${title}">`));
  assert.match(head, new RegExp(`<meta name="description" content="${ended}">`));
  assert.match(head, new RegExp(`<meta property="og:description" content="${ended}">`));
  assert.match(head, new RegExp(`<meta name="twitter:description" content="${ended}">`));
});

test("the site house line is on the hubs, the Amazon fee check, and the Microsoft dates check", () => {
  const markup = `<p>${THANKS}</p>`;
  const pages = [
    "index.html",
    "tools/index.html",
    "deadlines/index.html",
    "tools/amazon-2027-fee-check/index.html",
    "tools/microsoft-2027-dates-check/index.html"
  ];
  for (const rel of pages) {
    const page = readFileSync(path.join(ROOT, rel), "utf8");
    assert.equal(page.includes(markup), true, rel);
    assert.equal(page.includes("Thanks for your time, and share it with a seller it could help."), false, rel);
    const footerAt = page.indexOf("<footer");
    if (footerAt !== -1) assert.ok(page.indexOf(markup) < footerAt, rel);
  }
  const msft = readFileSync(path.join(ROOT, "tools/microsoft-2027-dates-check/index.html"), "utf8");
  assert.match(msft, /<meta name="robots" content="noindex, nofollow">/);
  assert.equal(msft.includes('{k:"f",t:"June 30, 2027",d:"2027-06-30",h:"Microsoft To Do apps will retire on June 30, 2027. This includes To Do on the web, Windows, Mac, iOS, and Android, for both work or school accounts and personal Microsoft accounts. Existing To Do tasks and lists will not migrate to Planner. Microsoft says it will provide a way to export To Do data before the apps retire, and its page says the export instructions are not published yet. Planner is not available for personal Microsoft accounts. An export does not migrate tasks or lists into Planner, and Microsoft says it does not mean the content can be imported into Planner or another application.",q:"Which To Do lists and reminders do we still need, and where will we keep them before June 30, 2027?",s:"https://support.microsoft.com/en-us/planner/to-do-to-planner"}'), true);
  assert.equal(readFileSync(path.join(ROOT, "tools/index.html"), "utf8").includes("microsoft-2027-dates-check"), false);
  assert.equal(readFileSync(path.join(ROOT, "sitemap.xml"), "utf8").includes("microsoft-2027-dates-check"), false);
  assert.equal(readFileSync(path.join(ROOT, "llms.txt"), "utf8").includes("microsoft-2027-dates-check"), false);
});

test("each kit states a limit, and the page keeps the house lines", () => {
  assert.match(article("kit-etsy"), /cannot see your shop/);
  assert.match(article("kit-1099"), /cannot file Form 1099-NEC or Form 1099-K/);
  assert.match(article("kit-inventory"), /cannot count the shelves/);
  assert.match(article("kit-ws2016"), /cannot upgrade a server/);
  assert.match(article("kit-crm"), /doesn't change your CRM/);
  assert.match(html, /General guidance, not legal, tax or IT advice\./);
  assert.match(html, /Not affiliated with or endorsed by Etsy, Microsoft, Amazon, OpenAI, Atlassian, or the IRS\./);
  assert.ok(html.includes(THANKS));
  assert.match(html, /href="https:\/\/x\.com\/FirstMoverProj">@FirstMoverProj<\/a>/);
});

test("the sale offer is hidden in the HTML and the script shows it only while the code is active", () => {
  assert.match(html, /<section id="sale" hidden\b/);
  assert.match(html, /<noscript><p>The Cyber Monday code ended Monday, Nov 30, 2026 at 11:59 PM CT\.<\/p><\/noscript>/);
  const open = html.indexOf('<section id="sale"');
  const close = html.indexOf("</section>", open);
  const sale = html.slice(open, close);
  assert.match(sale, /code CYBER26 takes 25% off the listed price/);
  for (const kit of KITS) {
    assert.equal(sale.includes(`id="${kit.id}"`), false, kit.id);
    assert.equal(sale.includes("gumroad.com"), false, kit.id);
    assert.ok(html.includes(`id="${kit.id}"`), kit.id);
  }
  const checks = html.slice(html.indexOf('id="free-checks"'), open);
  assert.ok(checks.includes('href="/tools/etsy-photo-audit-check/"'));

  const { api, nodes } = loadSale();
  assert.equal(api.END, END_MS);
  assert.equal(api.saleOpen(Date.parse("2026-11-28T12:00:00.000Z")), true);
  assert.equal(api.saleOpen(Date.parse("2026-12-01T05:59:59.000Z")), true);
  assert.equal(api.saleOpen(END_MS), false);

  nodes.sale.hidden = true;
  nodes["sale-ended"].hidden = true;
  api.apply(Date.parse("2026-11-30T23:59:00-06:00"));
  assert.equal(nodes.sale.hidden, false);
  assert.equal(nodes["sale-ended"].hidden, true);

  api.apply(END_MS);
  assert.equal(nodes.sale.hidden, true);
  assert.equal(nodes["sale-ended"].hidden, false);
  const ended = html.slice(html.indexOf('id="sale-ended"'), html.indexOf("</section>", html.indexOf('id="sale-ended"')));
  assert.match(ended, /This sale ended Monday, November 30, 2026 at 11:59 PM Central\./);
  assert.match(ended, /href="#free-checks"/);
  assert.equal(/gumroad\.com/i.test(ended), false);
  assert.match(html, /Monday, November 30, 2026 at 11:59 PM Central/);
});

test("the page is in the sitemap", () => {
  const sitemap = readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  assert.match(sitemap, /<loc>https:\/\/firstmoverprojects\.com\/cyber-monday\/<\/loc>/);
});

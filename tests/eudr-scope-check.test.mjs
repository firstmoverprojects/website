// Scope dates for Regulation (EU) 2023/1115, read from the page script.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { test } from "node:test";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const REL = "tools/eudr-scope-check/index.html";
const MAIN = "30 December 2026";
const SMALL = "30 June 2027";
const ADDED = "30 December 2027";
const THANKS = "Thanks for your time. If this isn't right for you, please share it with someone it could help.";
const DISCLOSURE = "Not affiliated with or endorsed by the EU or any customs authority. General guidance, not legal, tax or IT advice. Confirm on the EUR-Lex, Council, and Commission pages linked below; no guarantee of compliance or acceptance.";
const MAIN_REASON = "30 December 2026 likely applies per Article 38(2), check with a qualified adviser and the linked EUR-Lex text.";
const SMALL_REASON = "30 June 2027 likely applies per Article 38(3), check with a qualified adviser and the linked EUR-Lex text.";
const ADDED_REASON = "30 December 2027 likely applies per the Annex I note '(This provision shall apply from 30 December 2027),' added by Commission Delegated Regulation (EU) 2026/2102. That delegated act entered into force on 18 September 2026 (Article 2: the day following publication in the Official Journal, OJ L 2102, 17.9.2026). Check with a qualified adviser and the linked EUR-Lex text.";
const TRADER_NOTE = "Article 38(3) applies to operators only, never traders. Traders, including SME traders, stay on 30 December 2026.";

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function loadScope() {
  const html = read(REL);
  const match = html.match(/<script id="eudr-scope">([\s\S]*?)<\/script>/);
  assert.ok(match, "scope script");
  const sandbox = { document: undefined };
  sandbox.window = sandbox;
  vm.runInNewContext(match[1], sandbox, { filename: "eudr-scope.js" });
  assert.equal(typeof sandbox.fmpEudrScope, "function");
  return sandbox.fmpEudrScope;
}

const scopeCheck = loadScope();

function check(extra) {
  return scopeCheck(Object.assign({
    role: "operator",
    size: "larger",
    established: "yes",
    eutr: "no",
    product: "cattle"
  }, extra));
}

test("application dates follow Article 38 and the 13 July 2026 product additions", () => {
  const larger = check();
  assert.equal(larger.date, MAIN);
  assert.equal(larger.verdict, "yes");
  assert.equal(larger.reason, MAIN_REASON);
  const small = check({ size: "micro", established: "yes", eutr: "no", product: "coffee" });
  assert.equal(small.date, SMALL);
  assert.equal(small.reason.startsWith(SMALL_REASON), true);
  assert.match(small.reason, /operators only, never traders/);
  assert.equal(check({ size: "micro", established: "yes", eutr: "yes", product: "wood" }).date, MAIN);
  assert.equal(check({ size: "micro", established: "no", eutr: "no", product: "coffee" }).date, MAIN);
  const trader = check({ role: "trader", size: "micro", established: "yes", eutr: "no", product: "coffee" });
  assert.equal(trader.date, MAIN);
  assert.equal(trader.reason, MAIN_REASON + " " + TRADER_NOTE);
  const added = check({ size: "micro", established: "yes", eutr: "no", product: "coffee-extract" });
  assert.equal(added.date, ADDED);
  assert.equal(added.reason, ADDED_REASON);
  assert.equal(check({ product: "tongues" }).reason, ADDED_REASON);
  assert.equal(check({ size: "micro", established: "yes", eutr: "no", product: "palm-added" }).date, ADDED);
  assert.equal(check({ product: "cocoa" }).date, MAIN);
  assert.equal(check({ product: "palm" }).date, MAIN);
  assert.equal(check({ product: "rubber" }).date, MAIN);
  assert.equal(check({ product: "soya" }).date, MAIN);
  assert.equal(/Yes\. The date is|The Commission says/.test(larger.reason + small.reason + added.reason), false);
});

test("out-of-annex classes are no, and an answer that can change the date is needs review", () => {
  assert.equal(check({ product: "removed" }).verdict, "no");
  assert.equal(check({ product: "removed" }).date, "");
  assert.match(check({ product: "removed" }).reason, /13 July 2026/);
  assert.equal(check({ product: "none" }).verdict, "no");
  assert.equal(check({ product: "" }).verdict, "review");
  const split = check({ role: "unsure", size: "micro", established: "yes", eutr: "no", product: "coffee" });
  assert.equal(split.verdict, "review");
  assert.match(split.reason, new RegExp(MAIN));
  assert.match(split.reason, new RegExp(SMALL));
  const settled = check({ role: "unsure", size: "larger", product: "coffee" });
  assert.equal(settled.verdict, "yes");
  assert.equal(settled.date, MAIN);
  const coffee = check({ size: "micro", established: "yes", product: "coffee" });
  assert.match(coffee.gather.join("\n"), /EORI number/);
  assert.match(coffee.gather.join("\n"), /geolocation/);
  assert.match(coffee.gather.join("\n"), /30 June 2027 likely applies per Article 38\(3\)/);
  const coffeeUnsure = check({ size: "micro", established: "yes", eutr: "unsure", product: "coffee" });
  assert.equal(coffeeUnsure.verdict, "yes");
  assert.equal(coffeeUnsure.date, SMALL);
  const cocoaUnsure = check({ size: "micro", established: "yes", eutr: "unsure", product: "cocoa" });
  assert.equal(cocoaUnsure.date, SMALL);
  const cattleUnsure = check({ size: "micro", established: "yes", eutr: "unsure", product: "cattle" });
  assert.equal(cattleUnsure.verdict, "review");
});

test("the page cites the three official sources, the checked line, and the house lines", () => {
  const html = read(REL);
  const visible = html.replace(/<script\b[\s\S]*?<\/script>/gi, "");
  assert.match(html, /https:\/\/eur-lex\.europa\.eu\/legal-content\/EN\/TXT\/\?uri=CELEX:02023R1115-20260918/);
  assert.match(html, /https:\/\/www\.consilium\.europa\.eu\/en\/policies\/deforestation-free-products\//);
  assert.match(html, /https:\/\/ec\.europa\.eu\/newsroom\/env\/items\/948164\/en/);
  assert.match(html, /30 December 2027/);
  assert.match(html, /Frozen cattle tongues/);
  assert.match(html, /Checked Nov 21, 2026 CT/);
  assert.equal(visible.split(DISCLOSURE).length - 1, 2);
  assert.match(html, /Product classes, dated from the EUR-Lex consolidated regulation/);
  assert.match(html, /which application date Regulation \(EU\) 2023\/1115, as consolidated on EUR-Lex to 18 September 2026, gives\./);
  assert.match(html, /Check the official sources for your case\./);
  assert.equal(visible.includes("Confirm on official pages"), false);
  assert.equal(visible.includes("The Commission says"), false);
  assert.equal(visible.includes("Yes. The date is"), false);
  assert.ok(visible.includes(ADDED_REASON));
  assert.ok(visible.includes(TRADER_NOTE));
  assert.ok(visible.includes(THANKS));
  assert.ok(visible.includes("General guidance, not legal, tax or IT advice."));
  assert.equal(/gumroad/i.test(visible), false);
  assert.equal(/\$\d/.test(visible), false);
  assert.equal(/LaunchFree/i.test(html), false);
  assert.equal(/EUDR Tools/i.test(html), false);
  assert.match(html, /id="qa-notes"/);
  assert.match(html, /Browser checks for \?qa=1/);
  assert.match(html, /data-qa/);
  assert.match(html, /function trackGumroadClick/);
  assert.match(html, /id="fmp-utm"/);
  assert.equal(/<form[\s>]/i.test(html), false);
  const sitemap = read("sitemap.xml");
  assert.match(sitemap, /<loc>https:\/\/firstmoverprojects\.com\/tools\/eudr-scope-check\/<\/loc>/);
  const index = read("tools/index.html");
  assert.match(index, /href="\/tools\/eudr-scope-check\/"/);
  assert.match(index, /EU deforestation-free product scope check/);
  const card = index.split('href="/tools/eudr-scope-check/"')[1].slice(0, 400);
  assert.equal(/\$\d|gumroad|LaunchFree/i.test(card), false);
});

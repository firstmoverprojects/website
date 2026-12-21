// Prompt Fixer and Local Prompt Library: rubric scoring, vague words, structured
// prompt, local library (save, search, filter, edit, delete, persistence),
// JSON export and import (including an XSS payload shown as plain text), and
// the required truthfulness, privacy, advice, and thank-you lines.
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { test, before, after } from "node:test";
import { blockExternalOnPage, chromiumLaunchOptions, importChromium, isAllowedAnalyticsUrl } from "./playwright-helpers.mjs";

function withoutGoatCounter(html) {
  return html
    .replace(/<script data-goatcounter="[\s\S]*?<\/script>\s*/g, "")
    .replace(/<script>\s*\(function \(\) \{[\s\S]*?function trackGumroadClick[\s\S]*?<\/script>\s*/g, "");
}

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PAGE = "tools/prompt-fixer/index.html";
const THANKS = "Thanks for your time. If this isn't right for you, please share it with someone it could help.";
const ADVICE = "General guidance, not legal, tax or IT advice.";
const KEY = "fmp-prompt-fixer-library-v1";

const WEAK = "Write something good about our new product quickly. Make it nice for some customers and mention the features, pricing, etc.";
const STRONG = [
  "You are a patient newsletter editor.",
  "Context: The audience is new small-business owners.",
  "Task: Rewrite the draft below.",
  "Constraints: Use at most 120 words. Do not add new claims.",
  "Output format: Return a numbered list.",
  "Example: Input: draft one. Output: draft two."
].join("\n");

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function loadApi() {
  const html = read(PAGE);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1])
    .filter((body) => !body.includes("function trackGumroadClick") && body.includes("window.PromptFixer"));
  assert.equal(scripts.length, 1, "one inline app script");
  const sandbox = { window: {}, console, Date, Math, JSON };
  vm.createContext(sandbox);
  vm.runInContext(scripts[0], sandbox, { filename: PAGE });
  return sandbox.window.PromptFixer;
}

const api = loadApi();

test("the page has the required disclosures, house shell, and safe rendering", () => {
  const html = read(PAGE);
  assert.ok(html.includes("Scoring and prompt structuring use local rule-based checks in this browser"));
  assert.ok(html.includes("There is no AI model and no API calls, and nothing leaves this browser."));
  assert.ok(html.includes("Do not save passwords, API keys, client secrets, or ID numbers in localStorage."));
  assert.ok(html.includes("stay in this browser only"));
  assert.ok(html.includes(ADVICE));
  assert.ok(html.includes(THANKS));
  assert.match(html, /<link rel="canonical" href="https:\/\/firstmoverprojects\.com\/tools\/prompt-fixer\/">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/firstmoverprojects\.com\/assets\/fmp-logo-460\.png">/);
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(blocks.length, 1);
  const ld = JSON.parse(blocks[0][1]);
  assert.equal(ld["@type"], "WebApplication");
  assert.equal(html.includes("FAQPage"), false);
  assert.equal(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(html), false, "no HTML-string DOM sinks");
  assert.equal(/\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource)\b/.test(withoutGoatCounter(html)), false, "no network APIs outside analytics");
  assert.match(html, /src="https:\/\/gc\.zgo\.at\/count\.js"/);
  assert.match(html, /data-goatcounter="https:\/\/firstmoverprojects\.goatcounter\.com\/count"/);
  assert.equal(/[\u2013\u2014]/.test(html), false, "no en or em dashes");
  assert.equal(/\b(Danno|Christine)\b/i.test(html), false);
  const withoutPassThrough = withoutGoatCounter(html.replace(/<script id="fmp-utm">[\s\S]*?<\/script>/, ""));
  assert.equal(/gumroad|\$\d/i.test(withoutPassThrough), false, "no paid kit links or prices");
  assert.equal(/<a\b[^>]*gumroad\.com/i.test(html), false, "no Gumroad product links");
  assert.equal(/type="password"/.test(html), false);

  const index = read("tools/index.html");
  assert.match(index, /href="\/tools\/prompt-fixer\/">Open free tool<\/a>/);
  const sitemap = read("sitemap.xml");
  assert.match(sitemap, /<loc>https:\/\/firstmoverprojects\.com\/tools\/prompt-fixer\/<\/loc>\s*<lastmod>2026-12-17<\/lastmod>/);
  for (const rel of ["tools/index.html", "sitemap.xml"]) {
    for (const line of read(rel).split("\n")) {
      if (line.includes("prompt-fixer") || line.includes("Prompt Fixer")) assert.equal(/[\u2013\u2014]/.test(line), false, rel);
    }
  }
});

test("the 5-part rubric is deterministic and separates weak from strong prompts", () => {
  const weak = api.scorePrompt(WEAK);
  assert.equal(weak.score, 0);
  assert.equal(weak.max, 5);
  assert.deepEqual({ ...weak.dims }, { role: false, context: false, constraints: false, format: false, examples: false });

  const strong = api.scorePrompt(STRONG);
  assert.equal(strong.score, 5);
  assert.deepEqual({ ...strong.dims }, { role: true, context: true, constraints: true, format: true, examples: true });

  const partial = api.scorePrompt("Act as a friendly tutor. Explain photosynthesis in 3 sentences.");
  assert.equal(partial.dims.role, true);
  assert.equal(partial.dims.constraints, true);
  assert.equal(partial.dims.context, false);
  assert.equal(partial.dims.examples, false);
  assert.equal(partial.score, 2);

  for (const text of [WEAK, STRONG, ""]) {
    assert.equal(JSON.stringify(api.scorePrompt(text)), JSON.stringify(api.scorePrompt(text)), "same input, same score");
  }
  assert.equal(api.scorePrompt("").score, 0);
});

test("vague words are flagged as whole words only", () => {
  const words = api.scorePrompt(WEAK).vague.map((v) => v.word);
  assert.deepEqual([...words], ["good", "nice", "some", "etc.", "quickly"]);
  assert.deepEqual([...api.scorePrompt("Tell me some things about stuff, and make it better ASAP.").vague.map((v) => v.word)], ["some", "things", "stuff", "better", "ASAP"]);
  assert.deepEqual([...api.scorePrompt("Somebody wrote a goodness sketch of something.").vague.map((v) => v.word)], [], "no partial-word matches");
  assert.equal(api.scorePrompt("good good Good").vague[0].count, 3);
  assert.deepEqual([...api.scorePrompt(STRONG).vague.map((v) => v.word)], []);
});

test("the structured prompt has the six labeled sections", () => {
  const weakOut = api.buildStructured(WEAK);
  const heads = [...weakOut.matchAll(/^(Role|Context|Task|Constraints|Output Format|Examples):$/gm)].map((m) => m[1]);
  assert.deepEqual(heads, ["Role", "Context", "Task", "Constraints", "Output Format", "Examples"]);
  assert.ok(weakOut.includes("Task:\n" + WEAK));
  assert.ok(weakOut.includes("[Add a role"));
  assert.ok(weakOut.includes("Replace these vague words with specifics: good, nice, some, etc., quickly."));

  const strongOut = api.buildStructured(STRONG);
  assert.ok(strongOut.includes("Role:\nYou are a patient newsletter editor."));
  assert.ok(strongOut.includes("Context:\nThe audience is new small-business owners."));
  assert.ok(strongOut.includes("Task:\nRewrite the draft below."));
  assert.ok(strongOut.includes("Constraints:\nUse at most 120 words. Do not add new claims."));
  assert.ok(strongOut.includes("Output Format:\nReturn a numbered list."));
  assert.ok(strongOut.includes("Examples:\nInput: draft one. Output: draft two."));
  assert.equal(strongOut.includes("[Add"), false);
  assert.equal(api.buildStructured(STRONG), strongOut, "deterministic");
});

test("JSON import validates the schema strictly", () => {
  const ok = api.parseImport(JSON.stringify({ app: "fmp-prompt-fixer", version: 1, prompts: [{ id: "a1", title: "T", tags: ["x", "X", " y "], body: "B" }] }));
  assert.equal(ok.length, 1);
  assert.deepEqual([...ok[0].tags], ["x", "y"]);
  assert.equal(api.parseImport(JSON.stringify([{ title: "T", body: "B" }])).length, 1, "plain list accepted");
  assert.throws(() => api.parseImport("{not json"), /not valid JSON/);
  assert.throws(() => api.parseImport(JSON.stringify({ hello: "world" })), /prompts/);
  assert.throws(() => api.parseImport(JSON.stringify({ prompts: [{ title: 5, body: "B" }] })), /not valid/);
  assert.throws(() => api.parseImport(JSON.stringify({ prompts: [{ title: "T" }] })), /not valid/);
  assert.throws(() => api.parseImport(JSON.stringify({ prompts: [{ title: "T", body: "B", tags: [1] }] })), /not valid/);
  assert.throws(() => api.parseImport(JSON.stringify({ prompts: ["T"] })), /not valid/);
  assert.throws(() => api.parseImport(JSON.stringify({ app: "other-app", prompts: [] })), /not exported/);
  const round = api.parseImport(api.exportJson([{ id: "z9", title: "Round", tags: ["a"], body: "<b>trip</b>", updatedAt: "" }]));
  assert.equal(round[0].body, "<b>trip</b>");
  assert.equal(round[0].id, "z9");
});

let browser;
let tmp;
before(async () => {
  const chromium = await importChromium();
  browser = await chromium.launch(chromiumLaunchOptions());
  tmp = mkdtempSync(path.join(os.tmpdir(), "prompt-fixer-"));
});
after(async () => {
  if (browser) await browser.close();
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

// Serve the site over http://127.0.0.1 so localStorage behaves as on the live site.
// (On file:// URLs Chromium sometimes drops localStorage across a reload.)
let server;
let baseUrl;
const TYPES = { ".html": "text/html; charset=utf-8", ".png": "image/png", ".ico": "image/x-icon", ".css": "text/css", ".js": "text/javascript" };
before(async () => {
  server = createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    if (rel.endsWith("/")) rel += "index.html";
    rel = rel.replace(/^\/+/, "");
    const file = path.join(ROOT, rel);
    if (!rel || rel.includes("..") || !file.startsWith(ROOT + path.sep) || !existsSync(file)) {
      res.writeHead(404);
      return res.end("not found");
    }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

async function openPage(context) {
  const page = await context.newPage();
  await page.route(/goatcounter\.com\/count|gc\.zgo\.at\/count\.js/, (route) => {
    const url = route.request().url();
    const script = /count\.js(?:$|\?)/.test(url);
    return route.fulfill({
      status: 200,
      contentType: script ? "application/javascript" : "text/plain",
      body: script ? "window.goatcounter=window.goatcounter||{count:function(){}};" : ""
    });
  });
  await blockExternalOnPage(page);
  const errors = [];
  const external = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("request", (req) => {
    const url = req.url();
    if (/^https?:/i.test(url) && !url.startsWith("http://127.0.0.1:") && !isAllowedAnalyticsUrl(url)) external.push(url);
  });
  page.on("dialog", (d) => d.accept());
  await page.goto(baseUrl + "/tools/prompt-fixer/", { waitUntil: "load" });
  return { page, errors, external };
}

async function dimsOf(page) {
  return page.$$eval("#dims li", (ls) => ls.map((l) => l.getAttribute("data-dim") + "=" + l.querySelector(".badge").textContent));
}

async function titlesOf(page) {
  return page.$$eval("#lib-list .lib-item-title", (ls) => ls.map((l) => l.textContent));
}

async function savePrompt(page, title, tags, body) {
  await page.fill("#lib-title", title);
  await page.fill("#lib-tags", tags);
  await page.fill("#lib-body", body);
  await page.click("#lib-save");
}

test("browser: scoring, vague words, sample draft, and structured prompt on a 390x844 screen", async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const { page, errors, external } = await openPage(context);
  assert.equal(await page.isVisible("#results"), false);
  await page.click("#sample");
  assert.equal(await page.inputValue("#draft"), WEAK);
  assert.match(await page.textContent("#score-line"), /^Score: 0 of 5 parts present \(0 of 100\)$/);
  assert.deepEqual(await dimsOf(page), ["role=Missing", "context=Missing", "constraints=Missing", "format=Missing", "examples=Missing"]);
  assert.deepEqual(await page.$$eval("#vague-list li", (ls) => ls.map((l) => l.textContent)), ["good", "nice", "some", "etc.", "quickly"]);

  await page.fill("#draft", STRONG);
  await page.click("#analyze");
  assert.match(await page.textContent("#score-line"), /^Score: 5 of 5 parts present \(100 of 100\)$/);
  assert.deepEqual(await dimsOf(page), ["role=Present", "context=Present", "constraints=Present", "format=Present", "examples=Present"]);
  assert.match(await page.textContent("#vague-line"), /No flagged vague words/);
  const structured = await page.inputValue("#structured");
  assert.ok(structured.startsWith("Role:\nYou are a patient newsletter editor."));
  assert.ok(structured.includes("\nOutput Format:\nReturn a numbered list."));

  await page.fill("#draft", "   ");
  await page.click("#analyze");
  assert.match(await page.textContent("#fixer-status"), /Paste a draft prompt first/);

  const box = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  assert.equal(box.sw, box.cw, "no horizontal scroll at 390px");
  assert.deepEqual(errors, []);
  assert.deepEqual(external, [], "no external requests");
  await context.close();
});

test("browser: library save, search, tag filter, edit, delete, and localStorage persistence", async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const { page, errors } = await openPage(context);
  await page.click("#tab-library");
  assert.equal(await page.isVisible("#panel-library"), true);
  assert.equal(await page.isVisible("#panel-fixer"), false);
  assert.match(await page.textContent("#lib-count"), /No saved prompts yet/);

  await savePrompt(page, "", "", "body");
  assert.match(await page.textContent("#lib-status"), /Add a title/);

  await savePrompt(page, "Welcome email", "email, onboarding", "Write a warm welcome email for new users.");
  await savePrompt(page, "Blog outline", "blog, Marketing", "Outline a blog post about sourdough.");
  await savePrompt(page, "Bug report summary", "dev", "Summarize the bug report in three bullets.");
  assert.deepEqual(await titlesOf(page), ["Bug report summary", "Blog outline", "Welcome email"]);
  assert.match(await page.textContent("#lib-count"), /Showing 3 of 3 saved prompts/);

  const stored = JSON.parse(await page.evaluate((k) => localStorage.getItem(k), KEY));
  assert.equal(stored.prompts.length, 3);

  await page.fill("#lib-search", "sourdough");
  assert.deepEqual(await titlesOf(page), ["Blog outline"]);
  await page.fill("#lib-search", "EMAIL");
  assert.deepEqual(await titlesOf(page), ["Welcome email"]);
  await page.fill("#lib-search", "");

  await page.selectOption("#lib-tag-filter", "marketing");
  assert.deepEqual(await titlesOf(page), ["Blog outline"]);
  await page.selectOption("#lib-tag-filter", "email");
  assert.deepEqual(await titlesOf(page), ["Welcome email"]);
  await page.selectOption("#lib-tag-filter", "");
  assert.equal((await titlesOf(page)).length, 3);

  // Edit
  const blog = page.locator("#lib-list .lib-item", { hasText: "Blog outline" });
  await blog.locator('button[data-action="edit"]').click();
  assert.equal(await page.inputValue("#lib-title"), "Blog outline");
  await page.fill("#lib-title", "Blog outline v2");
  await page.click("#lib-save");
  assert.deepEqual(await titlesOf(page), ["Bug report summary", "Blog outline v2", "Welcome email"]);

  // Reload: persistence
  await page.reload({ waitUntil: "load" });
  await page.click("#tab-library");
  assert.deepEqual(await titlesOf(page), ["Bug report summary", "Blog outline v2", "Welcome email"]);

  // Delete
  await page.locator("#lib-list .lib-item", { hasText: "Bug report summary" }).locator('button[data-action="delete"]').click();
  assert.deepEqual(await titlesOf(page), ["Blog outline v2", "Welcome email"]);
  await page.reload({ waitUntil: "load" });
  await page.click("#tab-library");
  assert.deepEqual(await titlesOf(page), ["Blog outline v2", "Welcome email"]);
  assert.equal(JSON.parse(await page.evaluate((k) => localStorage.getItem(k), KEY)).prompts.length, 2);

  // Save structured prompt to the library
  await page.click("#tab-fixer");
  await page.fill("#draft", STRONG);
  await page.click("#analyze");
  await page.click("#save-structured");
  assert.equal(await page.isVisible("#panel-library"), true);
  assert.ok((await page.inputValue("#lib-body")).startsWith("Role:\nYou are a patient newsletter editor."));
  await page.fill("#lib-title", "Newsletter editor");
  await page.click("#lib-save");
  assert.deepEqual(await titlesOf(page), ["Newsletter editor", "Blog outline v2", "Welcome email"]);
  assert.deepEqual(errors, []);
  await context.close();
});

test("browser: JSON export and import, with an XSS payload rendered as plain text only", async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const { page, errors } = await openPage(context);
  await page.click("#tab-library");
  await savePrompt(page, "Export me", "one, two", "Body of the exported prompt.");

  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#lib-export")]);
  assert.equal(download.suggestedFilename(), "prompt-library.json");
  const exportedPath = path.join(tmp, "exported.json");
  await download.saveAs(exportedPath);
  const exported = JSON.parse(readFileSync(exportedPath, "utf8"));
  assert.equal(exported.app, "fmp-prompt-fixer");
  assert.equal(exported.prompts.length, 1);
  assert.equal(exported.prompts[0].title, "Export me");
  assert.deepEqual(exported.prompts[0].tags, ["one", "two"]);

  // Fresh browser profile: import the exported file.
  const fresh = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const second = await openPage(fresh);
  await second.page.click("#tab-library");
  await second.page.setInputFiles("#lib-import-file", exportedPath);
  await second.page.waitForFunction(() => document.querySelectorAll("#lib-list .lib-item").length === 1);
  assert.deepEqual(await titlesOf(second.page), ["Export me"]);

  // XSS payload in title, tags, and body.
  const payloadTitle = '<img src=x onerror="window.__xss=1">Title';
  const payloadBody = '<script>window.__xss=1<\/script><svg onload="window.__xss=1"></svg> & "quotes"';
  const payloadTag = '<b onmouseover="window.__xss=1">tag</b>';
  const xssPath = path.join(tmp, "xss.json");
  writeFileSync(xssPath, JSON.stringify({ app: "fmp-prompt-fixer", version: 1, prompts: [{ id: "xss1", title: payloadTitle, tags: [payloadTag], body: payloadBody }] }));
  await second.page.setInputFiles("#lib-import-file", xssPath);
  await second.page.waitForFunction(() => document.querySelectorAll("#lib-list .lib-item").length === 2);
  const xssItem = second.page.locator('#lib-list .lib-item[data-id="xss1"]');
  assert.equal(await xssItem.locator(".lib-item-title").textContent(), payloadTitle);
  assert.equal(await xssItem.locator(".lib-item-body").textContent(), payloadBody);
  assert.equal(await xssItem.locator(".tag").textContent(), payloadTag);
  assert.equal(await second.page.locator("#lib-list img, #lib-list script, #lib-list svg, #lib-list b").count(), 0, "payload created no elements");
  assert.equal(await second.page.evaluate(() => window.__xss), undefined, "payload did not run");
  const options = await second.page.$$eval("#lib-tag-filter option", (os) => os.map((o) => o.textContent));
  assert.ok(options.includes(payloadTag), "tag filter shows the tag as plain text");
  assert.equal(await second.page.locator("#lib-tag-filter b").count(), 0);

  // Reload keeps imported items and still renders them as text.
  await second.page.reload({ waitUntil: "load" });
  await second.page.click("#tab-library");
  assert.equal((await titlesOf(second.page)).length, 2);
  assert.equal(await second.page.locator("#lib-list img, #lib-list script, #lib-list svg").count(), 0);
  assert.equal(await second.page.evaluate(() => window.__xss), undefined);

  // Invalid files are rejected and change nothing.
  const badPath = path.join(tmp, "bad.json");
  writeFileSync(badPath, JSON.stringify({ prompts: [{ title: "No body" }] }));
  await second.page.setInputFiles("#lib-import-file", badPath);
  await second.page.waitForFunction(() => /Import stopped/.test(document.getElementById("io-status").textContent));
  assert.equal((await titlesOf(second.page)).length, 2);
  const junkPath = path.join(tmp, "junk.json");
  writeFileSync(junkPath, "this is not json");
  await second.page.setInputFiles("#lib-import-file", junkPath);
  await second.page.waitForFunction(() => /not valid JSON/.test(document.getElementById("io-status").textContent));
  assert.equal((await titlesOf(second.page)).length, 2);

  assert.deepEqual(errors, []);
  assert.deepEqual(second.errors, []);
  await fresh.close();
  await context.close();
});

// ---------- Competitor match and beat upgrades ----------

test("upgrade: Task and Done when extra checks", () => {
  assert.deepEqual({ ...api.extraChecks(WEAK) }, { task: true, done: false });
  assert.deepEqual({ ...api.extraChecks("Done when: the answer lists 5 steps.") }, { task: false, done: true });
  assert.deepEqual({ ...api.extraChecks(STRONG) }, { task: true, done: false });
  assert.deepEqual({ ...api.extraChecks("") }, { task: false, done: false });
  assert.equal(api.extraChecks("Success criteria: every claim cites the notes.").done, true);
});

test("upgrade: flags conflicts, heavy don't chains, and very long prompts", () => {
  const kinds = (t) => api.findFlags(t).map((f) => f.kind);
  assert.deepEqual([...kinds("Keep it short but be comprehensive.")], ["conflict"]);
  assert.deepEqual([...kinds("Summarize the notes and expand on the key points.")], ["conflict"]);
  assert.deepEqual([...kinds("Don't use jargon. Do not use slang. Never use emojis.")], ["donts"]);
  assert.deepEqual([...kinds("Don't use jargon. Do not use slang.")], []);
  assert.deepEqual([...kinds(Array(360).fill("word").join(" ") + ".")], ["long"]);
  assert.deepEqual([...kinds("Write " + "a very long clause ".repeat(70))], ["long"]);
  assert.deepEqual([...kinds(WEAK)], []);
  assert.deepEqual([...kinds(STRONG)], []);
  assert.match(api.findFlags("Keep it short but be comprehensive.")[0].text, /^Conflicting instructions/);
});

test("upgrade: What changed list gives a plain reason for each change, and fills replace suggestions", () => {
  const weak = api.buildStructuredPlus(WEAK, {});
  assert.ok(weak.changes.length >= 6);
  assert.ok(weak.changes.every((c) => typeof c === "string" && c.length > 20));
  assert.ok(weak.changes.some((c) => c.startsWith("Added a Role section") && c.includes("because your draft did not include a role")));
  assert.ok(weak.changes.some((c) => c.startsWith("Added an Output Format section")));
  assert.ok(weak.changes.some((c) => c.includes("vague words to replace: good, nice, some, etc., quickly")));
  assert.ok(weak.changes.some((c) => c.startsWith("Added a Done when section")));
  assert.match(weak.text, /\nDone when:\n\[Optional: say how to tell the answer is complete\.\]$/);
  assert.ok(weak.text.startsWith(api.buildStructured(WEAK)), "same six sections as the base structured prompt");

  const filled = api.buildStructuredPlus(WEAK, { role: "You are a product marketer.", done: "Done when it names 3 benefits." });
  assert.ok(filled.text.includes("Role:\nYou are a product marketer."));
  assert.ok(filled.text.includes("Done when:\nDone when it names 3 benefits."));
  assert.ok(filled.changes.some((c) => c.startsWith("Filled in Role with your entry")));
  assert.equal(JSON.stringify(api.buildStructuredPlus(WEAK, {})), JSON.stringify(weak), "deterministic");

  const strong = api.buildStructuredPlus(STRONG + "\nDone when: the list has one edit per sentence.", {});
  assert.ok(strong.changes.some((c) => c.startsWith("Moved your Role wording into the Role section")));
  assert.ok(strong.text.includes("Done when:\nthe list has one edit per sentence."));
});

test("upgrade: structured score counts only sections with real content", () => {
  const weak = api.buildStructuredPlus(WEAK, {});
  assert.equal(api.scorePrompt(WEAK).score, 0);
  assert.equal(api.scoreStructured(weak.text).score, 0, "square bracket suggestions do not count");
  const filled = api.buildStructuredPlus(WEAK, { role: "You are a product marketer.", format: "A numbered list." });
  assert.equal(api.scoreStructured(filled.text).score, 2);
  const strong = api.buildStructuredPlus(STRONG, {});
  assert.equal(api.scoreStructured(strong.text).score, 5);
});

test("upgrade: 7 generic starter prompts with placeholders, and placeholder fill-in logic", () => {
  assert.ok(api.starters.length >= 6 && api.starters.length <= 8);
  const ids = new Set();
  for (const st of api.starters) {
    assert.ok(st.title && st.body && Array.isArray(st.tags));
    assert.ok(!ids.has(st.id));
    ids.add(st.id);
    assert.ok(api.findPlaceholders(st.body).length >= 2, st.title + " has placeholders");
    assert.equal(/[\u2013\u2014]/.test(st.title + st.body), false);
    assert.equal(/\b(chatgpt|openai|gpt|claude|gemini|google|microsoft|amazon|etsy|shopify|facebook|instagram|tiktok|linkedin|notion|slack)\b/i.test(st.title + " " + st.body), false, st.title + " names a brand");
  }
  assert.deepEqual([...api.findPlaceholders("Hi {{name}}, {{ name }} and {{topic}}.")], ["name", "topic"]);
  assert.equal(api.fillPlaceholders("Hi {{name}} from {{city}}", { name: "Sam" }), "Hi Sam from {{city}}");
  assert.equal(api.fillPlaceholders("Hi {{name}}", { name: "   " }), "Hi {{name}}", "blank fill keeps the placeholder");
  assert.equal(api.fillPlaceholders("{{constructor}}", {}), "{{constructor}}");
});

test("browser upgrade: extra checks, flags, fill-in fields, before and after, What changed, rule-based labels", async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const { page, errors, external } = await openPage(context);
  await page.click("#sample");
  assert.deepEqual(await page.$$eval("#extra-checks li", (ls) => ls.map((l) => l.getAttribute("data-check") + "=" + l.querySelector(".badge").textContent)), ["task=Present", "done=Missing"]);
  assert.match(await page.textContent("#flags-line"), /No conflicting instructions/);
  assert.equal(await page.textContent("#before-score"), "0 of 5");
  assert.equal(await page.textContent("#after-score"), "0 of 5");
  assert.ok((await page.$$eval("#changes-list li", (ls) => ls.length)) >= 6);
  for (const id of ["#compare-rule-note", "#changes-rule-note"]) {
    const t = await page.textContent(id);
    assert.match(t, /Local rule-based rubric checks, not AI or LLM scoring\./);
  }
  assert.deepEqual(await page.$$eval("#fill-fields input", (ls) => ls.map((l) => l.id)), ["fill-role", "fill-context", "fill-constraints", "fill-format", "fill-examples", "fill-done"]);

  // Fill-in field with an HTML payload goes into the textarea as plain text.
  await page.fill("#fill-role", "You are a <img src=x onerror=window.__xss=1> marketer.");
  assert.ok((await page.inputValue("#structured")).includes("Role:\nYou are a <img src=x onerror=window.__xss=1> marketer."));
  assert.equal(await page.locator("#results img").count(), 0);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.equal(await page.textContent("#after-score"), "1 of 5");
  assert.equal(await page.textContent("#before-score"), "0 of 5");
  assert.ok((await page.$$eval("#changes-list li", (ls) => ls.map((l) => l.textContent))).some((c) => c.startsWith("Filled in Role")));

  await page.fill("#draft", STRONG);
  await page.click("#analyze");
  assert.equal(await page.textContent("#before-score"), "5 of 5");
  assert.equal(await page.textContent("#after-score"), "5 of 5");
  assert.deepEqual(await page.$$eval("#fill-fields input", (ls) => ls.map((l) => l.id)), ["fill-done"], "only missing parts get fill-in fields");

  await page.fill("#draft", "Keep it short but be comprehensive. Don't use jargon. Do not use slang. Never use emojis.");
  await page.click("#analyze");
  assert.deepEqual(await page.$$eval("#flags-list li", (ls) => ls.map((l) => l.getAttribute("data-flag"))), ["conflict", "donts"]);

  // Manual edit of the structured prompt updates the after score.
  await page.fill("#draft", WEAK);
  await page.click("#analyze");
  const st = await page.inputValue("#structured");
  await page.fill("#structured", st.replace("[Add a role, for example: You are an experienced editor who writes clearly for beginners.]", "You are a patient editor."));
  assert.equal(await page.textContent("#after-score"), "1 of 5");

  const box = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  assert.equal(box.sw, box.cw, "no horizontal scroll at 390px");
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  await context.close();
});

test("browser upgrade: starter prompts load once, persist, and placeholder fill-ins render an XSS payload as plain text", async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["clipboard-read", "clipboard-write"] });
  const { page, errors } = await openPage(context);
  await page.click("#tab-library");
  await page.click("#lib-starters");
  assert.match(await page.textContent("#starters-status"), /^Added 7 starter prompts/);
  const titles = await titlesOf(page);
  assert.equal(titles.length, 7);
  for (const t of ["Summarize a text", "Reply to an email", "Make a checklist", "Compare options", "Clean up meeting notes", "Write a product description", "Explain a topic simply"]) {
    assert.ok(titles.includes(t), t);
  }
  await page.click("#lib-starters");
  assert.match(await page.textContent("#starters-status"), /already in your library/);
  assert.equal((await titlesOf(page)).length, 7, "no duplicates");

  await page.reload({ waitUntil: "load" });
  await page.click("#tab-library");
  assert.equal((await titlesOf(page)).length, 7, "starters persist in localStorage");

  await page.selectOption("#lib-tag-filter", "starter");
  assert.equal((await titlesOf(page)).length, 7);
  await page.selectOption("#lib-tag-filter", "");

  const item = page.locator('#lib-list .lib-item[data-id="starter-summarize"]');
  assert.deepEqual(await item.locator(".ph-box label").allTextContents(), ["{{audience}}", "{{source_text}}", "{{word_limit}}", "{{format, for example 5 bullet points}}"]);
  const payload = '<img src=x onerror="window.__xss=1"><script>window.__xss=1<\/script>';
  await item.locator(".ph-box input").first().fill(payload);
  const preview = await item.locator(".ph-preview").textContent();
  assert.ok(preview.includes("The reader is " + payload + " and needs"));
  assert.equal(await page.locator("#lib-list img, #lib-list script").count(), 0, "payload created no elements");
  assert.equal(await page.evaluate(() => window.__xss), undefined, "payload did not run");

  await item.locator('button[data-action="copy-filled"]').click();
  await page.waitForFunction(() => /Copied|Copy did not work/.test(document.querySelector('#lib-list .lib-item[data-id="starter-summarize"] .lib-item-status').textContent));
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  if (clip) {
    assert.ok(clip.includes(payload));
    assert.ok(clip.includes("{{source_text}}"), "unfilled blanks stay");
  }

  // Placeholder name that is itself markup, imported from JSON, is shown as plain text.
  const evilPath = path.join(tmp, "placeholder-xss.json");
  writeFileSync(evilPath, JSON.stringify({ app: "fmp-prompt-fixer", version: 1, prompts: [{ id: "phxss", title: "Placeholder name test", tags: [], body: "Hello {{<img src=x onerror=window.__xss=1>}}" }] }));
  await page.setInputFiles("#lib-import-file", evilPath);
  await page.waitForFunction(() => document.querySelector('#lib-list .lib-item[data-id="phxss"]'));
  const evil = page.locator('#lib-list .lib-item[data-id="phxss"]');
  assert.deepEqual(await evil.locator(".ph-box label").allTextContents(), ["{{<img src=x onerror=window.__xss=1>}}"]);
  assert.equal(await page.locator("#lib-list img").count(), 0);
  assert.equal(await page.evaluate(() => window.__xss), undefined);

  // Delete a starter; it stays deleted after reload until added again.
  await page.locator('#lib-list .lib-item[data-id="starter-explain"] button[data-action="delete"]').click();
  assert.equal((await titlesOf(page)).length, 7);
  assert.deepEqual(errors, []);
  await context.close();
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

for (const slug of ["1099-nec-or-1099-k-check", "amazon-coi-check"]) {
  test(slug + " email form describes what it sends", () => {
    const html = readFileSync(new URL("../tools/" + slug + "/index.html", import.meta.url), "utf8");
    const sentence = "If you submit this form, your email address, your consent and basic signup details are sent to Brevo. GoatCounter counts form submissions.";
    assert.equal(html.split(sentence).length - 1, 1);
    assert.equal(html.includes("The form sends only the email address you type."), false);
    assert.ok(html.includes('<p id="reminder-note">The weekly First Mover Projects email includes a reminder before deadlines like this one. Double opt-in. Unsubscribe any time. This check stays in your browser. ' + sentence + ' <a href="https://firstmoverprojects.com/privacy.html">Privacy Policy</a>.</p>'));
  });
}

test("1099 FAQ describes what the email form and analytics send", () => {
  const html = readFileSync(new URL("../tools/1099-nec-or-1099-k-check/index.html", import.meta.url), "utf8");
  const question = "Does this check upload my answers?";
  const answer = "No. The check runs in your browser. The answers are not uploaded. If you submit the optional reminder form, your email address, your consent and basic signup details are sent to Brevo. GoatCounter analytics counts visits, clicks and form submissions.";
  const visible = "<h3>" + question + "</h3>\n<p>" + answer + "</p>";
  assert.equal(html.split(visible).length - 1, 1);
  const data = Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g), (m) => JSON.parse(m[1]));
  const questions = data.flatMap((d) => Array.isArray(d.mainEntity) ? d.mainEntity : []).filter((q) => q.name === question);
  assert.equal(questions.length, 1);
  assert.equal(questions[0].acceptedAnswer.text, answer);
  assert.equal(html.includes("sends only the address you type"), false);
});

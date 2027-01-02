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

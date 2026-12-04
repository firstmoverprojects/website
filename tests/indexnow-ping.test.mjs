// IndexNow must not submit a page whose robots meta contains noindex.
// The script reads this checkout and --dry-run never contacts the network.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SCRIPT = path.join(ROOT, "scripts/indexnow_ping.py");
const NOINDEX = "https://firstmoverprojects.com/games/shutter-cats/";
const INDEXABLE = "https://firstmoverprojects.com/privacy.html";

function run(args) {
  const result = spawnSync("python3", [SCRIPT, ...args], { cwd: ROOT, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result;
}

test("a noindex page is skipped and an indexable page is still pinged", () => {
  const result = run(["--dry-run", NOINDEX, INDEXABLE]);
  const body = JSON.parse(result.stdout);
  assert.deepEqual(body.urlList, [INDEXABLE]);
  assert.equal(result.stdout.includes(NOINDEX), false);
  assert.match(result.stderr, /^skip noindex: games\/shutter-cats\/index\.html$/m);

  const onlyNoindex = run(["--dry-run", NOINDEX]);
  assert.equal(onlyNoindex.stdout, "");
  assert.match(onlyNoindex.stderr, /skip noindex: games\/shutter-cats\/index\.html/);
  assert.match(onlyNoindex.stderr, /No indexable URLs to submit\./);

  const probe = spawnSync("python3", ["-c", `
import importlib.util
spec = importlib.util.spec_from_file_location("indexnow_ping", ${JSON.stringify(SCRIPT)})
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
samples = [
    ('<meta content="NOINDEX, follow" name="robots">', True),
    ("<meta name='robots' content='noindex'>", True),
    ('<meta name="robots" content="index, follow">', False),
    ('<meta name="googlebot" content="noindex">', False),
    ('<meta name="description" content="pages marked noindex stay out">', False),
]
for html, expected in samples:
    got = mod.html_is_noindex(html)
    if got != expected:
        raise SystemExit(repr(html) + " -> " + repr(got))
`], { cwd: ROOT, encoding: "utf8" });
  assert.equal(probe.status, 0, probe.stdout + probe.stderr);
});

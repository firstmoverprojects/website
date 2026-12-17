// Manual stale-chip checker. Uses a fixed --today so the unit suite does not
// fail as later dates pass. The script itself is not a CI check.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import { findStaleChips } from "../scripts/check-stale-chips.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

const FIXTURE = [
  '<tr class="dated-item" data-date="Dec 15, 2026"><td><span class="chip" data-chip="status">Upcoming</span></td></tr>',
  '<tr class="dated-item" data-date="Dec 17, 2026"><td><span class="chip" data-chip="status">Upcoming</span></td></tr>',
  '<tr class="dated-item" data-date="Jan 1, 2027"><td><span class="chip" data-chip="status">Upcoming</span></td></tr>',
  '<li class="dated-item" data-date="Nov 19, 2026, 3 p.m. ET" data-past-label="Expired. Passed Nov 19"><span class="chip chip--past chip--expired" data-chip="status">Expired. Passed Nov 19</span></li>',
  '<tr class="dated-item" data-date="Jan 4, 2027"><td><span class="chip" data-chip="status">Upcoming</span></td></tr>'
].join("\n");

test("stale Upcoming chips are dates before a fixed today", () => {
  const onDec17 = findStaleChips(FIXTURE, "fixture.html", "2026-12-17");
  assert.deepEqual(onDec17.map((hit) => hit.date), ["Dec 15, 2026"]);

  const onJan2 = findStaleChips(FIXTURE, "fixture.html", "2027-01-02");
  assert.deepEqual(onJan2.map((hit) => hit.date), ["Dec 15, 2026", "Dec 17, 2026", "Jan 1, 2027"]);
  assert.equal(onJan2.some((hit) => hit.date === "Jan 4, 2027"), false);

  const live = spawnSync(process.execPath, ["scripts/check-stale-chips.mjs", "--today", "2026-12-17"], {
    cwd: ROOT,
    encoding: "utf8"
  });
  assert.equal(live.status, 0, `${live.stdout}\n${live.stderr}`);
  assert.match(live.stdout, /0 stale Upcoming chips before 2026-12-17/);
});

#!/usr/bin/env node
// List static Upcoming status chips whose data-date is before a calendar day.
// Manual or nightly check. Not part of site-checks or the unit suite runner:
// wiring it in would fail unrelated pull requests as dates pass.
//
//   node scripts/check-stale-chips.mjs
//   node scripts/check-stale-chips.mjs --today 2026-12-17
//   npm run check:stale-chips -- --today 2026-12-17
//
// A chip counts when its text is Upcoming, it sits in a .dated-item, and that
// item's data-date is a calendar day before --today (default: the local date).
// The same calendar day stays upcoming. Prints one line per stale chip and
// exits 1 when any are found. Prints "0 stale Upcoming chips" and exits 0
// when the static HTML is already current.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKIP_DIRS = new Set(["node_modules", ".git", "offer-page-screenshots", "playwright-report", "test-results"]);

const MONTHS = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12
};

export function parseDataDate(text) {
  const match = /^\s*([A-Za-z]+)\.?\s+(\d{1,2}),\s*(\d{4})\b/.exec(String(text || ""));
  if (!match) return null;
  const month = MONTHS[match[1].toLowerCase()];
  const day = Number(match[2]);
  const year = Number(match[3]);
  if (!month) return null;
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null;
  return { year, month, day, key: year * 10000 + month * 100 + day };
}

export function parseToday(text) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null;
  return { year, month, day, key: year * 10000 + month * 100 + day, iso: `${match[1]}-${match[2]}-${match[3]}` };
}

export function localTodayIso(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

function attr(tag, name) {
  const match = new RegExp(`\\b${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, "i").exec(tag);
  return match ? match[2] : null;
}

export function findStaleChips(html, file, todayIso) {
  const today = parseToday(todayIso);
  if (!today) throw new Error(`--today must be YYYY-MM-DD, got ${todayIso}`);
  const hits = [];
  const chipRe = /<([a-zA-Z][\w:-]*)\b([^>]*\bdata-chip\s*=\s*(["'])status\3[^>]*)>([\s\S]*?)<\/\1\s*>/gi;
  let chip;
  while ((chip = chipRe.exec(html))) {
    const label = chip[4].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    if (label !== "Upcoming") continue;
    const before = html.slice(0, chip.index);
    const opens = [...before.matchAll(/<([a-zA-Z][\w:-]*)\b[^>]*\bclass\s*=\s*(["'])[^"']*\bdated-item\b[^"']*\2[^>]*>/gi)];
    const open = opens.length ? opens[opens.length - 1][0] : "";
    const dateText = open ? attr(open, "data-date") : null;
    const parsed = dateText == null ? null : parseDataDate(dateText);
    if (parsed && parsed.key >= today.key) continue;
    hits.push({
      file,
      line: lineAt(html, chip.index),
      date: dateText,
      label,
      reason: dateText == null ? "missing data-date" : (parsed ? "" : "unparsed data-date")
    });
  }
  return hits;
}

export function formatReport(hits, todayIso) {
  if (hits.length === 0) return `0 stale Upcoming chips before ${todayIso}\n`;
  const lines = hits.map((hit) => {
    const date = hit.date == null ? "" : hit.date;
    const note = hit.reason ? ` ${hit.reason}` : "";
    return `${hit.file}:${hit.line} data-date="${date}" chip="Upcoming"${note}`;
  });
  const noun = hits.length === 1 ? "chip" : "chips";
  lines.push(`${hits.length} stale Upcoming ${noun} before ${todayIso}`);
  return `${lines.join("\n")}\n`;
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith(".html")) out.push(full);
  }
  return out;
}

export function scanRoot(root, todayIso) {
  const hits = [];
  for (const full of walk(root).sort()) {
    const rel = path.relative(root, full).split(path.sep).join("/");
    hits.push(...findStaleChips(readFileSync(full, "utf8"), rel, todayIso));
  }
  return hits;
}

export function parseArgs(argv, now = new Date()) {
  let today = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") return { help: true };
    if (arg === "--today") {
      today = argv[i + 1];
      i += 1;
      if (!today || today.startsWith("--")) return { error: "--today needs YYYY-MM-DD" };
    } else if (arg.startsWith("--today=")) {
      today = arg.slice("--today=".length);
    } else {
      return { error: `unknown argument ${arg}` };
    }
  }
  const iso = today || localTodayIso(now);
  if (!parseToday(iso)) return { error: `--today must be YYYY-MM-DD, got ${iso}` };
  return { today: iso };
}

function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write("Usage: node scripts/check-stale-chips.mjs [--today YYYY-MM-DD]\n");
    return 0;
  }
  if (args.error) {
    process.stderr.write(`${args.error}\n`);
    return 2;
  }
  const hits = scanRoot(ROOT, args.today);
  process.stdout.write(formatReport(hits, args.today));
  return hits.length === 0 ? 0 : 1;
}

const invoked = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invoked) process.exit(main(process.argv.slice(2)));

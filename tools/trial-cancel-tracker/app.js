(function () {
  "use strict";
  var KEY = "fmp-trial-cancel-tracker-v1";
  var CYCLES = { weekly: "Weekly", monthly: "Monthly", annual: "Annual", trial: "One-time trial renewal" };
  var STATUSES = { active: "Active", cancelled: "Cancelled", keeping: "Keeping" };
  var MAX_ITEMS = 200;
  var MAX_FILE = 200000;
  var DEFAULT_BUFFER = 2;
  var MAX_BUFFER = 14;
  var MAX_NOTICE = 365;
  var items = [];
  var buffer = DEFAULT_BUFFER;
  var editingId = null;
  var sortMode = "urgency";
  var ALLOWED_KEYS = ["id", "name", "cancelBy", "cycle", "amount", "notes", "dateMode", "renewalDate", "noticeDays", "bufferDays", "status"];

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function isDate(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
    if (y < 1970 || y > 2999 || m < 1 || m > 12 || d < 1) return false;
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }
  function dayNum(s) { return Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000; }
  function daysLeft(s) { return dayNum(s) - dayNum(todayStr()); }
  function addDays(s, n) {
    var dt = new Date((dayNum(s) + n) * 86400000);
    return dt.getUTCFullYear() + "-" + pad(dt.getUTCMonth() + 1) + "-" + pad(dt.getUTCDate());
  }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function shortDate(s) {
    var out = MONTHS[+s.slice(5, 7) - 1] + " " + (+s.slice(8, 10));
    if (s.slice(0, 4) !== todayStr().slice(0, 4)) out += ", " + s.slice(0, 4);
    return out;
  }
  function money(n) {
    return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function round2(n) { return Math.round(n * 100) / 100; }
  function newId() {
    return "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function has(obj, k) { return typeof k === "string" && Object.prototype.hasOwnProperty.call(obj, k); }
  function isWhole(n, max) { return typeof n === "number" && isFinite(n) && Math.floor(n) === n && n >= 0 && n <= max; }
  function plural(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }

  function yearlyCost(it) {
    if (it.cycle === "weekly") return it.amount * 52;
    if (it.cycle === "monthly") return it.amount * 12;
    if (it.cycle === "annual") return it.amount;
    return 0;
  }

  // Normalizes one item. Old (v1) items without the new fields become direct
  // cancel-by items with status Active. Returns null when invalid.
  function validItem(o, strict) {
    if (!o || typeof o !== "object" || Array.isArray(o)) return null;
    if (strict) {
      var keys = Object.keys(o);
      for (var i = 0; i < keys.length; i++) {
        if (ALLOWED_KEYS.indexOf(keys[i]) === -1) return null;
      }
    }
    var name = typeof o.name === "string" ? o.name.trim() : "";
    if (!name || name.length > 80) return null;
    if (!has(CYCLES, o.cycle)) return null;
    if (typeof o.amount !== "number" || !isFinite(o.amount) || o.amount < 0 || o.amount > 1000000) return null;
    var notes = o.notes == null ? "" : o.notes;
    if (typeof notes !== "string" || notes.length > 300) return null;
    var status = o.status == null ? "active" : o.status;
    if (!has(STATUSES, status)) return null;
    var mode = o.dateMode == null ? "cancel" : o.dateMode;
    if (mode !== "cancel" && mode !== "renewal") return null;
    var out = { id: "", name: name, cancelBy: "", cycle: o.cycle, amount: round2(o.amount), notes: notes, dateMode: mode, renewalDate: "", noticeDays: 0, bufferDays: 0, status: status };
    if (mode === "renewal") {
      if (!isDate(o.renewalDate)) return null;
      var notice = o.noticeDays == null ? 0 : o.noticeDays;
      var buf = o.bufferDays == null ? DEFAULT_BUFFER : o.bufferDays;
      if (!isWhole(notice, MAX_NOTICE) || !isWhole(buf, MAX_BUFFER)) return null;
      out.renewalDate = o.renewalDate;
      out.noticeDays = notice;
      out.bufferDays = buf;
      out.cancelBy = addDays(o.renewalDate, -(notice + buf));
      if (strict && o.cancelBy != null && o.cancelBy !== out.cancelBy) return null;
    } else {
      if (!isDate(o.cancelBy)) return null;
      out.cancelBy = o.cancelBy;
    }
    out.id = typeof o.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(o.id) ? o.id : newId();
    return out;
  }

  function dedupeIds(list) {
    var seen = {};
    list.forEach(function (it) {
      if (seen[it.id]) it.id = newId();
      seen[it.id] = true;
    });
    return list;
  }

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { return; }
    if (!raw) return;
    try {
      var data = JSON.parse(raw);
      if (data && isWhole(data.buffer, MAX_BUFFER)) buffer = data.buffer;
      var arr = data && Array.isArray(data.items) ? data.items : [];
      var out = [];
      arr.slice(0, MAX_ITEMS).forEach(function (o) {
        var v = validItem(o, false);
        if (v) out.push(v);
      });
      items = dedupeIds(out);
    } catch (e) {
      items = [];
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: 2, buffer: buffer, items: items }));
      return true;
    } catch (e) {
      setStatus("Could not save in this browser. Your list may not be kept after you close the page.");
      return false;
    }
  }

  function setStatus(msg) { $("status").textContent = msg || ""; }
  function setFormError(msg) {
    var e = $("form-error");
    e.textContent = msg || "";
    e.hidden = !msg;
  }

  function sorted() {
    var list = items.slice();
    list.sort(function (a, b) {
      if (sortMode === "amount") {
        if (b.amount !== a.amount) return b.amount - a.amount;
      } else if (sortMode === "yearly") {
        var ya = yearlyCost(a), yb = yearlyCost(b);
        if (yb !== ya) return yb - ya;
      }
      if (a.cancelBy !== b.cancelBy) return a.cancelBy < b.cancelBy ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return list;
  }

  function leftText(n) {
    if (n < 0) return plural(-n, "day") + " overdue";
    if (n === 0) return "due today";
    return plural(n, "day") + " left";
  }

  function badgeFor(n) {
    if (n < 0) return { cls: "past", text: "Past due (" + (-n) + (-n === 1 ? " day ago)" : " days ago)") };
    if (n === 0) return { cls: "today", text: "Due today" };
    var t = n + (n === 1 ? " day left" : " days left");
    return { cls: n <= 3 ? "soon" : "ok", text: t };
  }

  function findItem(id) {
    for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i];
    return null;
  }

  function mathText(it) {
    var n = daysLeft(it.cancelBy);
    if (it.dateMode === "renewal") {
      var parts = ["Renewal or trial end " + shortDate(it.renewalDate)];
      if (it.noticeDays > 0) parts.push("notice " + plural(it.noticeDays, "day"));
      parts.push("buffer " + plural(it.bufferDays, "day"));
      parts.push("cancel by " + shortDate(it.cancelBy) + " (" + leftText(n) + ")");
      return parts.join(", ");
    }
    return "Cancel-by date entered directly: cancel by " + shortDate(it.cancelBy) + " (" + leftText(n) + ")";
  }

  function renderStrip() {
    var weekCount = 0, weekTotal = 0, overdue = 0, saved = 0, activeYear = 0;
    items.forEach(function (it) {
      if (it.status === "cancelled") { saved += yearlyCost(it); return; }
      if (it.status !== "active") return;
      activeYear += yearlyCost(it);
      var n = daysLeft(it.cancelBy);
      if (n < 0) overdue++;
      else if (n <= 7) { weekCount++; weekTotal += it.amount; }
    });
    $("week-count").textContent = String(weekCount);
    $("week-total").textContent = money(weekTotal);
    $("week-overdue").textContent = String(overdue);
    $("week-yearly").textContent = money(activeYear);
    $("total-saved").textContent = money(saved);
    $("year-active").textContent = money(activeYear);
  }

  function renderYearly() {
    var body = $("yearly-body");
    clear(body);
    var list = items.slice().sort(function (a, b) {
      var d = yearlyCost(b) - yearlyCost(a);
      if (d) return d;
      return a.name.localeCompare(b.name);
    });
    $("yearly-empty").hidden = list.length > 0;
    $("yearly-wrap").hidden = list.length === 0;
    list.forEach(function (it) {
      var tr = el("tr");
      tr.setAttribute("data-id", it.id);
      tr.appendChild(el("td", "y-name", it.name));
      tr.appendChild(el("td", "", CYCLES[it.cycle]));
      tr.appendChild(el("td", "", STATUSES[it.status]));
      tr.appendChild(el("td", "y-cost", it.cycle === "trial" ? money(it.amount) + " one-time" : money(yearlyCost(it))));
      body.appendChild(tr);
    });
  }

  function render() {
    var list = $("item-list");
    clear(list);
    var monthly = 0, annual = 0, trial = 0;
    items.forEach(function (it) {
      if (it.status !== "active") return;
      if (it.cycle === "weekly") { monthly += it.amount * 52 / 12; annual += it.amount * 52; }
      else if (it.cycle === "monthly") { monthly += it.amount; annual += it.amount * 12; }
      else if (it.cycle === "annual") { monthly += it.amount / 12; annual += it.amount; }
      else { trial += it.amount; }
    });
    $("total-monthly").textContent = money(monthly);
    $("total-annual").textContent = money(annual);
    $("total-trial").textContent = money(trial);
    $("empty-note").hidden = items.length > 0;
    ["ics-all", "clear-all", "json-export", "csv-export", "print-btn"].forEach(function (id) {
      $(id).disabled = items.length === 0;
    });
    renderStrip();
    renderYearly();

    sorted().forEach(function (it) {
      var n = daysLeft(it.cancelBy);
      var b = badgeFor(n);
      var closed = it.status !== "active";
      var li = el("li", "item" + (!closed && b.cls !== "ok" ? " " + b.cls : "") + (closed ? " closed" : ""));
      li.setAttribute("data-id", it.id);
      li.appendChild(el("h3", "item-name", it.name));
      var meta = el("p");
      if (closed) meta.appendChild(el("span", "badge countdown", it.status === "cancelled" ? "Cancelled" : "Keeping"));
      else meta.appendChild(el("span", "badge " + b.cls + " countdown", b.text));
      meta.appendChild(el("span", "badge cycle", CYCLES[it.cycle]));
      meta.appendChild(el("span", "badge status status-" + it.status, STATUSES[it.status]));
      li.appendChild(meta);
      li.appendChild(el("p", "item-math", mathText(it)));
      li.appendChild(el("p", "item-detail", "Cancel by " + it.cancelBy + " | " + money(it.amount) + (it.cycle === "trial" ? "" : " | " + money(yearlyCost(it)) + " per year")));
      if (it.notes) li.appendChild(el("p", "notes muted", it.notes));

      var stWrap = el("p", "status-row");
      var lab = el("label", "status-label", "Status");
      var sel = el("select", "status-select");
      var sid = "status-" + it.id;
      sel.id = sid;
      lab.htmlFor = sid;
      Object.keys(STATUSES).forEach(function (k) {
        var op = el("option", "", STATUSES[k]);
        op.value = k;
        if (k === it.status) op.selected = true;
        sel.appendChild(op);
      });
      sel.setAttribute("data-action", "status");
      stWrap.appendChild(lab);
      stWrap.appendChild(sel);
      li.appendChild(stWrap);

      var actions = el("p", "actions");
      [["Edit", "edit"], ["Calendar file", "ics"], ["Delete", "delete"]].forEach(function (a) {
        var btn = el("button", "small secondary", a[0]);
        btn.type = "button";
        btn.setAttribute("data-action", a[1]);
        btn.setAttribute("aria-label", a[0] + ": " + it.name);
        actions.appendChild(btn);
      });
      li.appendChild(actions);
      list.appendChild(li);
    });
  }

  function syncMode() {
    var renewal = $("f-mode").value === "renewal";
    $("renewal-fields").hidden = !renewal;
    $("direct-fields").hidden = renewal;
    updatePreview();
  }

  function readNotice() {
    var raw = $("f-notice").value.trim();
    if (raw === "") return 0;
    var n = Number(raw);
    return isWhole(n, MAX_NOTICE) ? n : NaN;
  }

  function updatePreview() {
    var p = $("calc-preview");
    if ($("f-mode").value !== "renewal") { p.textContent = ""; return; }
    var r = $("f-renewal").value;
    var notice = readNotice();
    if (!isDate(r) || isNaN(notice)) { p.textContent = "Pick a renewal or trial-end date to see the cancel-by date."; return; }
    var cb = addDays(r, -(notice + buffer));
    p.textContent = "Renewal or trial end " + shortDate(r) + (notice ? ", notice " + plural(notice, "day") : "") + ", buffer " + plural(buffer, "day") + ", cancel by " + shortDate(cb) + " (" + cb + ").";
  }

  function resetForm() {
    editingId = null;
    $("item-form").reset();
    $("f-notice").value = "0";
    $("save-btn").textContent = "Add to list";
    $("cancel-edit").hidden = true;
    $("form-h").textContent = "Add a trial or subscription";
    setFormError("");
    syncMode();
  }

  function startEdit(it) {
    editingId = it.id;
    $("f-name").value = it.name;
    $("f-mode").value = it.dateMode;
    $("f-date").value = it.dateMode === "cancel" ? it.cancelBy : "";
    $("f-renewal").value = it.renewalDate || "";
    $("f-notice").value = String(it.noticeDays || 0);
    $("f-cycle").value = it.cycle;
    $("f-amount").value = String(it.amount);
    $("f-status").value = it.status;
    $("f-notes").value = it.notes;
    $("save-btn").textContent = "Save changes";
    $("cancel-edit").hidden = false;
    $("form-h").textContent = "Edit a trial or subscription";
    setFormError("");
    syncMode();
    $("f-name").focus();
  }

  $("f-mode").addEventListener("change", syncMode);
  $("f-renewal").addEventListener("input", updatePreview);
  $("f-notice").addEventListener("input", updatePreview);

  $("buffer-days").addEventListener("change", function () {
    var raw = this.value.trim();
    var n = raw === "" ? NaN : Number(raw);
    if (!isWhole(n, MAX_BUFFER)) {
      this.value = String(buffer);
      $("buffer-status").textContent = "Enter a whole number of days from 0 to 14.";
      return;
    }
    buffer = n;
    this.value = String(buffer);
    $("buffer-status").textContent = "Safety buffer set to " + plural(buffer, "day") + ". It applies to items added from a renewal or trial-end date from now on.";
    save();
    updatePreview();
  });

  $("item-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var amountRaw = $("f-amount").value.trim();
    var mode = $("f-mode").value === "renewal" ? "renewal" : "cancel";
    var old = editingId ? findItem(editingId) : null;
    var draft = {
      id: editingId || newId(),
      name: $("f-name").value,
      cycle: $("f-cycle").value,
      amount: amountRaw === "" ? NaN : Number(amountRaw),
      notes: $("f-notes").value,
      status: has(STATUSES, $("f-status").value) ? $("f-status").value : "active",
      dateMode: mode
    };
    if (mode === "renewal") {
      draft.renewalDate = $("f-renewal").value;
      draft.noticeDays = readNotice();
      // Keep the buffer an item was saved with unless its dates change.
      draft.bufferDays = old && old.dateMode === "renewal" && old.renewalDate === draft.renewalDate && old.noticeDays === draft.noticeDays ? old.bufferDays : buffer;
    } else {
      draft.cancelBy = $("f-date").value;
    }
    var v = validItem(draft, false);
    if (!v) {
      if (!draft.name.trim()) setFormError("Enter a service name.");
      else if (mode === "renewal" && !isDate(draft.renewalDate)) setFormError("Enter a renewal or trial-end date.");
      else if (mode === "renewal" && isNaN(draft.noticeDays)) setFormError("Enter a notice period of 0 to 365 whole days.");
      else if (mode === "cancel" && !isDate(draft.cancelBy)) setFormError("Enter a cancel-by date.");
      else setFormError("Enter an amount of $0 or more.");
      return;
    }
    if (old) {
      ALLOWED_KEYS.forEach(function (k) { if (k !== "id") old[k] = v[k]; });
      setStatus("Saved changes to " + v.name + ".");
    } else {
      if (items.length >= MAX_ITEMS) { setFormError("The list is full (" + MAX_ITEMS + " items)."); return; }
      items.push(v);
      setStatus("Added " + v.name + ".");
    }
    save();
    resetForm();
    render();
  });

  $("cancel-edit").addEventListener("click", function () { resetForm(); });

  $("sort-by").addEventListener("change", function () {
    sortMode = this.value === "amount" || this.value === "yearly" ? this.value : "urgency";
    render();
  });

  $("item-list").addEventListener("change", function (ev) {
    var sel = ev.target;
    if (!sel || sel.getAttribute("data-action") !== "status") return;
    var li = sel.closest("li[data-id]");
    var it = li && findItem(li.getAttribute("data-id"));
    if (!it || !has(STATUSES, sel.value)) return;
    it.status = sel.value;
    save();
    render();
    setStatus(it.name + " marked " + STATUSES[it.status] + ".");
    var again = $("item-list").querySelector('li[data-id="' + it.id + '"] select');
    if (again) again.focus();
  });

  $("item-list").addEventListener("click", function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-action]") : null;
    if (!btn) return;
    var li = btn.closest("li[data-id]");
    var it = li && findItem(li.getAttribute("data-id"));
    if (!it) return;
    var action = btn.getAttribute("data-action");
    if (action === "edit") startEdit(it);
    else if (action === "ics") downloadIcs([it], "cancel-by-" + slug(it.name) + ".ics");
    else if (action === "delete") {
      items = items.filter(function (x) { return x.id !== it.id; });
      if (editingId === it.id) resetForm();
      save();
      render();
      setStatus("Deleted " + it.name + ".");
    }
  });

  $("sample-btn").addEventListener("click", function () {
    var t = todayStr();
    var samples = [
      { name: "Sample Cloud Drive", cancelBy: addDays(t, 2), cycle: "monthly", amount: 9.99, notes: "Sample item. Replace with your own." },
      { name: "Sample Video Plan", dateMode: "renewal", renewalDate: addDays(t, 8), noticeDays: 0, bufferDays: buffer, cycle: "monthly", amount: 15.49, notes: "" },
      { name: "Sample Music App", cancelBy: addDays(t, 20), cycle: "annual", amount: 59.88, notes: "" },
      { name: "Sample Design Trial", cancelBy: addDays(t, 0), cycle: "trial", amount: 12, notes: "" },
      { name: "Sample News Weekly", cancelBy: addDays(t, 5), cycle: "weekly", amount: 2.99, notes: "" }
    ];
    var added = 0;
    samples.forEach(function (s) {
      if (items.length >= MAX_ITEMS) return;
      if (items.some(function (x) { return x.name === s.name; })) return;
      var v = validItem(s, false);
      if (v) { items.push(v); added++; }
    });
    save();
    render();
    setStatus(added ? "Added " + added + " sample items." : "The sample items are already in your list.");
  });

  $("clear-all").addEventListener("click", function () {
    if (!items.length) return;
    if (!window.confirm("Remove all items from this browser?")) return;
    items = [];
    resetForm();
    save();
    render();
    setStatus("Removed all items.");
  });

  $("ics-all").addEventListener("click", function () {
    var open = sorted().filter(function (it) { return it.status !== "cancelled"; });
    if (!open.length) { setStatus("Every item is marked Cancelled, so there is nothing to remind you about."); return; }
    downloadIcs(open, "trial-cancel-reminders.ics");
  });

  $("print-btn").addEventListener("click", function () { window.print(); });

  function slug(s) {
    var out = String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
    return out || "item";
  }

  function icsText(s) {
    return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
  }

  function fold(line) {
    var enc = new TextEncoder();
    if (enc.encode(line).length <= 75) return line;
    var out = [], cur = "", bytes = 0, limit = 75;
    for (var ch of line) {
      var b = enc.encode(ch).length;
      if (bytes + b > limit) {
        out.push(cur);
        cur = " ";
        bytes = 1;
      }
      cur += ch;
      bytes += b;
    }
    out.push(cur);
    return out.join("\r\n");
  }

  function stamp() {
    var d = new Date();
    return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + "T" +
      pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + "Z";
  }

  function buildIcs(list) {
    var lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//First Mover Projects//Trial Cancel-By Tracker//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH"
    ];
    var now = stamp();
    list.forEach(function (it) {
      var start = it.cancelBy.replace(/-/g, "");
      var end = addDays(it.cancelBy, 1).replace(/-/g, "");
      lines.push("BEGIN:VEVENT");
      lines.push("UID:" + it.id + "-" + start + "@trial-cancel-tracker.firstmoverprojects.com");
      lines.push("DTSTAMP:" + now);
      lines.push("DTSTART;VALUE=DATE:" + start);
      lines.push("DTEND;VALUE=DATE:" + end);
      lines.push("SUMMARY:" + icsText("Cancel by today: " + it.name));
      lines.push("DESCRIPTION:" + icsText(it.name + ", " + CYCLES[it.cycle] + ", " + money(it.amount) + ". Cancel-by date " + it.cancelBy + "." + (it.notes ? " Notes: " + it.notes : "")));
      lines.push("TRANSP:TRANSPARENT");
      lines.push("BEGIN:VALARM");
      lines.push("ACTION:DISPLAY");
      lines.push("DESCRIPTION:" + icsText("Cancel by today: " + it.name));
      lines.push("TRIGGER:-P1D");
      lines.push("END:VALARM");
      lines.push("END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
  }

  function download(filename, text, type) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.setAttribute("download", filename);
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function downloadIcs(list, filename) {
    download(filename, buildIcs(list), "text/calendar;charset=utf-8");
    setStatus("Calendar file downloaded for " + list.length + (list.length === 1 ? " item." : " items.") + " Open it in your calendar app to add the reminder.");
  }

  function exportItem(it) {
    return { id: it.id, name: it.name, cancelBy: it.cancelBy, cycle: it.cycle, amount: it.amount, notes: it.notes, dateMode: it.dateMode, renewalDate: it.renewalDate, noticeDays: it.noticeDays, bufferDays: it.bufferDays, status: it.status };
  }

  $("json-export").addEventListener("click", function () {
    if (!items.length) return;
    var data = { app: "fmp-trial-cancel-tracker", version: 2, buffer: buffer, items: sorted().map(exportItem) };
    download("trial-cancel-tracker.json", JSON.stringify(data, null, 2) + "\n", "application/json");
    $("import-status").textContent = "Exported " + items.length + (items.length === 1 ? " item" : " items") + " as JSON.";
  });

  function csvCell(v) {
    var s = String(v == null ? "" : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function buildCsv() {
    var rows = [["name", "status", "cycle", "amount", "date_mode", "renewal_or_trial_end", "notice_days", "buffer_days", "cancel_by", "days_left", "yearly_cost", "notes"]];
    sorted().forEach(function (it) {
      rows.push([it.name, STATUSES[it.status], CYCLES[it.cycle], it.amount.toFixed(2), it.dateMode === "renewal" ? "renewal or trial end" : "cancel-by date", it.renewalDate, it.dateMode === "renewal" ? it.noticeDays : "", it.dateMode === "renewal" ? it.bufferDays : "", it.cancelBy, daysLeft(it.cancelBy), it.cycle === "trial" ? "" : yearlyCost(it).toFixed(2), it.notes]);
    });
    return rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n";
  }

  $("csv-export").addEventListener("click", function () {
    if (!items.length) return;
    download("trial-cancel-tracker.csv", buildCsv(), "text/csv;charset=utf-8");
    $("import-status").textContent = "Exported " + items.length + (items.length === 1 ? " item" : " items") + " as CSV.";
  });

  function parseImport(text) {
    var data;
    try { data = JSON.parse(text); } catch (e) { return { ok: false, error: "That file is not valid JSON." }; }
    if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, error: "That file is not a tracker backup." };
    var top = Object.keys(data);
    for (var k = 0; k < top.length; k++) {
      if (["app", "version", "items", "buffer"].indexOf(top[k]) === -1) return { ok: false, error: "That file has unexpected fields." };
    }
    if (data.app != null && data.app !== "fmp-trial-cancel-tracker") return { ok: false, error: "That file is not a tracker backup." };
    if (data.version !== 1 && data.version !== 2) return { ok: false, error: "That file uses an unsupported version." };
    if (data.buffer != null && !isWhole(data.buffer, MAX_BUFFER)) return { ok: false, error: "That file has an invalid safety buffer." };
    if (!Array.isArray(data.items)) return { ok: false, error: "That file has no item list." };
    if (data.items.length > MAX_ITEMS) return { ok: false, error: "That file has more than " + MAX_ITEMS + " items." };
    var out = [];
    for (var i = 0; i < data.items.length; i++) {
      var v = validItem(data.items[i], true);
      if (!v) return { ok: false, error: "Item " + (i + 1) + " is not valid, so nothing was imported." };
      out.push(v);
    }
    return { ok: true, items: dedupeIds(out), buffer: data.buffer == null ? null : data.buffer };
  }

  $("json-import").addEventListener("change", function () {
    var input = this;
    var file = input.files && input.files[0];
    var out = $("import-status");
    if (!file) return;
    if (file.size > MAX_FILE) {
      out.textContent = "That file is too large to import. Your list was not changed.";
      input.value = "";
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var res = parseImport(String(reader.result || ""));
      if (!res.ok) {
        out.textContent = res.error + " Your list was not changed.";
      } else {
        items = res.items;
        if (res.buffer != null) buffer = res.buffer;
        $("buffer-days").value = String(buffer);
        resetForm();
        save();
        render();
        out.textContent = "Imported " + items.length + (items.length === 1 ? " item." : " items.");
      }
      input.value = "";
    };
    reader.onerror = function () {
      out.textContent = "Could not read that file. Your list was not changed.";
      input.value = "";
    };
    reader.readAsText(file);
  });

  load();
  $("buffer-days").value = String(buffer);
  $("f-notice").value = "0";
  syncMode();
  render();
})();

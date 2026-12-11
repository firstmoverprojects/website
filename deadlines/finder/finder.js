/* Deadline Finder v1.1. Vanilla JS, no network calls, no storage. Works without JS: the full list is server-rendered. */
(function () {
  "use strict";
  var el = document.getElementById("finder-data");
  if (!el) return;
  var D = JSON.parse(el.textContent);
  var pad = function (n) { return (n < 10 ? "0" : "") + n; };
  var now = new Date();
  var today = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
  if (today < D.today) today = D.today; /* never show a date as upcoming that the build already treated as passed */
  var byId = {};
  D.items.forEach(function (it) { byId[it.id] = it; });
  var IDES = " (foreign filers without a U.S. TIN use IDES)";
  function idesCarve(it, text) {
    if (!it || it.id !== "irs-fire" || !text || text.indexOf("use IDES") !== -1) return text;
    var clause = ", and IRIS will be the only e-file system for information returns after Jan. 1, 2027.";
    var next = ". In January 2027, IRIS replaces FIRE for the information returns FIRE handled" + IDES + ".";
    if (text.indexOf(clause) !== -1) return text.replace(clause, next);
    if (text.indexOf("only") === -1) return text;
    return text.replace(/\.\s*$/, IDES + ".");
  }
  function status(it) {
    if (today >= it.review_by) return "expired";
    if (it.primary_date < today) {
      if (it.past_summary) return "passed";
      return it.key_dates.some(function (k) { return k.date >= today; }) ? "upcoming" : "expired";
    }
    return "upcoming";
  }
  var arts = Array.prototype.slice.call(document.querySelectorAll("article.item"));
  /* re-label dates that passed since the build */
  arts.forEach(function (a) {
    var it = byId[a.id];
    if (!it) return;
    var st = status(it);
    if (st === "expired") { a.parentNode.removeChild(a); return; }
    if (st !== a.getAttribute("data-status")) {
      /* deadline passed after the build: mark it expired in place, by date */
      if (st === "passed" && it.past_summary) {
        var lbl = (it.key_dates.filter(function (k) { return k.date === it.primary_date; })[0] || {}).label || it.primary_date;
        var chip = a.querySelector(".chip");
        if (chip) {
          chip.className = "chip chip--past";
          chip.textContent = "Expired. Passed on " + lbl + ", what to do now";
          var desc = chip.nextElementSibling;
          if (!desc || desc.tagName !== "P" || desc.className) { desc = document.createElement("p"); chip.parentNode.insertBefore(desc, chip.nextSibling); }
          desc.className = "past-sum"; desc.textContent = idesCarve(it, it.past_summary);
        }
        a.setAttribute("data-status", "passed");
      } else { a.parentNode.removeChild(a); return; }
    }
    var late = today >= D.past_switch;
    var ps = a.querySelector(".past-sum");
    if (ps && late && it.past_summary_late) ps.textContent = idesCarve(it, it.past_summary_late);
    var lis = a.querySelectorAll("ul.kd li");
    var nov19Cutoff = Date.UTC(2026, 10, 19, 20, 0, 0);
    var dec11Cutoff = Date.UTC(2026, 11, 11, 18, 0, 0);
    function keyPassed(k) {
      if (k.date === "2026-11-19") return now.getTime() >= nov19Cutoff;
      if (k.date === "2026-12-11") return now.getTime() >= dec11Cutoff;
      return k.date < today;
    }
    it.key_dates.forEach(function (k, i) {
      if (lis[i] && keyPassed(k) && lis[i].className !== "past") {
        lis[i].className = "past";
        lis[i].querySelector("strong").textContent = "passed on " + k.label;
      }
    });
    var act = a.querySelector(".act");
    var future = it.key_dates.filter(function (k) { return !keyPassed(k); });
    var nx = a.querySelector(".chip:not(.chip--past)");
    if (nx && future.length) nx.textContent = "Next: " + future[0].label;
    if (act && future.length) {
      act.hidden = false;
      act.querySelector("button").addEventListener("click", function () { ics(it, future); });
    }
  });
  arts = Array.prototype.slice.call(document.querySelectorAll("article.item"));

  function esc(s) { return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n"); }
  function ics(it, dates) {
    var stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    var L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//First Mover Projects//Deadline Finder//EN", "CALSCALE:GREGORIAN"];
    dates.forEach(function (k, i) {
      var d = k.date.replace(/-/g, "");
      var n = new Date(k.date + "T12:00:00"); n.setDate(n.getDate() + 1);
      var e = n.getFullYear() + pad(n.getMonth() + 1) + pad(n.getDate());
      L.push("BEGIN:VEVENT", "UID:" + it.id + "-" + i + "-" + d + "@firstmoverprojects.com", "DTSTAMP:" + stamp,
        "DTSTART;VALUE=DATE:" + d, "DTEND;VALUE=DATE:" + e,
        "SUMMARY:" + esc(it.tool + ": " + k.text),
        "DESCRIPTION:" + esc(it.change + ". Source: " + it.source_urls.join(" ") + "\nReminder one week before: " + D.own_dates),
        "BEGIN:VALARM", "TRIGGER:-P7D", "ACTION:DISPLAY", "DESCRIPTION:" + esc("Reminder " + D.own_dates), "END:VALARM", "END:VEVENT");
    });
    L.push("END:VCALENDAR");
    var b = new Blob([L.join("\r\n") + "\r\n"], { type: "text/calendar" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(b); a.download = it.id + ".ics";
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 0);
  }

  var tools = document.querySelector(".js-only");
  if (tools) tools.hidden = false;
  var boxes = Array.prototype.slice.call(document.querySelectorAll('input[name="tool"]'));
  var btn = document.getElementById("copy-all"), pre = document.getElementById("combined");
  var count = document.getElementById("count"), empty = document.getElementById("empty"), copied = document.getElementById("copied");
  function picked() { return boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; }); }
  function update() {
    var p = picked(), shown = [];
    arts.forEach(function (a) {
      var t = a.getAttribute("data-tools").split(" ");
      var on = !p.length || t.some(function (x) { return p.indexOf(x) !== -1; });
      a.hidden = !on;
      if (on && p.length && byId[a.id]) shown.push(byId[a.id]);
    });
    count.textContent = p.length ? shown.length : arts.length;
    empty.hidden = !!p.length;
    btn.disabled = !shown.length;
    copied.textContent = "";
    renderKits(p, shown);
    if (!shown.length) { pre.hidden = true; pre.textContent = ""; return; }
    var parts = ["I run a small business. Below are dated changes for tools we use, each with its source. For each one, help me check whether it affects us and what I should look at. " + D.quote_rule];
    shown.forEach(function (it, i) {
      var txt = it.prompt_text;
      if (status(it) === "passed" && it.past_prompt) txt = (today >= D.past_switch && it.past_prompt_late) ? it.past_prompt_late : it.past_prompt;
      txt = idesCarve(it, txt);
      var hd = it.change.toLowerCase().indexOf(it.tool.toLowerCase()) === 0 ? it.change : it.tool + ": " + it.change;
      parts.push("--- " + (i + 1) + ". " + hd + " ---\n" + txt);
    });
    parts.push("Do not buy, install, file or change anything, and do not log in to any account. Only list what I should check and I will decide.");
    pre.textContent = parts.join("\n\n");
    pre.hidden = false;
  }
  function renderKits(picked, shown) {
    var box = document.getElementById("kit-results");
    if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    var cards = picked.length ? shown.filter(function (it) {
      if (!it || !it.kit || !it.kit.href) return false;
      if (it.id === "amazon-insurance" && !D.amazon_kit) return false;
      return true;
    }) : [];
    if (!cards.length) { box.hidden = true; return; }
    box.hidden = false;
    cards.forEach(function (it) {
      var card = document.createElement("article");
      card.className = "item result-card";
      card.setAttribute("data-result-for", it.id);
      var h = document.createElement("h3");
      h.textContent = it.tool;
      var ctaP = document.createElement("p");
      ctaP.className = "kit kit-cta";
      var a = document.createElement("a");
      a.className = "btn-buy-now";
      a.href = it.kit.href;
      a.target = "_blank";
      a.rel = "noopener";
      a.referrerPolicy = "strict-origin-when-cross-origin";
      a.textContent = it.kit.cta;
      ctaP.appendChild(a);
      var note = document.createElement("p");
      note.textContent = "General guidance, not legal, tax or IT advice.";
      ctaP.appendChild(note);
        if (String(a.href).indexOf("fire-to-iris-switch-checklist") !== -1) {
        ctaP.setAttribute("data-fire-kit", "1");
        if (window.FMP_FIRE_KIT && window.FMP_FIRE_KIT.expired(new Date()) && window.FMP_FIRE_KIT_KEEP_SELLING !== true) ctaP.hidden = true;
      }
      var freeP = document.createElement("p");
      freeP.className = "kit-free";
      var f = document.createElement("a");
      f.href = it.kit.free_href;
      f.textContent = it.kit.free_label || "Free interactive checker";
      freeP.appendChild(f);
      card.appendChild(h);
      card.appendChild(ctaP);
      card.appendChild(freeP);
      box.appendChild(card);
    });
  }
  boxes.forEach(function (b) { b.addEventListener("change", update); });
  btn.addEventListener("click", function () {
    var t = pre.textContent;
    var done = function () { copied.textContent = "Copied."; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(done, function () { fallback(t); done(); });
    } else { fallback(t); done(); }
  });
  function fallback(t) {
    var r = document.createRange(); r.selectNodeContents(pre);
    var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    try { document.execCommand("copy"); } catch (e) { /* user can copy the selected text */ }
  }
  update();
})();

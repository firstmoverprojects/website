(function (root) {
  "use strict";

  var READ_ON = "November 21, 2026";
  var TOL = 0.02;
  var KDP_TRIM = "https://kdp.amazon.com/en_US/help/topic/GVBQ3CMEQW3W2VL6";
  var KDP_FILE = "https://kdp.amazon.com/en_US/help/topic/G202145060";
  var KDP_SUBMIT = "https://kdp.amazon.com/en_US/help/topic/G201857950";
  var POD_POSTERS = "https://www.printful.com/custom-posters";
  var POD_WALL = "https://www.printful.com/create-digital-print-file";
  var POD_PREP = "https://help.printful.com/hc/en-us/articles/50264019148177-How-should-I-prepare-my-print-file-for-the-best-results";
  var POD_SAFE = "https://help.printful.com/hc/en-us/articles/50264024409233-What-is-the-safe-print-area";

  var COMMON = [
    { min: 24, max: 828 },
    { min: 24, max: 776 },
    { min: 24, max: 812 },
    { min: 72, max: 600 },
    { min: 24, max: 828 }
  ];
  var SQUARE_800 = [
    { min: 24, max: 800 },
    { min: 24, max: 750 },
    { min: 24, max: 784 },
    { min: 72, max: 600 },
    { min: 24, max: 800 }
  ];
  var LARGE_590 = [
    { min: 24, max: 590 },
    { min: 24, max: 550 },
    { min: 24, max: 578 },
    { min: 72, max: 600 },
    { min: 24, max: 590 }
  ];
  var INK = [
    "Black ink and white paper",
    "Black ink and cream paper",
    "Black ink and groundwood paper",
    "Standard color ink and white paper",
    "Premium color ink and white paper"
  ];

  function kdp(w, h, ranges) {
    return { channel: "kdp", w: w, h: h, ranges: ranges || COMMON };
  }

  var KDP_SIZES = [
    kdp(5, 8),
    kdp(5.06, 7.81),
    kdp(5.25, 8),
    kdp(5.5, 8.5),
    kdp(6, 9),
    kdp(6.14, 9.21),
    kdp(6.69, 9.61),
    kdp(7, 10),
    kdp(7.44, 9.69),
    kdp(7.5, 9.25),
    kdp(8, 10),
    kdp(8.25, 6, SQUARE_800),
    kdp(8.25, 8.25, SQUARE_800),
    kdp(8.5, 8.5, LARGE_590),
    kdp(8.5, 11, LARGE_590)
  ];

  var POD_SIZES = [
    { channel: "pod", w: 5, h: 7, name: "5 x 7 in" },
    { channel: "pod", w: 18, h: 24, name: "18 x 24 in" },
    { channel: "pod", w: 24, h: 36, name: "24 x 36 in" },
    { channel: "pod", w: 30, h: 40, name: "30 x 40 in" },
    { channel: "pod", w: 21 / 2.54, h: 30 / 2.54, name: "21 x 30 cm" },
    { channel: "pod", w: 70 / 2.54, h: 100 / 2.54, name: "70 x 100 cm" }
  ];

  function fmt(n) {
    var r = Math.round(Number(n) * 1000) / 1000;
    return r.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  }

  function joinAnd(items) {
    if (!items.length) return "";
    if (items.length === 1) return items[0];
    if (items.length === 2) return items[0] + " and " + items[1];
    return items.slice(0, -1).join(", ") + ", and " + items[items.length - 1];
  }

  function pagePhrase(nums) {
    var seen = [];
    nums.forEach(function (n) {
      if (seen.indexOf(n) === -1) seen.push(n);
    });
    seen.sort(function (a, b) { return a - b; });
    var label = seen.length === 1 ? "Page " : "Pages ";
    if (seen.length > 12) return label + seen.slice(0, 12).join(", ") + ", and " + (seen.length - 12) + " more";
    return label + joinAnd(seen.map(function (n) { return String(n); }));
  }

  function near(a, b) {
    return Math.abs(a - b) <= TOL;
  }

  function sizeLabel(row) {
    if (row.name) return row.name;
    return fmt(row.w) + " x " + fmt(row.h) + " in";
  }

  function matchSize(rows, w, h) {
    for (var i = 0; i < rows.length; i += 1) {
      var row = rows[i];
      if (near(w, row.w) && near(h, row.h)) return { row: row, swapped: false };
      if (near(w, row.h) && near(h, row.w) && !near(row.w, row.h)) return { row: row, swapped: true };
    }
    return null;
  }

  function bleedSize(w, h) {
    return { w: w + 0.125, h: h + 0.25 };
  }

  function roundedEven(count) {
    return count % 2 === 0 ? count : count + 1;
  }

  function insideMargin(count) {
    var n = roundedEven(count);
    if (n <= 150) return 0.375;
    if (n <= 300) return 0.5;
    if (n <= 500) return 0.625;
    if (n <= 700) return 0.75;
    return 0.875;
  }

  function rangeText(range) {
    return range.min + " to " + range.max;
  }

  function inkLines(row) {
    return row.ranges.map(function (range, i) {
      return INK[i] + ": " + rangeText(range) + " pages";
    });
  }

  function tableRows() {
    var rows = KDP_SIZES.map(function (row) {
      return "KDP paperback, " + sizeLabel(row) + ". " + inkLines(row).join(". ") + ". Source: " + KDP_TRIM + ", read " + READ_ON + ".";
    });
    POD_SIZES.forEach(function (row) {
      rows.push("Etsy or print-on-demand poster, " + row.name + ". Named on " + POD_POSTERS + ", read " + READ_ON + ".");
    });
    return rows;
  }

  function sources() {
    return [
      { name: "KDP trim size, bleed, margins, and page-count ranges", url: KDP_TRIM, read: READ_ON },
      { name: "KDP manuscript file rules for page-count rounding, embedded fonts, 300 DPI, and encryption", url: KDP_FILE, read: READ_ON },
      { name: "KDP paperback submission guidelines for the 7 point font minimum and 300 DPI", url: KDP_SUBMIT, read: READ_ON },
      { name: "Printful custom poster sizes", url: POD_POSTERS, read: READ_ON },
      { name: "Printful wall-art file guidance. The page accepts 75 DPI and recommends 300", url: POD_WALL, read: READ_ON },
      { name: "Printful prep-file article. It says 150-300 depending on the product, with some papers needing 300", url: POD_PREP, read: READ_ON },
      { name: "Printful help on the safe print area", url: POD_SAFE, read: READ_ON }
    ];
  }

  function checkPrintFile(input, facts) {
    var fixes = [];
    var confirms = [];
    input = input || {};
    facts = facts || {};
    var channel = input.channel === "pod" ? "pod" : (input.channel === "kdp" ? "kdp" : "");
    var units = input.units === "mm" ? "mm" : (input.units === "in" ? "in" : "");
    var width = Number(input.width);
    var height = Number(input.height);
    var pagesIn = Number(input.pageCount);
    if (!channel) fixes.push("Choose the KDP paperback interior channel or the Etsy or print-on-demand print file channel.");
    if (!units) fixes.push("Choose inches or millimeters.");
    if (!(width > 0) || !(height > 0)) fixes.push("Enter a trim width and a trim height greater than zero.");
    if (!isFinite(pagesIn) || pagesIn < 1 || Math.floor(pagesIn) !== pagesIn) fixes.push("Enter a whole page count of at least 1.");
    if (fixes.length && !facts.pageCount && !facts.pages) return { fixes: fixes, confirms: confirms };

    var widthIn = units === "mm" ? width / 25.4 : width;
    var heightIn = units === "mm" ? height / 25.4 : height;
    var entered = "The trim size you entered is " + fmt(width) + (units === "mm" ? " x " : " x ") + fmt(height) + (units === "mm" ? " mm" : " in") + ".";
    if (units === "mm" && width > 0 && height > 0) entered += " That is " + fmt(widthIn) + " x " + fmt(heightIn) + " in.";

    if (facts.readError) {
      if (facts.encrypted) {
        fixes.push("This file is encrypted. The manuscript file page says not to lock or encrypt the file. This check did not read the pages. " + KDP_FILE + ", read " + READ_ON + ".");
      } else {
        fixes.push("This file could not be read (" + facts.readError + "). Page size, margins, fonts, and images were not measured. Open an unlocked PDF and run the check again.");
      }
      if (width > 0 && height > 0 && units) confirms.push(entered);
      return { fixes: fixes, confirms: confirms };
    }

    var pdfCount = facts.pageCount || (facts.pages ? facts.pages.length : 0);
    var pdfPages = facts.pages || [];
    if (pdfCount !== pdfPages.length) pdfCount = pdfPages.length;

    if (isFinite(pagesIn) && pagesIn >= 1 && pagesIn !== pdfCount) {
      fixes.push("The page count you entered is " + pagesIn + ". The page count in the file is " + pdfCount + ".");
    } else if (pdfCount > 0 && pagesIn === pdfCount) {
      confirms.push("The file has " + pdfCount + " " + (pdfCount === 1 ? "page" : "pages") + ", the same count you entered.");
    }

    if (facts.byteLength > 650 * 1024 * 1024) {
      fixes.push("This file is over 650 MB. The manuscript file page says the maximum file size for conversion is 650 MB. " + KDP_FILE + ", read " + READ_ON + ".");
    }

    var rows = channel === "pod" ? POD_SIZES : KDP_SIZES;
    var found = channel && width > 0 && height > 0 ? matchSize(rows, widthIn, heightIn) : null;
    if (channel === "kdp" && width > 0 && height > 0) {
      if (!found) {
        fixes.push("This trim size is not in the short list of KDP paperback sizes on this page. The KDP trim help has the full paperback table. " + KDP_TRIM + ", read " + READ_ON + ".");
      } else if (found.swapped) {
        confirms.push("The short list has this size as " + sizeLabel(found.row) + ". The width and height you entered are swapped relative to that row.");
      } else {
        confirms.push("This trim size matches the " + sizeLabel(found.row) + " row in the KDP paperback short list.");
      }
    }
    if (channel === "pod" && width > 0 && height > 0) {
      if (!found) {
        fixes.push("This trim size is not in the short list of poster sizes on this page. Printful's custom posters page names ten poster options and is not limited to the sizes listed here.");
      } else if (found.swapped) {
        confirms.push("Printful's custom posters page names " + found.row.name + ". The width and height you entered are swapped relative to that line. " + POD_POSTERS + ", read " + READ_ON + ".");
      } else {
        confirms.push("This trim size matches " + found.row.name + " on Printful's custom posters page, read " + READ_ON + ".");
      }
    }

    if (channel === "kdp" && pdfCount > 0) {
      if (pdfCount % 2 === 1) {
        confirms.push("This file has " + pdfCount + " pages. The manuscript file page says KDP calculates the page count from the file and rounds up to an even number. " + KDP_FILE + ", read " + READ_ON + ".");
      }
      if (pdfCount < 24) {
        fixes.push("This file has " + pdfCount + " pages. The minimum on the trim table is 24 pages. " + KDP_TRIM + ", read " + READ_ON + ".");
      }
      var used = roundedEven(pdfCount);
      if (found) {
        var outside = [];
        var inside = [];
        found.row.ranges.forEach(function (range, i) {
          var line = INK[i] + " (" + rangeText(range) + " pages)";
          if (used < range.min || used > range.max) outside.push(line);
          else inside.push(line);
        });
        if (outside.length) {
          var where = used === pdfCount ? used + " pages" : used + " pages, the even count KDP would use after rounding this file up";
          var sentence = "For the " + sizeLabel(found.row) + " row, " + where + " falls outside " + joinAnd(outside) + ".";
          if (inside.length) sentence += " That count is inside " + joinAnd(inside) + ".";
          sentence += " " + KDP_TRIM + ", read " + READ_ON + ".";
          if (inside.length) confirms.push(sentence);
          else fixes.push(sentence);
        }
      }
    }

    if (channel === "pod" && pdfCount > 1) {
      confirms.push("The poster sizes on Printful's custom posters page are single prints. This file has " + pdfCount + " pages. Confirm the page count on the product template. " + POD_POSTERS + ", read " + READ_ON + ".");
    }
    if (channel === "pod") {
      confirms.push("Printful's safe-area article, read " + READ_ON + ", does not give one inch measurement for every poster. This check does not apply the KDP margin table on this channel. Keep text inside the product template's safe area. " + POD_SAFE);
    }

    var bleedMode = "unknown";
    if (channel === "kdp" && width > 0 && height > 0 && pdfPages.length) {
      var targetW = found && found.swapped ? heightIn : widthIn;
      var targetH = found && found.swapped ? widthIn : heightIn;
      if (!found) {
        targetW = widthIn;
        targetH = heightIn;
      }
      var bleed = bleedSize(targetW, targetH);
      var modes = pdfPages.map(function (page) {
        if (near(page.widthIn, targetW) && near(page.heightIn, targetH)) return "none";
        if (near(page.widthIn, bleed.w) && near(page.heightIn, bleed.h)) return "bleed";
        if (near(page.widthIn, targetH) && near(page.heightIn, targetW)) return "swapped";
        return "other";
      });
      var unique = modes.filter(function (mode, idx) { return modes.indexOf(mode) === idx; });
      if (unique.length === 1 && unique[0] === "none") {
        bleedMode = "none";
        confirms.push("Each PDF page is " + fmt(targetW) + " x " + fmt(targetH) + " in, the trim size with no added bleed. The trim help says a file with no bleed uses the trim size as the page size.");
      } else if (unique.length === 1 && unique[0] === "bleed") {
        bleedMode = "bleed";
        confirms.push("Each PDF page is " + fmt(bleed.w) + " x " + fmt(bleed.h) + " in. That is the trim size plus the bleed addition on the trim help: 0.125 in on the width and 0.25 in on the height. The 6 x 9 in example on that page is 6.125 x 9.25 in. " + KDP_TRIM + ", read " + READ_ON + ".");
      } else if (unique.length === 1 && unique[0] === "swapped") {
        fixes.push("The PDF pages match the trim numbers with width and height swapped. The manuscript file page says all pages and content are oriented the same way. " + KDP_FILE + ", read " + READ_ON + ".");
      } else {
        var sample = pdfPages[0];
        fixes.push("The PDF page size does not match the trim size or the trim size plus KDP bleed. Page 1 is " + fmt(sample.widthIn) + " x " + fmt(sample.heightIn) + " in. For this trim, a no-bleed page is " + fmt(targetW) + " x " + fmt(targetH) + " in and a bleed page is " + fmt(bleed.w) + " x " + fmt(bleed.h) + " in. " + KDP_TRIM + ", read " + READ_ON + ".");
        modes.forEach(function (mode, idx) {
          if (mode !== modes[0]) {
            fixes.push("Page " + pdfPages[idx].number + " is " + fmt(pdfPages[idx].widthIn) + " x " + fmt(pdfPages[idx].heightIn) + " in, which differs from page 1.");
          }
        });
      }
      pdfPages.forEach(function (page) {
        if (page.trimIn && (!near(page.trimIn.w, targetW) || !near(page.trimIn.h, targetH)) && (!near(page.trimIn.w, targetH) || !near(page.trimIn.h, targetW))) {
          fixes.push("Page " + page.number + " has a TrimBox of " + fmt(page.trimIn.w) + " x " + fmt(page.trimIn.h) + " in, which differs from the trim size you entered.");
        }
        if (near(page.widthIn, targetW * 2) && near(page.heightIn, targetH)) {
          fixes.push("Page " + page.number + " is about twice the trim width. The manuscript file page says KDP requires single pages, not spreads. " + KDP_FILE + ", read " + READ_ON + ".");
        }
      });
    }

    if (channel === "pod" && width > 0 && height > 0 && pdfPages.length) {
      var podW = found && found.swapped ? heightIn : widthIn;
      var podH = found && found.swapped ? widthIn : heightIn;
      var offPages = pdfPages.filter(function (page) {
        return !(near(page.widthIn, podW) && near(page.heightIn, podH));
      });
      if (!offPages.length) {
        confirms.push("Each PDF page matches the trim size you entered. Printful's custom posters page names trim sizes. A product template can still add its own safe area. " + POD_POSTERS + ", read " + READ_ON + ".");
      } else {
        fixes.push(pagePhrase(offPages.map(function (page) { return page.number; })) + " " + (offPages.length === 1 ? "is" : "are") + " " + fmt(offPages[0].widthIn) + " x " + fmt(offPages[0].heightIn) + " in, which differs from the trim size you entered.");
      }
    }

    if (channel === "kdp" && (bleedMode === "none" || bleedMode === "bleed") && pdfPages.length) {
      var inside = insideMargin(pdfCount);
      var outside = bleedMode === "bleed" ? 0.375 : 0.25;
      var edgeNames = { leftIn: "left", rightIn: "right", topIn: "top", bottomIn: "bottom" };
      var hard = { leftIn: [], rightIn: [], topIn: [], bottomIn: [] };
      var soft = { leftIn: [], rightIn: [] };
      var bleedCut = { topIn: [], bottomIn: [], leftIn: [], rightIn: [] };
      var smallType = [];
      var unmeasured = [];
      pdfPages.forEach(function (page) {
        if (!page.marginMeasured || page.partial) unmeasured.push(page.number);
        if (!page.marginMeasured) return;
        (page.texts || []).forEach(function (text) {
          if (text.fontSizePt > 0 && text.fontSizePt < 7) smallType.push(page.number);
          ["topIn", "bottomIn"].forEach(function (key) {
            if (text[key] < outside - 0.005) hard[key].push(page.number);
            if (bleedMode === "bleed" && text[key] < 0.125 - 0.005) bleedCut[key].push(page.number);
          });
          ["leftIn", "rightIn"].forEach(function (key) {
            if (text[key] < outside - 0.005) hard[key].push(page.number);
            else if (text[key] < inside - 0.005) soft[key].push(page.number);
            if (bleedMode === "bleed" && text[key] < 0.125 - 0.005) bleedCut[key].push(page.number);
          });
        });
        if (bleedMode === "none") {
          (page.images || []).forEach(function (img) {
            var touch = img.leftIn < 0.02 || img.rightIn < 0.02 || img.topIn < 0.02 || img.bottomIn < 0.02;
            if (touch) hard.imageEdge = hard.imageEdge || [];
            if (touch) hard.imageEdge.push(page.number);
          });
        }
      });
      Object.keys(edgeNames).forEach(function (key) {
        if (!hard[key].length) return;
        var min = key === "topIn" || key === "bottomIn" || bleedMode === "none" ? outside : outside;
        fixes.push(pagePhrase(hard[key]) + " " + (hard[key].length === 1 ? "has" : "have") + " text closer to the " + edgeNames[key] + " edge than " + fmt(min) + " in. For " + roundedEven(pdfCount) + " pages, the trim help lists an inside margin of " + fmt(inside) + " in and an outside margin of " + fmt(outside) + " in " + (bleedMode === "bleed" ? "with bleed" : "with no bleed") + ". " + KDP_TRIM + ", read " + READ_ON + ".");
      });
      ["leftIn", "rightIn"].forEach(function (key) {
        if (!soft[key].length) return;
        confirms.push(pagePhrase(soft[key]) + " " + (soft[key].length === 1 ? "has" : "have") + " text closer to the " + edgeNames[key] + " edge than the " + fmt(inside) + " in inside margin, and farther than the " + fmt(outside) + " in outside margin. The inside margin applies to the gutter. Confirm which side is the gutter in the print preview.");
      });
      if (bleedMode === "bleed") {
        Object.keys(bleedCut).forEach(function (key) {
          if (!bleedCut[key].length) return;
          fixes.push(pagePhrase(bleedCut[key]) + " " + (bleedCut[key].length === 1 ? "has" : "have") + " text inside the outer 0.125 in. The trim help says 0.125 in is trimmed from the top, the bottom, and the outside edge. " + KDP_TRIM + ", read " + READ_ON + ".");
        });
      }
      if (hard.imageEdge && hard.imageEdge.length) {
        confirms.push(pagePhrase(hard.imageEdge) + " " + (hard.imageEdge.length === 1 ? "has an image that reaches" : "have an image that reaches") + " the page edge. The page size matches the trim size, and the trim help says to add 0.125 in of bleed on the top, bottom, and outside when an image should reach the edge of the paper.");
      }
      if (smallType.length) {
        fixes.push(pagePhrase(smallType) + " " + (smallType.length === 1 ? "has" : "have") + " text smaller than 7 points. The paperback submission guidelines say the minimum font size is 7 points. " + KDP_SUBMIT + ", read " + READ_ON + ".");
      }
      if (unmeasured.length) {
        confirms.push(pagePhrase(unmeasured) + " " + (unmeasured.length === 1 ? "was" : "were") + " not fully measured for margins. A rotated page, or a content operator this check does not read, leaves that page out of the margin flags.");
      }
      var anyText = pdfPages.some(function (page) { return page.texts && page.texts.length; });
      if (!anyText && !unmeasured.length) {
        confirms.push("No text positions were read, so margin distances were not measured.");
      }
    }

    var fontMap = {};
    var imageNotes = [];
    pdfPages.forEach(function (page) {
      (page.fonts || []).forEach(function (font) {
        var prev = fontMap[font.name] || { name: font.name, embedded: false, subset: false };
        prev.embedded = prev.embedded || font.embedded;
        prev.subset = prev.subset || font.subset;
        fontMap[font.name] = prev;
      });
      (page.images || []).forEach(function (img) {
        var dpi = Math.min(img.dpiX || 0, img.dpiY || 0);
        imageNotes.push({ page: page.number, dpi: dpi, name: img.name });
      });
      if (page.inlineImages) {
        confirms.push("Page " + page.number + " has an inline image. This check does not measure inline-image resolution.");
      }
      if (page.undrawnImages && page.undrawnImages.length) {
        confirms.push("Page " + page.number + " has an image in its resources that this check did not see drawn, so its resolution was not measured.");
      }
    });
    var fontNames = Object.keys(fontMap);
    var missing = fontNames.filter(function (name) { return !fontMap[name].embedded; });
    var subsets = fontNames.filter(function (name) { return fontMap[name].embedded && fontMap[name].subset; });
    if (channel === "kdp" && missing.length) {
      fixes.push("These fonts have no embedded font file: " + joinAnd(missing) + ". The manuscript file page says to embed all fonts. " + KDP_FILE + ", read " + READ_ON + ".");
    }
    if (channel === "pod" && missing.length) {
      confirms.push("These fonts have no embedded font file: " + joinAnd(missing) + ". Printful's print-file article says a PDF can carry fonts that render differently in production, and it recommends PNG or JPEG for a poster. " + POD_PREP + ", read " + READ_ON + ".");
    }
    if (channel === "kdp" && subsets.length) {
      confirms.push("KDP recommends embedding a font in full rather than as a subset. These names look like subsets: " + joinAnd(subsets) + ". " + KDP_FILE + ", read " + READ_ON + ".");
    }
    if (!fontNames.length && pdfPages.length) {
      confirms.push("No font dictionary was read, so embedded fonts were not checked.");
    }

    if (!imageNotes.length && pdfPages.length) {
      confirms.push("No drawn images were measured, so image resolution was not checked.");
    }
    imageNotes.forEach(function (img) {
      var shown = Math.round(img.dpi);
      if (!(img.dpi > 0)) {
        confirms.push("Page " + img.page + " has an image whose drawn size could not be measured, so DPI was not calculated.");
        return;
      }
      if (channel === "kdp" && img.dpi < 300) {
        fixes.push("Page " + img.page + " has an image at about " + shown + " DPI. The manuscript file page says images should be at least 300 DPI. " + KDP_FILE + ", read " + READ_ON + ".");
      }
      if (channel === "pod" && img.dpi < 75) {
        fixes.push("Page " + img.page + " has an image at about " + shown + " DPI. Printful's wall-art page accepts 75 DPI and recommends 300. Printful's prep-file article says 150-300 depending on the product, with some papers needing 300. " + POD_WALL + " " + POD_PREP + ", read " + READ_ON + ".");
      } else if (channel === "pod") {
        confirms.push("Page " + img.page + " has an image at about " + shown + " DPI. Printful's wall-art page accepts 75 DPI and recommends 300. Printful's prep-file article says 150-300 depending on the product, with some papers needing 300. " + POD_WALL + " " + POD_PREP + ", read " + READ_ON + ".");
      }
    });

    if (!fixes.length) {
      confirms.unshift("Nothing in these checks disagreed with the figures on this page. Confirm in the printer's print preview.");
    }
    return { fixes: fixes, confirms: confirms };
  }

  root.SheetTrimNotes = root.SheetTrimNotes || {};
  root.SheetTrimNotes.checkPrintFile = checkPrintFile;
  root.SheetTrimNotes.tableRows = tableRows;
  root.SheetTrimNotes.sources = sources;
  root.SheetTrimNotes.KDP_SIZES = KDP_SIZES;
  root.SheetTrimNotes.POD_SIZES = POD_SIZES;
  root.SheetTrimNotes.READ_ON = READ_ON;
  root.SheetTrimNotes.INK = INK;
})(typeof globalThis !== "undefined" ? globalThis : this);

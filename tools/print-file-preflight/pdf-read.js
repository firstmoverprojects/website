(function (root) {
  "use strict";

  var MAX_INFLATE = 32 * 1024 * 1024;
  var MAX_PAGE_CONTENT = 8 * 1024 * 1024;

  function isRef(v) {
    return !!v && typeof v === "object" && v.k === "ref";
  }

  function skipWs(b, i) {
    var n = b.length;
    while (i < n) {
      var c = b[i];
      if (c === 37) {
        i += 1;
        while (i < n && b[i] !== 10 && b[i] !== 13) i += 1;
        continue;
      }
      if (c === 0 || c === 9 || c === 10 || c === 12 || c === 13 || c === 32) {
        i += 1;
        continue;
      }
      break;
    }
    return i;
  }

  function isDelim(c) {
    return c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;
  }

  function isWsByte(c) {
    return c === 0 || c === 9 || c === 10 || c === 12 || c === 13 || c === 32;
  }

  function hexVal(c) {
    if (c >= 48 && c <= 57) return c - 48;
    if (c >= 65 && c <= 70) return c - 55;
    if (c >= 97 && c <= 102) return c - 87;
    return -1;
  }

  function readToken(b, i) {
    i = skipWs(b, i);
    if (i >= b.length) return { t: "eof", i: i };
    var c = b[i];
    if (c === 47) {
      i += 1;
      var start = i;
      while (i < b.length && !isWsByte(b[i]) && !isDelim(b[i])) i += 1;
      return { t: "name", v: decodeName(b, start, i), i: i };
    }
    if (c === 40) return readLiteral(b, i);
    if (c === 60) {
      if (b[i + 1] === 60) return { t: "ldict", i: i + 2 };
      return readHexString(b, i);
    }
    if (c === 62 && b[i + 1] === 62) return { t: "rdict", i: i + 2 };
    if (c === 91) return { t: "larr", i: i + 1 };
    if (c === 93) return { t: "rarr", i: i + 1 };
    if (c === 62 || c === 41 || c === 123 || c === 125) return { t: "punct", v: c, i: i + 1 };
    var j = i;
    if (c === 43 || c === 45 || c === 46 || (c >= 48 && c <= 57)) {
      var num = readNumber(b, i);
      if (num) return num;
    }
    while (j < b.length && !isWsByte(b[j]) && !isDelim(b[j])) j += 1;
    var word = latin1(b.subarray(i, j));
    if (word === "true") return { t: "bool", v: true, i: j };
    if (word === "false") return { t: "bool", v: false, i: j };
    if (word === "null") return { t: "null", v: null, i: j };
    return { t: "word", v: word, i: j };
  }

  function readNumber(b, i) {
    var j = i;
    var s = "";
    if (b[j] === 43 || b[j] === 45) {
      s += String.fromCharCode(b[j]);
      j += 1;
    }
    var saw = false;
    while (j < b.length && b[j] >= 48 && b[j] <= 57) {
      s += String.fromCharCode(b[j]);
      j += 1;
      saw = true;
    }
    if (j < b.length && b[j] === 46) {
      s += ".";
      j += 1;
      while (j < b.length && b[j] >= 48 && b[j] <= 57) {
        s += String.fromCharCode(b[j]);
        j += 1;
        saw = true;
      }
    }
    if (!saw) return null;
    if (j < b.length && (b[j] === 101 || b[j] === 69)) {
      var k = j + 1;
      var exp = "";
      if (b[k] === 43 || b[k] === 45) {
        exp += String.fromCharCode(b[k]);
        k += 1;
      }
      var expDigits = false;
      while (k < b.length && b[k] >= 48 && b[k] <= 57) {
        exp += String.fromCharCode(b[k]);
        k += 1;
        expDigits = true;
      }
      if (expDigits) {
        s += "e" + exp;
        j = k;
      }
    }
    var n = Number(s);
    if (!isFinite(n)) return null;
    return { t: "num", v: n, i: j };
  }

  function decodeName(b, start, end) {
    var out = "";
    for (var i = start; i < end; i += 1) {
      if (b[i] === 35 && i + 2 < end) {
        var h = hexVal(b[i + 1]);
        var l = hexVal(b[i + 2]);
        if (h >= 0 && l >= 0) {
          out += String.fromCharCode((h << 4) + l);
          i += 2;
          continue;
        }
      }
      out += String.fromCharCode(b[i]);
    }
    return out;
  }

  function readLiteral(b, i) {
    var bytes = [];
    var depth = 1;
    i += 1;
    while (i < b.length && depth > 0) {
      var c = b[i];
      if (c === 92) {
        var n = b[i + 1];
        if (n === 110) bytes.push(10);
        else if (n === 114) bytes.push(13);
        else if (n === 116) bytes.push(9);
        else if (n === 98) bytes.push(8);
        else if (n === 102) bytes.push(12);
        else if (n === 40 || n === 41 || n === 92) bytes.push(n);
        else if (n === 13 && b[i + 2] === 10) {
          i += 3;
          continue;
        } else if (n === 13 || n === 10) {
          i += 2;
          continue;
        } else if (n >= 48 && n <= 55) {
          var code = n - 48;
          var take = 1;
          if (b[i + 2] >= 48 && b[i + 2] <= 55) {
            code = code * 8 + (b[i + 2] - 48);
            take = 2;
            if (b[i + 3] >= 48 && b[i + 3] <= 55) {
              code = code * 8 + (b[i + 3] - 48);
              take = 3;
            }
          }
          bytes.push(code & 255);
          i += 1 + take;
          continue;
        } else if (n === undefined) break;
        else bytes.push(n);
        i += 2;
        continue;
      }
      if (c === 40) depth += 1;
      else if (c === 41) {
        depth -= 1;
        if (depth === 0) {
          i += 1;
          break;
        }
      }
      if (depth > 0) bytes.push(c);
      i += 1;
    }
    return { t: "str", v: new Uint8Array(bytes), i: i };
  }

  function readHexString(b, i) {
    var hex = [];
    i += 1;
    while (i < b.length && b[i] !== 62) {
      var h = hexVal(b[i]);
      if (h >= 0) hex.push(h);
      i += 1;
    }
    if (b[i] === 62) i += 1;
    if (hex.length % 2 === 1) hex.push(0);
    var out = new Uint8Array(hex.length / 2);
    for (var k = 0; k < out.length; k += 1) out[k] = (hex[k * 2] << 4) + hex[k * 2 + 1];
    return { t: "str", v: out, i: i };
  }

  function latin1(bytes) {
    var s = "";
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return s;
  }

  function lastIndexOfBytes(b, needle, from) {
    var start = from == null ? 0 : from;
    var last = -1;
    outer: for (var i = start; i <= b.length - needle.length; i += 1) {
      for (var j = 0; j < needle.length; j += 1) {
        if (b[i + j] !== needle[j]) continue outer;
      }
      last = i;
    }
    return last;
  }

  function parseValue(b, i) {
    var tok = readToken(b, i);
    if (tok.t === "num") {
      var n2 = readToken(b, tok.i);
      if (n2.t === "num") {
        var n3 = readToken(b, n2.i);
        if (n3.t === "word" && n3.v === "R") return { v: { k: "ref", n: tok.v, g: n2.v }, i: n3.i };
        return { v: tok.v, i: tok.i };
      }
      return { v: tok.v, i: tok.i };
    }
    if (tok.t === "name" || tok.t === "str" || tok.t === "bool" || tok.t === "null") return { v: tok.v, i: tok.i };
    if (tok.t === "larr") {
      var arr = [];
      i = tok.i;
      while (true) {
        var peek = readToken(b, i);
        if (peek.t === "rarr") return { v: arr, i: peek.i };
        if (peek.t === "eof") throw new Error("Unclosed array");
        var item = parseValue(b, i);
        arr.push(item.v);
        i = item.i;
      }
    }
    if (tok.t === "ldict") {
      var dict = {};
      i = tok.i;
      while (true) {
        var key = readToken(b, i);
        if (key.t === "rdict") return { v: dict, i: key.i };
        if (key.t !== "name") throw new Error("Dictionary key was not a name");
        var val = parseValue(b, key.i);
        dict[key.v] = val.v;
        i = val.i;
      }
    }
    throw new Error("Unexpected token " + tok.t + (tok.v ? " " + tok.v : ""));
  }

  async function inflate(bytes) {
    if (typeof DecompressionStream !== "function") throw new Error("This browser cannot inflate the PDF stream");
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
    var out = new Uint8Array(await new Response(stream).arrayBuffer());
    if (out.length > MAX_INFLATE) throw new Error("A compressed stream is larger than this check reads");
    return out;
  }

  function hexDecode(bytes) {
    var text = latin1(bytes).replace(/[^\da-fA-F]/g, "");
    if (text.length % 2) text += "0";
    var out = new Uint8Array(text.length / 2);
    for (var i = 0; i < out.length; i += 1) out[i] = parseInt(text.substr(i * 2, 2), 16);
    return out;
  }

  function ascii85Decode(bytes) {
    var text = latin1(bytes).replace(/\s+/g, "");
    var end = text.indexOf("~>");
    if (end !== -1) text = text.slice(0, end);
    var out = [];
    var group = 0;
    var count = 0;
    for (var i = 0; i < text.length; i += 1) {
      var c = text.charCodeAt(i);
      if (c === 122) {
        if (count !== 0) throw new Error("ASCII85 z inside a group");
        out.push(0, 0, 0, 0);
        continue;
      }
      if (c < 33 || c > 117) continue;
      group = group * 85 + (c - 33);
      count += 1;
      if (count === 5) {
        out.push((group >>> 24) & 255, (group >>> 16) & 255, (group >>> 8) & 255, group & 255);
        group = 0;
        count = 0;
      }
    }
    if (count > 0) {
      for (var pad = count; pad < 5; pad += 1) group = group * 85 + 84;
      var tmp = [(group >>> 24) & 255, (group >>> 16) & 255, (group >>> 8) & 255, group & 255];
      for (var k = 0; k < count - 1; k += 1) out.push(tmp[k]);
    }
    return new Uint8Array(out);
  }

  function paeth(a, b2, c) {
    var p = a + b2 - c;
    var pa = Math.abs(p - a);
    var pb = Math.abs(p - b2);
    var pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b2;
    return c;
  }

  function unpredict(data, predictor, columns, colors) {
    if (!predictor || predictor === 1) return data;
    if (predictor < 10) throw new Error("Predictor " + predictor + " is not read by this check");
    var comps = colors || 1;
    var cols = columns * comps;
    var rowIn = cols + 1;
    var rows = Math.floor(data.length / rowIn);
    var out = new Uint8Array(rows * cols);
    var prev = new Uint8Array(cols);
    for (var r = 0; r < rows; r += 1) {
      var filter = data[r * rowIn];
      var cur = new Uint8Array(cols);
      for (var i = 0; i < cols; i += 1) {
        var left = i >= comps ? cur[i - comps] : 0;
        var up = prev[i];
        var ul = i >= comps ? prev[i - comps] : 0;
        var v = data[r * rowIn + 1 + i];
        if (filter === 0) cur[i] = v;
        else if (filter === 1) cur[i] = (v + left) & 255;
        else if (filter === 2) cur[i] = (v + up) & 255;
        else if (filter === 3) cur[i] = (v + ((left + up) >> 1)) & 255;
        else if (filter === 4) cur[i] = (v + paeth(left, up, ul)) & 255;
        else throw new Error("PNG filter " + filter + " is not read by this check");
      }
      out.set(cur, r * cols);
      prev = cur;
    }
    return out;
  }

  async function applyFilters(dict, raw) {
    var filter = dict.Filter;
    if (!filter) return raw;
    var filters = Array.isArray(filter) ? filter : [filter];
    var parms = dict.DecodeParms || dict.DP || null;
    var list = Array.isArray(parms) ? parms : null;
    var data = raw;
    for (var i = 0; i < filters.length; i += 1) {
      var name = filters[i];
      if (isRef(name)) throw new Error("A filter name was indirect");
      var parm = list ? list[i] : (i === 0 ? parms : null);
      if (isRef(parm)) throw new Error("Decode parameters were indirect");
      if (name === "FlateDecode" || name === "Fl") data = await inflate(data);
      else if (name === "ASCIIHexDecode" || name === "AHx") data = hexDecode(data);
      else if (name === "ASCII85Decode" || name === "A85") data = ascii85Decode(data);
      else throw new Error("Filter " + name + " is not read by this check");
      if (parm && parm.Predictor > 1) {
        data = unpredict(data, parm.Predictor, parm.Columns || 1, parm.Colors || 1);
      }
    }
    return data;
  }

  function readStreamBytes(b, dict, i) {
    var tok = readToken(b, i);
    if (!(tok.t === "word" && tok.v === "stream")) return null;
    var p = tok.i;
    if (b[p] === 13 && b[p + 1] === 10) p += 2;
    else if (b[p] === 10 || b[p] === 13) p += 1;
    var len = dict.Length;
    if (typeof len !== "number") throw new Error("Stream length was not a number");
    if (p + len > b.length) throw new Error("Stream runs past the end of the file");
    return { bytes: b.subarray(p, p + len), i: p + len };
  }

  function Reader(bytes) {
    this.b = bytes;
    this.xref = new Map();
    this.cache = new Map();
    this.inflight = new Map();
    this.objStm = new Map();
    this.trailer = null;
  }

  Reader.prototype.findStart = function () {
    var marker = [115, 116, 97, 114, 116, 120, 114, 101, 102];
    var from = Math.max(0, this.b.length - 4096);
    var at = lastIndexOfBytes(this.b, marker, from);
    if (at < 0) throw new Error("No startxref");
    var num = readToken(this.b, at + marker.length);
    if (num.t !== "num") throw new Error("startxref had no offset");
    return num.v;
  };

  Reader.prototype.parseAt = function (offset) {
    var tok = readToken(this.b, offset);
    if (tok.t === "word" && tok.v === "xref") return this.parseClassic(tok.i);
    if (tok.t !== "num") throw new Error("xref offset did not land on an object");
    var gen = readToken(this.b, tok.i);
    var word = readToken(this.b, gen.i);
    if (word.t !== "word" || word.v !== "obj") throw new Error("Expected obj");
    var value = parseValue(this.b, word.i);
    var stream = readStreamBytes(this.b, value.v, value.i);
    return { n: tok.v, g: gen.v, dict: value.v, stream: stream, i: stream ? stream.i : value.i };
  };

  Reader.prototype.parseClassic = function (i) {
    var map = new Map();
    var trailer = null;
    while (true) {
      var tok = readToken(this.b, i);
      if (tok.t === "word" && tok.v === "trailer") {
        var tr = parseValue(this.b, tok.i);
        trailer = tr.v;
        break;
      }
      if (tok.t !== "num") throw new Error("xref subsection did not start with a number");
      var countTok = readToken(this.b, tok.i);
      var startNum = tok.v;
      var count = countTok.v;
      i = countTok.i;
      for (var k = 0; k < count; k += 1) {
        var off = readToken(this.b, i);
        var gen = readToken(this.b, off.i);
        var use = readToken(this.b, gen.i);
        i = use.i;
        if (use.v === "n") map.set(startNum + k, { off: off.v });
      }
    }
    return { map: map, trailer: trailer };
  };

  Reader.prototype.loadXref = async function (offset) {
    var seen = {};
    var guard = 0;
    while (offset && !seen[offset] && guard < 16) {
      seen[offset] = true;
      guard += 1;
      var parsed = this.parseAt(offset);
      if (parsed.map) {
        parsed.map.forEach(function (loc, num) {
          if (!this.xref.has(num)) this.xref.set(num, loc);
        }, this);
        if (!this.trailer) this.trailer = parsed.trailer;
        offset = parsed.trailer && parsed.trailer.Prev;
        continue;
      }
      var raw = parsed.stream ? parsed.stream.bytes : null;
      if (!raw) throw new Error("xref object had no stream");
      var data = await applyFilters(parsed.dict, raw);
      this.readXrefStream(parsed.dict, data);
      if (!this.trailer) this.trailer = parsed.dict;
      offset = parsed.dict.Prev;
    }
    if (!this.trailer || !this.trailer.Root) throw new Error("PDF trailer had no catalog");
  };

  Reader.prototype.readXrefStream = function (dict, data) {
    var w = dict.W;
    if (!Array.isArray(w) || w.length < 3) throw new Error("xref stream has no W");
    var width = w[0] + w[1] + w[2];
    var index = dict.Index;
    var ranges = Array.isArray(index) && index.length ? index : [0, dict.Size];
    var pos = 0;
    for (var r = 0; r < ranges.length; r += 2) {
      var start = ranges[r];
      var count = ranges[r + 1];
      for (var n = 0; n < count; n += 1) {
        if (pos + width > data.length) throw new Error("xref stream ended early");
        var type = w[0] ? readField(data, pos, w[0]) : 1;
        var a = readField(data, pos + w[0], w[1]);
        var b2 = readField(data, pos + w[0] + w[1], w[2]);
        pos += width;
        var num = start + n;
        if (this.xref.has(num)) continue;
        if (type === 1) this.xref.set(num, { off: a });
        else if (type === 2) this.xref.set(num, { stm: a, idx: b2 });
      }
    }
  };

  function readField(data, pos, len) {
    var n = 0;
    for (var i = 0; i < len; i += 1) n = n * 256 + data[pos + i];
    return n;
  }

  Reader.prototype.resolve = async function (v) {
    if (!isRef(v)) return v;
    var num = v.n;
    if (this.cache.has(num)) return this.cache.get(num);
    if (this.inflight.has(num)) return this.inflight.get(num);
    var self = this;
    var job = (async function () {
      var loc = self.xref.get(num);
      if (!loc) throw new Error("Missing object " + num);
      if (loc.stm != null) {
        var packed = await self.loadObjStm(loc.stm);
        if (loc.idx < 0 || loc.idx >= packed.length) throw new Error("Object stream index is outside the stream");
        return packed[loc.idx].v;
      }
      var tok = readToken(self.b, loc.off);
      var gen = readToken(self.b, tok.i);
      var word = readToken(self.b, gen.i);
      if (word.t !== "word" || word.v !== "obj") throw new Error("Object " + num + " was not at its xref offset");
      var value = parseValue(self.b, word.i);
      if (value.v && typeof value.v === "object" && !Array.isArray(value.v) && !isRef(value.v) && !value.v.k) {
        var stream = null;
        try {
          stream = readStreamBytes(self.b, value.v, value.i);
        } catch (err) {
          if (isRef(value.v.Length)) {
            var len = await self.resolve(value.v.Length);
            value.v.Length = len;
            stream = readStreamBytes(self.b, value.v, value.i);
          } else throw err;
        }
        if (stream) {
          var decoded = await applyFilters(value.v, stream.bytes);
          return { dict: value.v, bytes: decoded };
        }
      }
      return value.v;
    })();
    this.inflight.set(num, job);
    try {
      var got = await job;
      this.cache.set(num, got);
      this.inflight.delete(num);
      return got;
    } catch (err) {
      this.inflight.delete(num);
      throw err;
    }
  };

  Reader.prototype.loadObjStm = async function (num) {
    if (this.objStm.has(num)) return this.objStm.get(num);
    var obj = await this.resolve(num);
    if (!obj || !obj.bytes) throw new Error("Object stream " + num + " had no bytes");
    var dict = obj.dict;
    var n = dict.N;
    var first = dict.First;
    var header = latin1(obj.bytes.subarray(0, first)).trim().split(/\s+/);
    var packed = [];
    for (var i = 0; i < n; i += 1) {
      var start = first + Number(header[i * 2 + 1]);
      var end = i + 1 < n ? first + Number(header[(i + 1) * 2 + 1]) : obj.bytes.length;
      var parsed = parseValue(obj.bytes, start);
      if (parsed.i > end + 2) throw new Error("Object inside an object stream ran long");
      packed.push({ n: Number(header[i * 2]), v: parsed.v });
    }
    this.objStm.set(num, packed);
    return packed;
  };

  Reader.prototype.box = async function (v) {
    var b = await this.resolve(v);
    if (!Array.isArray(b) || b.length < 4) return null;
    var out = [];
    for (var i = 0; i < 4; i += 1) out.push(Number(await this.resolve(b[i])));
    if (out.some(function (n) { return !isFinite(n); })) return null;
    return out;
  };

  function boxInches(arr, rotate) {
    var w = Math.abs(arr[2] - arr[0]) / 72;
    var h = Math.abs(arr[3] - arr[1]) / 72;
    var r = ((Number(rotate) % 360) + 360) % 360;
    if (r === 90 || r === 270) return { w: h, h: w };
    return { w: w, h: h };
  }

  Reader.prototype.fontFact = async function (font) {
    font = await this.resolve(font);
    if (!font || typeof font !== "object") return null;
    var base = font.BaseFont || font.Name || "";
    var desc = font.FontDescriptor ? await this.resolve(font.FontDescriptor) : null;
    var descendant = null;
    if (font.Subtype === "Type0" && Array.isArray(font.DescendantFonts) && font.DescendantFonts.length) {
      descendant = await this.resolve(font.DescendantFonts[0]);
      if (descendant) {
        base = base || descendant.BaseFont || "";
        if (!desc && descendant.FontDescriptor) desc = await this.resolve(descendant.FontDescriptor);
      }
    }
    if (desc && desc.FontName && !base) base = desc.FontName;
    var embedded = false;
    if (desc && (desc.FontFile || desc.FontFile2 || desc.FontFile3)) embedded = true;
    var name = String(base || "unnamed font");
    var subset = /^[A-Z]{6}\+/.test(name);
    var widths = null;
    var firstChar = font.FirstChar;
    if (typeof font.FirstChar === "number" && Array.isArray(font.Widths)) {
      widths = { simple: font.Widths, first: font.FirstChar, missing: desc && desc.MissingWidth };
    } else if (descendant && Array.isArray(descendant.W)) {
      widths = { cid: descendant.W, missing: (descendant.DW != null ? descendant.DW : 1000) };
    }
    return {
      name: name,
      embedded: embedded,
      subset: subset,
      type0: font.Subtype === "Type0",
      widths: widths,
      firstChar: firstChar
    };
  };

  function widthUnits(font, code) {
    var w = font.widths;
    if (!w) return 500;
    if (w.simple) {
      var idx = code - w.first;
      if (idx >= 0 && idx < w.simple.length && typeof w.simple[idx] === "number") return w.simple[idx];
      return typeof w.missing === "number" ? w.missing : 500;
    }
    var arr = w.cid;
    var i = 0;
    while (i < arr.length) {
      var start = arr[i];
      var next = arr[i + 1];
      if (Array.isArray(next)) {
        if (code >= start && code < start + next.length && typeof next[code - start] === "number") return next[code - start];
        i += 2;
      } else {
        var last = next;
        var one = arr[i + 2];
        if (code >= start && code <= last && typeof one === "number") return one;
        i += 3;
      }
    }
    return typeof w.missing === "number" ? w.missing : 1000;
  }

  function codesOf(font, bytes) {
    if (font.type0 && bytes.length % 2 === 0) {
      var out = [];
      for (var i = 0; i < bytes.length; i += 2) out.push((bytes[i] << 8) + bytes[i + 1]);
      return out;
    }
    return Array.from(bytes);
  }

  var OPS = {
    q: 0, Q: 0, BT: 0, ET: 0, "T*": 0, EMC: 0,
    S: 0, s: 0, f: 0, F: 0, "f*": 0, B: 0, "B*": 0, b: 0, "b*": 0, n: 0, h: 0, W: 0, "W*": 0,
    Tc: 1, Tw: 1, Tz: 1, TL: 1, Ts: 1, Tr: 1, w: 1, J: 1, j: 1, M: 1, i: 1, gs: 1, ri: 1, CS: 1, cs: 1, sh: 1, MP: 1, BMC: 1, Do: 1, Tj: 1, "'": 1, g: 1, G: 1,
    Td: 2, TD: 2, m: 2, l: 2, d: 2, d0: 2, Tf: 2, DP: 2, BDC: 2,
    rg: 3, RG: 3, "\"": 3,
    k: 4, K: 4, re: 4, v: 4, y: 4,
    sc: -1, SC: -1, scn: -1, SCN: -1,
    cm: 6, Tm: 6, c: 6, d1: 6
  };

  function ident() {
    return [1, 0, 0, 1, 0, 0];
  }

  function mul(m, n) {
    return [
      m[0] * n[0] + m[1] * n[2],
      m[0] * n[1] + m[1] * n[3],
      m[2] * n[0] + m[3] * n[2],
      m[2] * n[1] + m[3] * n[3],
      m[4] * n[0] + m[5] * n[2] + n[4],
      m[4] * n[1] + m[5] * n[3] + n[5]
    ];
  }

  function apply(m, x, y) {
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  }

  Reader.prototype.paint = async function (bytes, resources, ctm, depth, acc) {
    if (!bytes || depth > 4) return;
    if (bytes.length > MAX_PAGE_CONTENT) {
      acc.partial = true;
      return;
    }
    resources = resources ? await this.resolve(resources) : {};
    var fontRes = resources && resources.Font ? await this.resolve(resources.Font) : {};
    var xres = resources && resources.XObject ? await this.resolve(resources.XObject) : {};
    var fonts = {};
    var stack = [];
    var gs = {
      ctm: ctm.slice(),
      font: null,
      size: 12,
      leading: 0,
      charSpace: 0,
      wordSpace: 0,
      hScale: 100,
      tm: ident(),
      tlm: ident()
    };
    var ops = [];
    var i = 0;
    while (i < bytes.length) {
      var tok = readToken(bytes, i);
      if (tok.t === "eof") break;
      if (tok.t === "word" && tok.v === "BI") {
        acc.inlineImages += 1;
        var found = latin1(bytes.subarray(tok.i)).search(/(?:^|\n|\r)EI(?:\s|$)/);
        if (found < 0) {
          acc.partial = true;
          break;
        }
        i = tok.i + found + 3;
        continue;
      }
      if (tok.t === "word") {
        if (!OPS.hasOwnProperty(tok.v)) {
          acc.partial = true;
          ops.length = 0;
          i = tok.i;
          continue;
        }
        var need = OPS[tok.v];
        if (need < 0) {
          acc.partial = true;
          ops.length = 0;
          i = tok.i;
          continue;
        }
        if (ops.length < need) {
          acc.partial = true;
          ops.length = 0;
          i = tok.i;
          continue;
        }
        var args = ops.splice(ops.length - need, need);
        await applyOp(this, tok.v, args, gs, stack, fontRes, fonts, xres, acc, depth);
        i = tok.i;
        continue;
      }
      var val = parseValue(bytes, i);
      ops.push(val.v);
      i = val.i;
    }
  };

  async function applyOp(reader, op, args, gs, stack, fontRes, fonts, xres, acc, depth) {
    if (op === "q") {
      stack.push({
        ctm: gs.ctm.slice(),
        font: gs.font,
        size: gs.size,
        leading: gs.leading,
        charSpace: gs.charSpace,
        wordSpace: gs.wordSpace,
        hScale: gs.hScale
      });
      return;
    }
    if (op === "Q") {
      var prev = stack.pop();
      if (!prev) return;
      gs.ctm = prev.ctm;
      gs.font = prev.font;
      gs.size = prev.size;
      gs.leading = prev.leading;
      gs.charSpace = prev.charSpace;
      gs.wordSpace = prev.wordSpace;
      gs.hScale = prev.hScale;
      return;
    }
    if (op === "cm") {
      gs.ctm = mul(args, gs.ctm);
      return;
    }
    if (op === "BT") {
      gs.tm = ident();
      gs.tlm = ident();
      return;
    }
    if (op === "Tm") {
      gs.tm = args.slice();
      gs.tlm = args.slice();
      return;
    }
    if (op === "Td" || op === "TD") {
      var tx = Number(args[0]) || 0;
      var ty = Number(args[1]) || 0;
      if (op === "TD") gs.leading = -ty;
      gs.tlm = mul([1, 0, 0, 1, tx, ty], gs.tlm);
      gs.tm = gs.tlm.slice();
      return;
    }
    if (op === "T*") {
      gs.tlm = mul([1, 0, 0, 1, 0, -gs.leading], gs.tlm);
      gs.tm = gs.tlm.slice();
      return;
    }
    if (op === "Tc") {
      gs.charSpace = Number(args[0]) || 0;
      return;
    }
    if (op === "Tw") {
      gs.wordSpace = Number(args[0]) || 0;
      return;
    }
    if (op === "Tz") {
      gs.hScale = Number(args[0]) || 100;
      return;
    }
    if (op === "TL") {
      gs.leading = Number(args[0]) || 0;
      return;
    }
    if (op === "Tf") {
      var key = args[0];
      gs.size = Number(args[1]) || 0;
      if (!fonts[key] && fontRes && fontRes[key]) fonts[key] = await reader.fontFact(fontRes[key]);
      gs.font = fonts[key] || { name: String(key || "unnamed font"), embedded: false, subset: false, type0: false, widths: null };
      acc.fonts[gs.font.name] = gs.font;
      return;
    }
    if (op === "'" || op === '"') {
      if (op === '"') {
        gs.wordSpace = Number(args[0]) || 0;
        gs.charSpace = Number(args[1]) || 0;
      }
      gs.tlm = mul([1, 0, 0, 1, 0, -gs.leading], gs.tlm);
      gs.tm = gs.tlm.slice();
      showText(gs, op === "'" ? args[0] : args[2], acc);
      return;
    }
    if (op === "Tj") {
      showText(gs, args[0], acc);
      return;
    }
    if (op === "TJ") {
      var arr = args[0];
      if (!Array.isArray(arr)) return;
      for (var i = 0; i < arr.length; i += 1) {
        if (typeof arr[i] === "number") {
          var shift = (-arr[i] / 1000) * gs.size * (gs.hScale / 100);
          gs.tm = mul([1, 0, 0, 1, shift, 0], gs.tm);
        } else if (arr[i] && arr[i].byteLength != null) showText(gs, arr[i], acc);
      }
      return;
    }
    if (op === "Do") {
      var name = args[0];
      if (!xres || !xres[name]) return;
      acc.drawn[name] = true;
      var xo = await reader.resolve(xres[name]);
      if (!xo || !xo.dict) return;
      if (xo.dict.Subtype === "Image") {
        recordImage(gs, name, xo.dict, acc);
        return;
      }
      if (xo.dict.Subtype === "Form") {
        var matrix = Array.isArray(xo.dict.Matrix) && xo.dict.Matrix.length === 6 ? xo.dict.Matrix : ident();
        var next = mul(matrix, gs.ctm);
        var formRes = xo.dict.Resources || resourcesOf(xres);
        await reader.paint(xo.bytes, formRes, next, depth + 1, acc);
      }
    }
  }

  function resourcesOf() {
    return null;
  }

  function showText(gs, bytes, acc) {
    if (!bytes || !bytes.length) return;
    var font = gs.font || { name: "unnamed font", embedded: false, subset: false, type0: false, widths: null };
    acc.fonts[font.name] = font;
    var codes = codesOf(font, bytes);
    var units = 0;
    var spaces = 0;
    for (var i = 0; i < codes.length; i += 1) {
      units += widthUnits(font, codes[i]);
      if (!font.type0 && codes[i] === 32) spaces += 1;
    }
    var em = units / 1000;
    var advance = (em * gs.size + gs.charSpace * codes.length + gs.wordSpace * spaces) * (gs.hScale / 100);
    var scale = [gs.size * (gs.hScale / 100), 0, 0, gs.size, 0, 0];
    var trm = mul(scale, mul(gs.tm, gs.ctm));
    var p0 = apply(trm, 0, 0);
    var p1 = apply(trm, em + ((gs.charSpace * codes.length + gs.wordSpace * spaces) / (gs.size || 1)), 0);
    var p2 = apply(trm, 0, 1);
    var xs = [p0[0], p1[0], p2[0], p1[0] + (p2[0] - p0[0])];
    var ys = [p0[1], p1[1], p2[1], p1[1] + (p2[1] - p0[1])];
    acc.texts.push({
      minX: Math.min.apply(null, xs),
      maxX: Math.max.apply(null, xs),
      minY: Math.min.apply(null, ys),
      maxY: Math.max.apply(null, ys),
      fontSizePt: gs.size,
      approx: !font.widths
    });
    gs.tm = mul([1, 0, 0, 1, advance, 0], gs.tm);
  }

  function recordImage(gs, name, dict, acc) {
    var w = Number(dict.Width) || 0;
    var h = Number(dict.Height) || 0;
    var corners = [apply(gs.ctm, 0, 0), apply(gs.ctm, 1, 0), apply(gs.ctm, 0, 1), apply(gs.ctm, 1, 1)];
    var xs = corners.map(function (p) { return p[0]; });
    var ys = corners.map(function (p) { return p[1]; });
    var minX = Math.min.apply(null, xs);
    var maxX = Math.max.apply(null, xs);
    var minY = Math.min.apply(null, ys);
    var maxY = Math.max.apply(null, ys);
    var dw = maxX - minX;
    var dh = maxY - minY;
    acc.images.push({
      name: String(name),
      pixelW: w,
      pixelH: h,
      minX: minX,
      maxX: maxX,
      minY: minY,
      maxY: maxY,
      dpiX: dw > 0 ? w / (dw / 72) : 0,
      dpiY: dh > 0 ? h / (dh / 72) : 0
    });
  }

  Reader.prototype.readPage = async function (page, inherited, number) {
    var media = page.MediaBox ? await this.box(page.MediaBox) : inherited.media;
    var crop = page.CropBox ? await this.box(page.CropBox) : inherited.crop;
    var bleed = page.BleedBox ? await this.box(page.BleedBox) : null;
    var trim = page.TrimBox ? await this.box(page.TrimBox) : null;
    var rotate = page.Rotate != null ? Number(await this.resolve(page.Rotate)) : inherited.rotate;
    var resources = page.Resources || inherited.resources;
    var used = crop || media;
    if (!used) throw new Error("Page " + number + " has no page box");
    var size = boxInches(used, rotate);
    var acc = { fonts: {}, images: [], texts: [], drawn: {}, partial: false, inlineImages: 0 };
    var measured = ((Number(rotate) % 360) + 360) % 360 === 0;
    if (page.Contents && measured) {
      var contents = await this.resolve(page.Contents);
      var streams = Array.isArray(contents) ? contents : [contents];
      var chunks = [];
      var total = 0;
      for (var s = 0; s < streams.length; s += 1) {
        var stream = await this.resolve(streams[s]);
        if (stream && stream.bytes) {
          chunks.push(stream.bytes);
          total += stream.bytes.length + 1;
        }
      }
      if (total) {
        var all = new Uint8Array(total);
        var at = 0;
        for (var c = 0; c < chunks.length; c += 1) {
          all.set(chunks[c], at);
          at += chunks[c].length;
          all[at] = 10;
          at += 1;
        }
        await this.paint(all, resources, ident(), 0, acc);
      }
    } else if (page.Contents && !measured) {
      acc.partial = true;
    }
    var res = resources ? await this.resolve(resources) : null;
    if (res && res.Font) {
      var fontDict = await this.resolve(res.Font);
      var names = Object.keys(fontDict || {});
      for (var f = 0; f < names.length; f += 1) {
        var fact = await this.fontFact(fontDict[names[f]]);
        if (fact) acc.fonts[fact.name] = fact;
      }
    }
    var undrawn = [];
    if (res && res.XObject) {
      var xdict = await this.resolve(res.XObject);
      var xnames = Object.keys(xdict || {});
      for (var x = 0; x < xnames.length; x += 1) {
        if (acc.drawn[xnames[x]]) continue;
        var xo = await this.resolve(xdict[xnames[x]]);
        if (xo && xo.dict && xo.dict.Subtype === "Image") undrawn.push(String(xnames[x]));
      }
    }
    function edges(minX, maxX, minY, maxY) {
      return {
        leftIn: (minX - used[0]) / 72,
        rightIn: (used[2] - maxX) / 72,
        bottomIn: (minY - used[1]) / 72,
        topIn: (used[3] - maxY) / 72
      };
    }
    return {
      number: number,
      rotate: Number(rotate) || 0,
      widthIn: size.w,
      heightIn: size.h,
      mediaIn: media ? boxInches(media, rotate) : null,
      trimIn: trim ? boxInches(trim, rotate) : null,
      bleedIn: bleed ? boxInches(bleed, rotate) : null,
      marginMeasured: measured,
      partial: acc.partial,
      inlineImages: acc.inlineImages,
      undrawnImages: undrawn,
      fonts: Object.keys(acc.fonts).map(function (key) {
        var font = acc.fonts[key];
        return { name: font.name, embedded: !!font.embedded, subset: !!font.subset };
      }),
      images: acc.images.map(function (img) {
        var edge = edges(img.minX, img.maxX, img.minY, img.maxY);
        return {
          name: img.name,
          pixelW: img.pixelW,
          pixelH: img.pixelH,
          dpiX: img.dpiX,
          dpiY: img.dpiY,
          leftIn: edge.leftIn,
          rightIn: edge.rightIn,
          bottomIn: edge.bottomIn,
          topIn: edge.topIn
        };
      }),
      texts: acc.texts.map(function (text) {
        var edge = edges(text.minX, text.maxX, text.minY, text.maxY);
        return {
          fontSizePt: text.fontSizePt,
          approx: text.approx,
          leftIn: edge.leftIn,
          rightIn: edge.rightIn,
          bottomIn: edge.bottomIn,
          topIn: edge.topIn
        };
      })
    };
  };

  Reader.prototype.walk = async function (node, inherited, out) {
    node = await this.resolve(node);
    if (!node || typeof node !== "object") throw new Error("Page tree node was empty");
    var media = node.MediaBox ? await this.box(node.MediaBox) : inherited.media;
    var crop = node.CropBox ? await this.box(node.CropBox) : inherited.crop;
    var resources = node.Resources || inherited.resources;
    var rotate = node.Rotate != null ? Number(await this.resolve(node.Rotate)) : inherited.rotate;
    var next = { media: media, crop: crop, resources: resources, rotate: rotate };
    if (node.Kids && node.Type !== "Page") {
      for (var i = 0; i < node.Kids.length; i += 1) await this.walk(node.Kids[i], next, out);
      return;
    }
    out.push(await this.readPage(node, next, out.length + 1));
  };

  async function readPdf(input) {
    var bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    var base = { byteLength: bytes.length, encrypted: false, readError: "", pageCount: 0, pages: [] };
    try {
      if (bytes.length < 5 || latin1(bytes.subarray(0, 5)) !== "%PDF-") {
        base.readError = "The file does not start with a PDF header.";
        return base;
      }
      var reader = new Reader(bytes);
      await reader.loadXref(reader.findStart());
      if (reader.trailer.Encrypt) {
        base.encrypted = true;
        base.readError = "This file is encrypted.";
        return base;
      }
      var catalog = await reader.resolve(reader.trailer.Root);
      if (!catalog || !catalog.Pages) throw new Error("The catalog has no page tree");
      var pages = [];
      await reader.walk(catalog.Pages, { media: null, crop: null, resources: null, rotate: 0 }, pages);
      base.pageCount = pages.length;
      base.pages = pages;
      return base;
    } catch (err) {
      base.readError = err && err.message ? err.message : "The PDF could not be read.";
      return base;
    }
  }

  root.SheetTrimNotes = root.SheetTrimNotes || {};
  root.SheetTrimNotes.readPdf = readPdf;
})(typeof globalThis !== "undefined" ? globalThis : this);

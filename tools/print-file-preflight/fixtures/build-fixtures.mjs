import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const dir = path.dirname(fileURLToPath(import.meta.url));

function stream(dictInner, raw, compress) {
  const data = compress ? zlib.deflateSync(Buffer.from(raw)) : Buffer.from(raw);
  const filter = compress ? " /Filter /FlateDecode" : "";
  return Buffer.concat([
    Buffer.from(`<< ${dictInner}${filter} /Length ${data.length} >>\nstream\n`),
    data,
    Buffer.from("\nendstream")
  ]);
}

function assemble(bodies) {
  const chunks = [Buffer.from("%PDF-1.4\n%\xff\xff\xff\xff\n")];
  const offsets = [0];
  const length = () => chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  for (let n = 1; n < bodies.length; n += 1) {
    offsets[n] = length();
    const body = Buffer.isBuffer(bodies[n]) ? bodies[n] : Buffer.from(bodies[n]);
    chunks.push(Buffer.from(`${n} 0 obj\n`));
    chunks.push(body);
    chunks.push(Buffer.from("\nendobj\n"));
  }
  const startxref = length();
  const size = bodies.length;
  let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let n = 1; n < size; n += 1) {
    xref += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`;
  chunks.push(Buffer.from(xref));
  return Buffer.concat(chunks);
}

function textStream(x, y, words, compress = true) {
  const ops = `BT\n/F1 12 Tf\n${x} ${y} Td\n(${words}) Tj\nET\n`;
  return stream("", ops, compress);
}

function pageObject(contentId, extra) {
  const resources = extra || "<< /Font << /F1 3 0 R >> >>";
  return `<< /Type /Page /Parent 2 0 R /Contents ${contentId} 0 R /Resources ${resources} >>`;
}

function cleanBook() {
  const bodies = [null, "", "", "", "", ""];
  bodies[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  bodies[3] = "<< /Type /Font /Subtype /TrueType /BaseFont /NotesFace /FontDescriptor 4 0 R >>";
  bodies[4] = "<< /Type /FontDescriptor /FontName /NotesFace /Flags 32 /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 /FontFile2 5 0 R >>";
  bodies[5] = stream("", "EMBEDDED", false);
  const kids = [];
  for (let i = 0; i < 24; i += 1) {
    const pageId = 6 + i * 2;
    const contentId = pageId + 1;
    kids.push(`${pageId} 0 R`);
    bodies[pageId] = pageObject(contentId);
    bodies[contentId] = textStream(54, 54, "Notes");
  }
  bodies[2] = `<< /Type /Pages /Count 24 /Kids [${kids.join(" ")}] /MediaBox [0 0 432 648] >>`;
  return assemble(bodies);
}

function flaggedBook(compress = true) {
  const image = stream(
    "/Type /XObject /Subtype /Image /Width 100 /Height 100 /ColorSpace /DeviceGray /BitsPerComponent 8",
    Buffer.alloc(10000, 128),
    compress
  );
  const bodies = [null, "", "", "", image];
  bodies[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  bodies[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  const kids = [];
  for (let i = 0; i < 25; i += 1) {
    const pageId = 5 + i * 2;
    const contentId = pageId + 1;
    kids.push(`${pageId} 0 R`);
    if (i === 0) {
      bodies[pageId] = pageObject(contentId, "<< /Font << /F1 3 0 R >> /XObject << /Im1 4 0 R >> >>");
      const ops = "BT\n/F1 12 Tf\n10 54 Td\n(Edge) Tj\nET\nq\n144 0 0 144 36 36 cm\n/Im1 Do\nQ\n";
      bodies[contentId] = stream("", ops, compress);
    } else {
      bodies[pageId] = pageObject(contentId);
      bodies[contentId] = textStream(54, 54, "Notes", compress);
    }
  }
  bodies[2] = `<< /Type /Pages /Count 25 /Kids [${kids.join(" ")}] /MediaBox [0 0 432 648] >>`;
  return assemble(bodies);
}

function poster() {
  const image = stream(
    "/Type /XObject /Subtype /Image /Width 90 /Height 120 /ColorSpace /DeviceGray /BitsPerComponent 8",
    Buffer.alloc(90 * 120, 40),
    true
  );
  const ops = "q\n1296 0 0 1728 0 0 cm\n/Im1 Do\nQ\n";
  return assemble([
    null,
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] /MediaBox [0 0 1296 1728] >>",
    "<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << /XObject << /Im1 5 0 R >> >> >>",
    stream("", ops, true),
    image
  ]);
}

function xrefStreamSample() {
  const content = stream("", "BT\n/F1 12 Tf\n54 54 Td\n(Notes) Tj\nET\n", true);
  const font = "<< /Type /Font /Subtype /TrueType /BaseFont /NotesFace /FontDescriptor 4 0 R >>";
  const descriptor = "<< /Type /FontDescriptor /FontName /NotesFace /Flags 32 /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 /FontFile2 5 0 R >>";
  const file = stream("", "EMBEDDED", false);
  const bodies = [
    null,
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [6 0 R] /MediaBox [0 0 432 648] >>",
    font,
    descriptor,
    file,
    "<< /Type /Page /Parent 2 0 R /Contents 7 0 R /Resources << /Font << /F1 3 0 R >> >> >>",
    content
  ];
  const chunks = [Buffer.from("%PDF-1.4\n")];
  const offsets = [0];
  const length = () => chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  for (let n = 1; n < bodies.length; n += 1) {
    offsets[n] = length();
    chunks.push(Buffer.from(`${n} 0 obj\n`));
    chunks.push(Buffer.isBuffer(bodies[n]) ? bodies[n] : Buffer.from(bodies[n]));
    chunks.push(Buffer.from("\nendobj\n"));
  }
  const xrefObj = 8;
  const xrefAt = length();
  const size = 9;
  const width = 6;
  const rows = Buffer.alloc(size * width);
  function put(index, type, a, b) {
    const at = index * width;
    rows[at] = type;
    rows[at + 1] = (a >> 16) & 255;
    rows[at + 2] = (a >> 8) & 255;
    rows[at + 3] = a & 255;
    rows[at + 4] = (b >> 8) & 255;
    rows[at + 5] = b & 255;
  }
  put(0, 0, 0, 65535);
  for (let n = 1; n <= 7; n += 1) put(n, 1, offsets[n], 0);
  put(8, 1, xrefAt, 0);
  const compressed = zlib.deflateSync(rows);
  const dict = `<< /Type /XRef /Size ${size} /W [1 3 2] /Root 1 0 R /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`;
  chunks.push(Buffer.from(`${xrefObj} 0 obj\n${dict}`));
  chunks.push(compressed);
  chunks.push(Buffer.from(`\nendstream\nendobj\nstartxref\n${xrefAt}\n%%EOF\n`));
  return Buffer.concat(chunks);
}

export function uncompressedFlagsPdf() {
  return flaggedBook(false);
}

export function buildFixtures() {
  return {
    "kdp-clean.pdf": cleanBook(),
    "kdp-flags.pdf": flaggedBook(),
    "pod-poster.pdf": poster(),
    "xref-stream.pdf": xrefStreamSample()
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  mkdirSync(dir, { recursive: true });
  const files = buildFixtures();
  for (const [name, bytes] of Object.entries(files)) {
    writeFileSync(path.join(dir, name), bytes);
  }
}

// Synthetic attachments for the viewer tests. Generated on the fly; no real mail data.
import {createRequire} from "node:module";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);
const fflate = require("fflate");
const XLSX = require("xlsx");

const enc = (s) => Buffer.from(s, "utf8");

/** Minimal multi-page PDF with real text (Helvetica) and optional padding. */
export const makePdf = (pageTexts, padBytes = 0) => {
    const objs = [];
    const n = pageTexts.length;
    objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    const kids = pageTexts.map((_t, i) => `${4 + i * 2} 0 R`).join(" ");
    objs[2] = `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`;
    objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
    pageTexts.forEach((text, i) => {
        const pageId = 4 + i * 2;
        let stream = `BT /F1 20 Tf 72 700 Td (${text}) Tj ET\n`;
        if (i === 0 && padBytes > 0) {
            const line = `% ${"x".repeat(96)}\n`;
            stream += line.repeat(Math.ceil(padBytes / line.length));
        }
        objs[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
        objs[pageId + 1] = `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`;
    });
    let out = "%PDF-1.4\n";
    const offsets = [];
    for (let i = 1; i < objs.length; i++) {
        offsets[i] = Buffer.byteLength(out);
        out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
    }
    const xref = Buffer.byteLength(out);
    out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
    for (let i = 1; i < objs.length; i++) out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
    out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return enc(out);
};

export const makeDocx = (text) =>
    Buffer.from(
        fflate.zipSync({
            "[Content_Types].xml": enc(
                `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
            ),
            "_rels/.rels": enc(
                `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
            ),
            "word/document.xml": enc(
                `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Quarterly summary</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
            ),
        }),
    );

export const makeXlsx = (text) => {
    const wb = XLSX.utils.book_new();
    const summary = XLSX.utils.aoa_to_sheet([["Item", "Amount"], [text, 42], ["Other", 7.5]]);
    XLSX.utils.sheet_add_aoa(summary, [[98765.25]], {origin: "F12"});
    XLSX.utils.book_append_sheet(wb, summary, "Summary");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Second sheet"]]), "Notes");
    // Like some exporters, state a too-small sheet size (A1:B3); F12 lies outside it.
    const files = fflate.unzipSync(new Uint8Array(XLSX.write(wb, {type: "buffer", bookType: "xlsx"})));
    const sheet = Buffer.from(files["xl/worksheets/sheet1.xml"]).toString("utf8");
    files["xl/worksheets/sheet1.xml"] = new Uint8Array(enc(sheet.replace(/<dimension ref="[^"]*"\/>/, '<dimension ref="A1:B3"/>')));
    return Buffer.from(fflate.zipSync(files));
};

export const makePptx = (text) => {
    const P = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;
    const slide = (t) =>
        enc(
            `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld ${P}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="838200" y="365125"/><a:ext cx="10515600" cy="1325563"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:p><a:r><a:rPr lang="en-GB" sz="4000" b="1"/><a:t>${t}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
        );
    return Buffer.from(
        fflate.zipSync({
            "[Content_Types].xml": enc(
                `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/><Override PartName="/ppt/slides/slide2.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>`,
            ),
            "_rels/.rels": enc(
                `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`,
            ),
            "ppt/presentation.xml": enc(
                `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation ${P}><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
            ),
            "ppt/_rels/presentation.xml.rels": enc(
                `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/></Relationships>`,
            ),
            "ppt/slides/slide1.xml": slide(text),
            "ppt/slides/slide2.xml": slide("Second slide"),
        }),
    );
};

const crcTable = Array.from({length: 256}, (_v, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});
const crc32 = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
};
/** Solid-colour RGB PNG. */
export const makePng = (w, h) => {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8;
    ihdr[9] = 2;
    const rows = [];
    for (let y = 0; y < h; y++) {
        rows.push(0);
        for (let x = 0; x < w; x++) rows.push(166, 79, 42);
    }
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.from(rows))), chunk("IEND", Buffer.alloc(0))]);
};

/** Half a second of 8 kHz mono silence. */
export const makeWav = () => {
    const samples = 4000;
    const b = Buffer.alloc(44 + samples * 2);
    b.write("RIFF", 0);
    b.writeUInt32LE(36 + samples * 2, 4);
    b.write("WAVEfmt ", 8);
    b.writeUInt32LE(16, 16);
    b.writeUInt16LE(1, 20);
    b.writeUInt16LE(1, 22);
    b.writeUInt32LE(8000, 24);
    b.writeUInt32LE(16000, 28);
    b.writeUInt16LE(2, 32);
    b.writeUInt16LE(16, 34);
    b.write("data", 36);
    b.writeUInt32LE(samples * 2, 40);
    return b;
};

export const makeZip = (text) => Buffer.from(fflate.zipSync({"reports/q3.txt": enc(text), "reports/figures.csv": enc("a,b\n1,2\n"), "readme.md": enc("# Archive\n")}));

/** The full set used by the tests: [name, mime, bytes]. */
export const buildFixtures = (marker) => [
    ["Board report.pdf", "application/pdf", makePdf([`${marker} PDF page one`, "Second page text"])],
    ["Minutes.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", makeDocx(`${marker} DOCX body`)],
    ["Budget.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", makeXlsx(`${marker} XLSX cell`)],
    ["Deck.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", makePptx(`${marker} PPTX title`)],
    ["Figures.csv", "text/csv", enc(`Name,Value\n"${marker} CSV, quoted",12\nOther,3\n`)],
    ["Notes.txt", "text/plain", enc(`${marker} TXT line one\nline two\n`)],
    ["Logo.png", "image/png", makePng(64, 32)],
    ["Archive.zip", "application/zip", makeZip(`${marker} ZIP`)],
    ["Voice.wav", "audio/wav", makeWav()],
    ["Page.html", "text/html", enc(`<h1>${marker} HTML</h1><script>document.title='pwned'</script><img src="https://example.invalid/track.png"><a href="https://example.invalid/">link</a>`)],
    ["Data.xyz", "application/octet-stream", enc(`${marker} unknown format`)],
    ["Setup.exe", "application/x-msdownload", enc(`MZ${marker} not a real program`)],
];

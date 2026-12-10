import PizZip from "pizzip";
import ExcelJS from "exceljs";
import { toDmyDash } from "@/lib/date-utils";

const GMT_DATE_RE =
  /(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+)?[A-Za-z]{3}\s+\d{1,2},?\s+\d{4}\s+\d{2}:\d{2}:\d{2}\s+GMT[+-]\d{4}(?:\s*\([^)]*\))?/g;

function formatExcelPreviewValue(val: any, numFmt?: string): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) {
    if (isNaN(val.getTime()) || val.getFullYear() <= 1900) return "";
    return toDmyDash(val, false);
  }
  if (typeof val === "number") {
    const fmt = String(numFmt || "");
    const isDateFmt =
      /[dmy]/i.test(fmt) &&
      !/[#0%]/.test(fmt.replace(/yyyy|yy|mm|dd|m|d/gi, ""));
    if (isDateFmt && val <= 0) return "";
    if (!Number.isInteger(val)) {
      return String(Math.round(val * 100) / 100);
    }
    return String(val);
  }
  if (typeof val === "string") {
    let s = val;
    if (s.includes("GMT")) {
      s = s.replace(GMT_DATE_RE, (m) => toDmyDash(m, false));
    }
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s.trim())) {
      return toDmyDash(s.trim(), false);
    }
    return s;
  }
  if (typeof val === "object") {
    if ("richText" in val && Array.isArray(val.richText)) {
      return formatExcelPreviewValue(
        val.richText.map((x: any) => x.text || "").join(""),
        numFmt
      );
    }
    if ("result" in val && val.result !== undefined) {
      return formatExcelPreviewValue(val.result, numFmt);
    }
    if ("formula" in val || "sharedFormula" in val) {
      return "";
    }
  }
  return String(val);
}

function escHtml(s: string | number | null | undefined): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function guessImageMime(target: string): string {
  const lower = target.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  return "image/jpeg";
}

/**
 * Tìm danh sách thẻ con trực tiếp <tagName ...>...</tagName> (hỗ trợ lồng nhau cùng tên như <w:tbl> trong <w:tbl>)
 */
function findTopLevelElements(
  xml: string,
  tagNames: string[]
): Array<{ tag: string; attrs: string; inner: string; raw: string }> {
  const results: Array<{
    tag: string;
    attrs: string;
    inner: string;
    raw: string;
  }> = [];
  const tagPattern = tagNames.map((t) => t.replace(":", "\\:")).join("|");
  const openOrSelfRe = new RegExp(
    `<(${tagPattern})(\\b[^>]*?)(\\/?)>|<\\/(${tagPattern})>`,
    "g"
  );

  let depth = 0;
  let activeTag = "";
  let activeAttrs = "";
  let startOuterIdx = 0;
  let startInnerIdx = 0;

  let m: RegExpExecArray | null;
  while ((m = openOrSelfRe.exec(xml)) !== null) {
    const openTag = m[1];
    const attrs = m[2] || "";
    const selfClosing = m[3] === "/";
    const closeTag = m[4];

    if (openTag) {
      if (depth === 0) {
        if (selfClosing) {
          results.push({
            tag: openTag,
            attrs,
            inner: "",
            raw: m[0],
          });
        } else {
          activeTag = openTag;
          activeAttrs = attrs;
          startOuterIdx = m.index;
          startInnerIdx = m.index + m[0].length;
          depth = 1;
        }
      } else if (openTag === activeTag && !selfClosing) {
        depth += 1;
      }
    } else if (closeTag && depth > 0 && closeTag === activeTag) {
      depth -= 1;
      if (depth === 0) {
        results.push({
          tag: activeTag,
          attrs: activeAttrs,
          inner: xml.slice(startInnerIdx, m.index),
          raw: xml.slice(startOuterIdx, m.index + m[0].length),
        });
        activeTag = "";
      }
    }
  }

  return results;
}

/**
 * Chuyển đổi Buffer file Word (.docx) đã điền dữ liệu thành HTML trang giấy A4 trung thực
 * (giữ nguyên bảng biểu, gộp ô colspan/rowspan, căn lề, in đậm/nghiêng/gạch chân, ngắt trang và hình ảnh nhúng)
 */
export function convertDocxBufferToA4Html(docxBuffer: Buffer): string {
  const zip = new PizZip(docxBuffer);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    return `<div style="padding:24px;color:#64748b;">Không đọc được nội dung word/document.xml</div>`;
  }

  const docXml = docFile.asText();
  const relsXml = zip.file("word/_rels/document.xml.rels")?.asText() || "";

  // Map rId -> base64 image data URI
  const imageByRelId = new Map<string, string>();
  const relRe = /<Relationship\b[^>]*>/g;
  let rm: RegExpExecArray | null;
  while ((rm = relRe.exec(relsXml)) !== null) {
    const tag = rm[0];
    const idMatch = tag.match(/\bId="([^"]+)"/);
    const targetMatch = tag.match(/\bTarget="([^"]+)"/);
    if (!idMatch || !targetMatch) continue;
    const rId = idMatch[1];
    const target = targetMatch[1].replace(/^\//, "");
    const zipPath = target.startsWith("word/") ? target : `word/${target}`;
    if (!zipPath.includes("media/")) continue;
    const mediaFile = zip.file(zipPath);
    if (mediaFile) {
      try {
        const b64 = mediaFile.asNodeBuffer().toString("base64");
        imageByRelId.set(rId, `data:${guessImageMime(zipPath)};base64,${b64}`);
      } catch {
        // ignore broken media
      }
    }
  }

  const bodyStart = docXml.indexOf("<w:body");
  const bodyOpenEnd = bodyStart !== -1 ? docXml.indexOf(">", bodyStart) : -1;
  const bodyClose = docXml.lastIndexOf("</w:body>");
  const bodyInner =
    bodyOpenEnd !== -1 && bodyClose !== -1
      ? docXml.slice(bodyOpenEnd + 1, bodyClose)
      : docXml;

  function renderRun(runInner: string): string {
    const rPrMatch = runInner.match(/<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/);
    const rPr = rPrMatch ? rPrMatch[1] : "";
    const isBold =
      /<w:b\b(?![^>]*w:val="(?:0|false)")[^>]*\/?>/.test(rPr);
    const isItalic =
      /<w:i\b(?![^>]*w:val="(?:0|false)")[^>]*\/?>/.test(rPr);
    const isUnderline =
      /<w:u\b(?![^>]*w:val="none")[^>]*\/?>/.test(rPr);
    const szMatch = rPr.match(/<w:sz\b[^>]*w:val="(\d+)"/);
    const ptSize = szMatch
      ? Math.max(8, Math.min(28, Number(szMatch[1]) / 2))
      : null;

    let pieceHtml = "";

    // Kiểm tra hình ảnh nhúng <a:blip r:embed="rId..."/> hoặc <v:imagedata r:id="rId..."/>
    const blipMatch =
      runInner.match(/r:embed="([^"]+)"/) ||
      runInner.match(/r:id="([^"]+)"/);
    if (blipMatch && imageByRelId.has(blipMatch[1])) {
      const src = imageByRelId.get(blipMatch[1])!;
      const extMatch = runInner.match(
        /<wp:extent\b[^>]*cx="(\d+)"[^>]*cy="(\d+)"/
      );
      let styleAttr = "max-width:100%;height:auto;display:inline-block;margin:4px 0;";
      if (extMatch) {
        // 1 inch = 914400 EMUs ~ 96px -> 1 px ~ 9525 EMUs
        const wPx = Math.min(580, Math.max(28, Math.round(Number(extMatch[1]) / 9525)));
        styleAttr = `width:${wPx}px;max-width:100%;height:auto;display:inline-block;margin:4px 0;`;
      }
      pieceHtml += `<img src="${src}" alt="" style="${styleAttr}" />`;
    }

    // Quét tuần tự <w:t>, <w:tab/>, <w:br/>
    const tokenRe =
      /<w:t(?:\b[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b([^>]*)\/>/g;
    let tm: RegExpExecArray | null;
    let textParts = "";
    while ((tm = tokenRe.exec(runInner)) !== null) {
      if (tm[1] !== undefined) {
        // Bỏ nội dung ẩn bên trong <w:instrText> (đã không khớp <w:t>, an toàn)
        textParts += escHtml(decodeXmlEntities(tm[1]));
      } else if (tm[0].startsWith("<w:tab")) {
        textParts += "&emsp;&emsp;";
      } else if (tm[0].startsWith("<w:br")) {
        if (/w:type="page"/.test(tm[2] || "")) {
          textParts += `<div class="docx-page-break"></div>`;
        } else {
          textParts += "<br/>";
        }
      }
    }

    if (textParts) {
      const styles: string[] = [];
      if (isBold) styles.push("font-weight:700");
      if (isItalic) styles.push("font-style:italic");
      if (isUnderline) styles.push("text-decoration:underline");
      if (ptSize && Math.abs(ptSize - 13) >= 1) {
        styles.push(`font-size:${ptSize}pt`);
      }
      pieceHtml +=
        styles.length > 0
          ? `<span style="${styles.join(";")}">${textParts}</span>`
          : textParts;
    }

    return pieceHtml;
  }

  function renderParagraph(pInner: string): string {
    // Bỏ qua các đoạn nằm trong textbox trùng lặp nếu không có chữ, nhưng lấy nội dung chính
    const pPrMatch = pInner.match(/<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/);
    const pPr = pPrMatch ? pPrMatch[1] : "";

    const hasSectBreak = /<w:sectPr\b/.test(pPr);
    const jcMatch = pPr.match(/<w:jc\b[^>]*w:val="([^"]+)"/);
    let textAlign = "left";
    if (jcMatch) {
      if (jcMatch[1] === "center") textAlign = "center";
      else if (jcMatch[1] === "right" || jcMatch[1] === "end")
        textAlign = "right";
      else if (jcMatch[1] === "both" || jcMatch[1] === "distribute")
        textAlign = "justify";
    }

    const isList = /<w:numPr\b/.test(pPr);
    const indMatch = pPr.match(/<w:ind\b([^>]*)\/>/);
    let marginLeftPx = 0;
    if (indMatch) {
      const leftTw = indMatch[1].match(/\bw:left="(\d+)"/);
      if (leftTw) {
        marginLeftPx = Math.min(120, Math.round(Number(leftTw[1]) / 20));
      }
    }

    // Quét các <w:r> trực tiếp (và cả <w:hyperlink> / <w:ins> nếu có)
    const cleanP = pInner.replace(/<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/, "");
    const runs = findTopLevelElements(cleanP, ["w:r", "w:hyperlink"]);
    let content = "";
    for (const r of runs) {
      if (r.tag === "w:r") {
        content += renderRun(r.inner);
      } else {
        const subRuns = findTopLevelElements(r.inner, ["w:r"]);
        for (const sr of subRuns) content += renderRun(sr.inner);
      }
    }

    const trimmedCheck = content
      .replace(/<[^>]+>/g, "")
      .replace(/&emsp;|&nbsp;|\s+/g, "");

    const pStyles = [`text-align:${textAlign}`, "margin:0 0 5px 0"];
    if (marginLeftPx > 0) pStyles.push(`padding-left:${marginLeftPx}px`);

    const bulletPrefix = isList && trimmedCheck ? "• " : "";
    const pHtml = trimmedCheck || content.includes("<img")
      ? `<p style="${pStyles.join(";")}">${bulletPrefix}${content}</p>`
      : `<div style="height:7px;"></div>`;

    return hasSectBreak
      ? `${pHtml}<div class="docx-page-break"></div>`
      : pHtml;
  }

  function renderTable(tblInner: string): string {
    const tblPrMatch = tblInner.match(/<w:tblPr\b[^>]*>([\s\S]*?)<\/w:tblPr>/);
    const tblPr = tblPrMatch ? tblPrMatch[1] : "";
    const hasVisibleBorders =
      /<w:(?:top|left|bottom|right|insideH|insideV)\b[^>]*w:val="(?!none|nil)[^"]+"/.test(
        tblPr
      ) || !/<w:tblBorders\b/.test(tblPr);

    // Đọc tỷ lệ độ rộng cột từ <w:tblGrid>
    const gridCols: number[] = [];
    const gridRe = /<w:gridCol\b[^>]*w:w="(\d+)"/g;
    let gm: RegExpExecArray | null;
    while ((gm = gridRe.exec(tblInner)) !== null) {
      gridCols.push(Math.max(100, Number(gm[1]) || 1000));
    }
    const totalGridW = gridCols.reduce((a, b) => a + b, 0) || 1;

    const trElements = findTopLevelElements(tblInner, ["w:tr"]);
    type ParsedCell = {
      colSpan: number;
      vMerge: "restart" | "continue" | null;
      rowSpan: number;
      bgFill: string | null;
      hasCellBorder: boolean;
      html: string;
      widthPct: number | null;
    };

    const matrix: ParsedCell[][] = [];
    for (const tr of trElements) {
      const tcElements = findTopLevelElements(tr.inner, ["w:tc"]);
      const rowCells: ParsedCell[] = [];
      let colCursor = 0;

      for (const tc of tcElements) {
        const tcPrMatch = tc.inner.match(
          /<w:tcPr\b[^>]*>([\s\S]*?)<\/w:tcPr>/
        );
        const tcPr = tcPrMatch ? tcPrMatch[1] : "";
        const spanMatch = tcPr.match(/<w:gridSpan\b[^>]*w:val="(\d+)"/);
        const colSpan = spanMatch ? Math.max(1, Number(spanMatch[1])) : 1;

        let vMerge: "restart" | "continue" | null = null;
        const vmMatch = tcPr.match(/<w:vMerge\b([^>]*)\/>/);
        if (vmMatch) {
          vMerge = /w:val="restart"/.test(vmMatch[1] || "")
            ? "restart"
            : "continue";
        }

        const shdMatch = tcPr.match(/<w:shd\b[^>]*w:fill="([0-9A-Fa-f]{6})"/);
        const bgFill =
          shdMatch && shdMatch[1].toUpperCase() !== "FFFFFF"
            ? `#${shdMatch[1]}`
            : null;

        const hasCellBorder =
          /<w:(?:top|left|bottom|right)\b[^>]*w:val="(?!none|nil)[^"]+"/.test(
            tcPr
          );

        let widthPct: number | null = null;
        if (gridCols.length > 0 && colCursor < gridCols.length) {
          let sumW = 0;
          for (
            let c = colCursor;
            c < Math.min(gridCols.length, colCursor + colSpan);
            c++
          ) {
            sumW += gridCols[c];
          }
          widthPct = Math.round((sumW / totalGridW) * 1000) / 10;
        }
        colCursor += colSpan;

        const cleanTc = tc.inner.replace(
          /<w:tcPr\b[^>]*>[\s\S]*?<\/w:tcPr>/,
          ""
        );
        const children = findTopLevelElements(cleanTc, ["w:p", "w:tbl"]);
        let cellInnerHtml = "";
        for (const ch of children) {
          if (ch.tag === "w:p") cellInnerHtml += renderParagraph(ch.inner);
          else if (ch.tag === "w:tbl") cellInnerHtml += renderTable(ch.inner);
        }

        rowCells.push({
          colSpan,
          vMerge,
          rowSpan: 1,
          bgFill,
          hasCellBorder,
          html: cellInnerHtml,
          widthPct,
        });
      }
      matrix.push(rowCells);
    }

    // Tính rowSpan cho các ô <w:vMerge>
    for (let r = 0; r < matrix.length; r++) {
      let colPos = 0;
      for (const cell of matrix[r]) {
        if (cell.vMerge === "restart") {
          let span = 1;
          for (let nr = r + 1; nr < matrix.length; nr++) {
            let nCol = 0;
            let hitContinue = false;
            for (const nCell of matrix[nr]) {
              if (nCol === colPos && nCell.vMerge === "continue") {
                hitContinue = true;
                break;
              }
              nCol += nCell.colSpan;
            }
            if (hitContinue) span += 1;
            else break;
          }
          cell.rowSpan = span;
        }
        colPos += cell.colSpan;
      }
    }

    let rowsHtml = "";
    for (const row of matrix) {
      let tds = "";
      for (const cell of row) {
        if (cell.vMerge === "continue") continue;
        const borderCss =
          hasVisibleBorders || cell.hasCellBorder
            ? "border:1px solid #1e293b;"
            : "border:none;";
        const bgCss = cell.bgFill ? `background:${cell.bgFill};` : "";
        const wCss = cell.widthPct ? `width:${cell.widthPct}%;` : "";
        tds += `<td${cell.colSpan > 1 ? ` colspan="${cell.colSpan}"` : ""}${
          cell.rowSpan > 1 ? ` rowspan="${cell.rowSpan}"` : ""
        } style="${borderCss}${bgCss}${wCss}padding:5px 7px;vertical-align:top;">${
          cell.html
        }</td>`;
      }
      rowsHtml += `<tr>${tds}</tr>`;
    }

    return `<table style="width:100%;border-collapse:collapse;margin:8px 0;">${rowsHtml}</table>`;
  }

  const topBlocks = findTopLevelElements(bodyInner, ["w:p", "w:tbl", "w:sdt"]);
  let fullHtml = "";
  for (const blk of topBlocks) {
    if (blk.tag === "w:p") {
      fullHtml += renderParagraph(blk.inner);
    } else if (blk.tag === "w:tbl") {
      fullHtml += renderTable(blk.inner);
    } else if (blk.tag === "w:sdt") {
      const sdtContentMatch = blk.inner.match(
        /<w:sdtContent\b[^>]*>([\s\S]*?)<\/w:sdtContent>/
      );
      if (sdtContentMatch) {
        const innerBlocks = findTopLevelElements(sdtContentMatch[1], [
          "w:p",
          "w:tbl",
        ]);
        for (const ib of innerBlocks) {
          if (ib.tag === "w:p") fullHtml += renderParagraph(ib.inner);
          else if (ib.tag === "w:tbl") fullHtml += renderTable(ib.inner);
        }
      }
    }
  }

  return fullHtml;
}

/**
 * Chuyển đổi Buffer file Excel (.xlsx) đã điền dữ liệu thành danh sách Sheet HTML để xem Preview trực tiếp
 */
export async function convertXlsxBufferToSheetsPreview(
  xlsxBuffer: Buffer,
  maxSheets = 12
): Promise<Array<{ name: string; html: string }>> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(xlsxBuffer as any);

  const sheets: Array<{ name: string; html: string }> = [];
  for (const ws of wb.worksheets.slice(0, maxSheets)) {
    const maxRow = Math.min(ws.rowCount || 1, 90);
    let maxCol = 1;
    for (let r = 1; r <= maxRow; r++) {
      maxCol = Math.max(maxCol, Math.min(28, ws.getRow(r).cellCount || 1));
    }

    // Xử lý gộp ô (merged cells) trong ExcelJS
    const skipSet = new Set<string>();
    const spanMap = new Map<string, { rowSpan: number; colSpan: number }>();
    const merges: string[] = (ws.model as any)?.merges || [];
    for (const range of merges) {
      const [startRef, endRef] = range.split(":");
      if (!startRef || !endRef) continue;
      const c1 = ws.getCell(startRef);
      const c2 = ws.getCell(endRef);
      const rStart = Number(c1.row);
      const colStart = Number(c1.col);
      const rEnd = Number(c2.row);
      const colEnd = Number(c2.col);
      if (rStart > maxRow || colStart > maxCol) continue;
      spanMap.set(`${rStart}:${colStart}`, {
        rowSpan: Math.min(maxRow, rEnd) - rStart + 1,
        colSpan: Math.min(maxCol, colEnd) - colStart + 1,
      });
      for (let rr = rStart; rr <= Math.min(maxRow, rEnd); rr++) {
        for (let cc = colStart; cc <= Math.min(maxCol, colEnd); cc++) {
          if (rr === rStart && cc === colStart) continue;
          skipSet.add(`${rr}:${cc}`);
        }
      }
    }

    let rowsHtml = "";
    for (let r = 1; r <= maxRow; r++) {
      const row = ws.getRow(r);
      let tds = "";
      for (let c = 1; c <= maxCol; c++) {
        const key = `${r}:${c}`;
        if (skipSet.has(key)) continue;
        const cell = row.getCell(c);
        const span = spanMap.get(key);
        const display = formatExcelPreviewValue(cell.value, cell.numFmt);

        const isBold = Boolean(cell.font?.bold);
        const align = cell.alignment?.horizontal || "left";
        tds += `<td${
          span && span.colSpan > 1 ? ` colspan="${span.colSpan}"` : ""
        }${
          span && span.rowSpan > 1 ? ` rowspan="${span.rowSpan}"` : ""
        } style="border:1px solid #cbd5e1;padding:3px 6px;font-size:11.5px;text-align:${align};${
          isBold ? "font-weight:700;" : ""
        }white-space:pre-wrap;">${escHtml(display)}</td>`;
      }
      rowsHtml += `<tr>${tds}</tr>`;
    }

    sheets.push({
      name: ws.name,
      html: `<table style="width:100%;border-collapse:collapse;background:#fff;">${rowsHtml}</table>`,
    });
  }

  return sheets;
}

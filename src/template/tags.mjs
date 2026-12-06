import { boundsAt } from "../geometry/sections.mjs";

export const papers = {
  a4: { title: "A4", width: 210, height: 297 },
  letter: { title: "Letter", width: 215.9, height: 279.4 },
};

const labelTypes = { frets: "品丝格标签", strings: "弦盒标签" };

function cleanText(input, label, max) {
  if (typeof input !== "string" || !input.trim() || input.length > max || /[\u0000-\u001f]/u.test(input)) {
    throw new Error(label + "需为一行文字且不能超过 " + max + " 字。");
  }
  return input.trim();
}

function cleanNumber(input, low, high, label) {
  if (!Number.isFinite(input) || input < low || input > high) {
    throw new Error(label + "需为 " + low + " 至 " + high + "。");
  }
  return input;
}

function detailsFor(plan, kind, keys) {
  const items = kind === "frets" ? plan.frets : plan.strings;
  const findKey = kind === "frets" ? item => item.number : item => item.id;
  if (!Array.isArray(keys) || keys.length === 0 || new Set(keys).size !== keys.length) {
    throw new Error("至少选择一个标签位置，每个位置只选一次。");
  }
  return keys.map(key => {
    const row = items.find(item => findKey(item) === key);
    if (!row) throw new Error("这个标签位置不属于当前工件。");
    if (kind === "frets") {
      const section = boundsAt(plan, row.x);
      return { mark: row.number + " 品", first: "距枕 " + row.x.toFixed(2) + " mm",
        second: "工件宽 " + section.width.toFixed(2) + " mm", sort: row.number };
    }
    return { mark: "弦 " + row.number, first: "线径 " + row.gauge.toFixed(3) + " mm",
      second: "弦长至弦鞍 " + row.saddleX.toFixed(2) + " mm", sort: row.number };
  }).sort((a, b) => a.sort - b.sort);
}

export function labelSheet(project, plan, options) {
  const paper = papers[options.paper];
  if (!Object.hasOwn(papers, options.paper)) throw new Error("请选择支持的标签纸尺寸。");
  if (!Object.hasOwn(labelTypes, options.kind)) throw new Error("请选择要打印的标签用途。");
  const width = cleanNumber(options.width, 54, 100, "单格宽 mm");
  const height = cleanNumber(options.height, 32, 65, "单格高 mm");
  const margin = cleanNumber(options.margin, 4, 18, "纸边留白 mm");
  const gap = cleanNumber(options.gap, 0, 10, "格间空距 mm");
  const copies = cleanNumber(options.copies, 1, 3, "份数");
  if (!Number.isInteger(copies)) throw new Error("份数应为整数。");
  const skip = cleanNumber(options.skip, 0, 80, "首页已用格数");
  if (!Number.isInteger(skip)) throw new Error("已用格数应为整数。");
  const prefix = cleanText(options.prefix, "工件简称", 16);
  const note = options.note?.trim() ? cleanText(options.note, "标签备注", 24) : "";
  const usable = { width: paper.width - margin * 2, height: paper.height - margin * 2 };
  const columns = Math.floor((usable.width + gap) / (width + gap));
  const rows = Math.floor((usable.height + gap) / (height + gap));
  const capacity = columns * rows;
  if (capacity <= skip) throw new Error("首页已用格数占满了标签纸。");
  const cards = detailsFor(plan, options.kind, options.keys).flatMap(row => {
    return Array.from({ length: copies }, (_, index) => ({ ...row, copy: index + 1, copies }));
  });
  const pages = Array.from({ length: Math.ceil((cards.length + skip) / capacity) }, () => []);
  for (const [index, card] of cards.entries()) {
    const absolute = index + skip;
    const page = Math.floor(absolute / capacity);
    const slot = absolute % capacity;
    pages[page].push({ ...card, slot: slot + 1, x: margin + slot % columns * (width + gap),
      y: margin + Math.floor(slot / columns) * (height + gap) });
  }
  return { paper, width, height, rows, columns, capacity, pages, prefix, note, count: cards.length,
    project: project.name, kind: labelTypes[options.kind], dashed: Boolean(options.dashed) };
}

function escape(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function svgText(line, y, size, fill, extra = "") {
  return '<text x="3" y="' + y + '" font-family="sans-serif" font-size="' + size +
    '" fill="' + fill + '"' + extra + ">" + escape(line) + "</text>";
}

function svgLabel(card, model, index) {
  const clip = "label-area-" + index + "-" + card.slot;
  const x = card.x.toFixed(2);
  const y = card.y.toFixed(2);
  const border = model.dashed ? ' stroke-dasharray="1 .75"' : "";
  const copy = card.copies > 1 ? " · " + card.copy + "/" + card.copies : "";
  return '<g data-slot="' + card.slot + '" transform="translate(' + x + " " + y + ')">' +
    '<clipPath id="' + clip + '"><rect x="1" y="1" width="' + (model.width - 2) +
    '" height="' + (model.height - 2) + '"/></clipPath>' +
    '<rect x=".13" y=".13" rx="1.2" width="' + (model.width - .26) + '" height="' + (model.height - .26) +
    '" fill="none" stroke="#303c35" stroke-width=".26"' + border + '/>' +
    '<g clip-path="url(#' + clip + ')">' +
    svgText(model.prefix, 5.5, 3.2, "#41534a") +
    svgText(card.mark + copy, 12.5, 5.4, "#182c26", ' font-weight="700"') +
    svgText(card.first, 18.7, 3.2, "#182c26") +
    svgText(card.second, 23.3, 3.2, "#182c26") +
    (model.note ? svgText(model.note, 28.2, 2.8, "#41534a") : "") +
    "</g></g>";
}

export function tagSvg(model, index) {
  if (!Number.isInteger(index) || index < 0 || index >= model.pages.length) {
    throw new Error("所选标签纸页不存在。");
  }
  const { width, height } = model.paper;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + 'mm" height="' + height +
    'mm" viewBox="0 0 ' + width + " " + height + '" role="img" aria-label="' + escape(model.kind) +
    '"><title>' + escape(model.project + " · " + model.kind + " · " + (index + 1)) + "</title>" +
    model.pages[index].map(card => svgLabel(card, model, index)).join("") + "</svg>";
}

export function printableTags(model) {
  const style = "@page{size:" + model.paper.width + "mm " + model.paper.height +
    "mm;margin:0}body{margin:0}svg{display:block}section{break-after:page}section:last-child{break-after:auto}" +
    "@media screen{body{background:#dfe8df}section{width:max-content;background:white;margin:16px auto}}";
  const html = model.pages.map((page, index) => "<section>" + tagSvg(model, index) + "</section>").join("");
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>' +
    escape(model.project + " · " + model.kind) + "</title><style>" + style + "</style><body>" + html + "</body></html>";
}

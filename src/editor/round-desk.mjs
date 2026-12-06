import { inspectModes, startRound, updateRound } from "../design/checklist.mjs";
import { roundsShelf } from "../records/rounds.mjs";
import { roundCsv } from "../template/round-sheet.mjs";
import { button, download, input, label, mm, node, notify, panel, select, stat, table } from "./widgets.mjs";

export function roundDesk(dialog, project, plan, report, go, storage = localStorage) {
  const shelf = roundsShelf(storage);
  const name = input("text", project.name.slice(0, 61) + " 实测", { maxlength: 65, required: true });
  const owner = input("text", "", { maxlength: 45, required: true });
  const mode = select(Object.entries(inspectModes));
  const add = node("button", "开实测核查单", { type: "submit", class: "primary" });
  const form = node("form");
  const fields = node("div", null, { class: "bench-controls" });
  fields.append(label("核查单名称", name), label("经手人", owner), label("核查范围", mode), add);
  const wires = node("fieldset", null, { class: "bench-choices" });
  wires.append(node("legend", "选取弦号"));
  const choices = plan.strings.map(wire => {
    const tick = input("checkbox", wire.id);
    tick.checked = true;
    wires.append(label("弦 " + wire.number, tick));
    return tick;
  });
  form.append(fields, wires);
  const message = node("p", null, { role: "status" });
  const stored = node("section");
  const details = node("section", null, { class: "bench-card" });
  const filter = select([["pending", "只看待核"], ["done", "只看已核"], ["all", "全部"]]);
  let opened;
  panel(dialog, "实测核查单", "把开单时的目标和读数带到台钳旁，逐点签记。");
  dialog.append(form, message, stored, details);

  function count(record) {
    return record.points.filter(row => row.done).length;
  }

  function refreshList() {
    stored.replaceChildren(node("h3", "本机核查单"));
    try {
      const entries = shelf.list();
      if (!entries.length) {
        stored.append(node("p", "还没有实测核查单。"));
        return;
      }
      stored.append(table(["单名", "工件", "经手人", "已复核", "操作"], entries.map(row => [
        button(row.title, () => open(row)), row.piece, row.owner, count(row) + " / " + row.points.length,
        button("移出", () => remove(row)),
      ])));
    } catch (error) {
      notify(message, error.message, true);
    }
  }

  function remove(record) {
    if (!window.confirm("从本机移出核查单“" + record.title + "”？")) return;
    try {
      shelf.remove(record);
      if (opened?.id === record.id) {
        opened = null;
        details.replaceChildren();
      }
      refreshList();
      notify(message, "已移出核查单。");
    } catch (error) {
      notify(message, error.message, true);
    }
  }

  function open(record) {
    opened = record;
    filter.value = "all";
    notify(message, "已打开“" + record.title + "”。");
    paint();
  }

  function update(point, done, finding) {
    try {
      opened = shelf.edit(opened, updateRound(opened, point.key, done, finding));
      refreshList();
      paint();
      notify(message, "已更新第 " + point.fret + " 品、弦 " + point.number + " 的核查。");
    } catch (error) {
      notify(message, error.message, true);
    }
  }

  function rowItems(point) {
    const tick = input("checkbox", "");
    tick.setAttribute("aria-label", "弦 " + point.number + " 第 " + point.fret + " 品已复核");
    tick.checked = point.done;
    const remark = input("text", point.finding, { maxlength: 115, "aria-label": "核查备注" });
    const form = node("form", null, { class: "bench-inline" });
    form.append(tick, remark, node("button", "保存", { type: "submit" }));
    form.addEventListener("submit", event => {
      event.preventDefault();
      update(point, tick.checked, remark.value);
    });
    const view = button(point.fret + " 品 / 弦 " + point.number, () => go(point.stringId, point.fret));
    const fret = plan.frets.find(mark => mark.number === point.fret);
    const crossing = fret?.crossings.find(wire => wire.stringId === point.stringId);
    view.disabled = project.name !== opened.piece || project.scale !== opened.length ||
      project.fretCount !== opened.fretCount || crossing?.x !== point.target;
    if (view.disabled) view.title = "当前工件与开单时的目标不同。";
    return [view, mm(point.target), mm(point.current), form];
  }

  function paint() {
    if (!opened) return;
    const actions = node("div", null, { class: "bench-controls" });
    actions.append(label("显示", filter), button("下载核查单 CSV", () => {
      download("stringbed-round.csv", roundCsv(opened), "text/csv");
    }));
    const stats = node("div", null, { class: "bench-stats" });
    const done = count(opened);
    stats.append(stat("本单待核", opened.points.length - done), stat("已复核", done), stat("工件", opened.piece));
    const view = opened.points.filter(row => filter.value === "all" || row.done === (filter.value === "done"));
    const about = opened.owner + " · " + inspectModes[opened.mode] + " · " + new Date(opened.started).toLocaleString();
    details.replaceChildren(node("h3", opened.title), node("p", about), stats, actions);
    if (!view.length) details.append(node("p", "没有符合这项筛选的交点。"));
    else details.append(table(["交点", "开单目标 mm", "开单读数 mm", "已核 / 备注"], view.map(rowItems)));
  }

  filter.addEventListener("change", paint);
  form.addEventListener("submit", event => {
    event.preventDefault();
    try {
      const next = startRound(project, plan, report, { title: name.value, owner: owner.value,
        mode: mode.value, strings: choices.filter(item => item.checked).map(item => item.value) });
      const saved = shelf.insert(next);
      refreshList();
      open(saved);
      notify(message, "已开单，共 " + saved.points.length + " 个实测点。");
    } catch (error) {
      notify(message, error.message, true);
    }
  });
  refreshList();
}

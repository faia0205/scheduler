import {
  formatMinutes,
  formatShortDateWithWeekday,
} from "../domain/dayType.js";
import { buildGcalUrl } from "../exporter/gcalExporter.js";
import { getIcsFilename } from "../exporter/icsExporter.js";
import { createIosNoticeElement } from "./envNotice.js";

const EXPORT_TABS = [
  { id: "ics", label: "iPhone (.ics)" },
  { id: "gcal", label: "Googleカレンダー" },
  { id: "share", label: "PC → スマホ共有" },
];

/**
 * 出力・共有エリアを描画する（サマリ・重複警告・3タブ切替）
 */
export function renderExportView(
  container,
  {
    yearMonth,
    stores,
    events,
    overlaps,
    storeCounts,
    storeByCode,
    activeTab,
    openedGcalUids,
    shareUrl,
    isLocked,
    isIosNonSafariEnv,
    onSelectTab,
    onDownloadIcs,
    onOpenGcal,
    onCopyShareUrl,
  }
) {
  container.innerHTML = "";

  // 1. サマリヘッダー
  const summary = document.createElement("div");
  summary.className = "export-summary";

  const totalEl = document.createElement("div");
  totalEl.className = "export-summary__total";
  totalEl.innerHTML = `当月の確定シフト：<strong>${events.length}</strong>件`;
  summary.appendChild(totalEl);

  const breakdown = document.createElement("div");
  breakdown.className = "export-summary__breakdown";
  for (const store of stores) {
    const count = storeCounts.get(store.code) ?? 0;
    const chip = document.createElement("span");
    chip.className = "store-count-chip";

    const dot = document.createElement("span");
    dot.className = "store-dot";
    dot.style.backgroundColor = store.color;
    chip.appendChild(dot);

    const text = document.createElement("span");
    text.textContent = `${store.name}: ${count}件`;
    chip.appendChild(text);

    breakdown.appendChild(chip);
  }
  summary.appendChild(breakdown);
  container.appendChild(summary);

  // 2. 掛け持ち時間重複警告（該当時のみ）
  if (overlaps.length > 0) {
    const warnBox = document.createElement("div");
    warnBox.className = "overlap-warning";
    warnBox.setAttribute("role", "alert");

    const warnTitle = document.createElement("div");
    warnTitle.className = "overlap-warning__title";
    warnTitle.textContent = `⚠ 時間重複が ${overlaps.length} 件あります（必要に応じて修正してください）`;
    warnBox.appendChild(warnTitle);

    const warnList = document.createElement("ul");
    warnList.className = "overlap-warning__list";
    for (const ov of overlaps) {
      const storeA = storeByCode.get(ov.eventA.storeCode);
      const storeB = storeByCode.get(ov.eventB.storeCode);
      const li = document.createElement("li");
      li.textContent =
        `${formatShortDateWithWeekday(ov.date)}：` +
        `${storeA?.name ?? ov.eventA.title} (${formatMinutes(ov.eventA.startMin)}-${formatMinutes(ov.eventA.endMin)}) と ` +
        `${storeB?.name ?? ov.eventB.title} (${formatMinutes(ov.eventB.startMin)}-${formatMinutes(ov.eventB.endMin)})`;
      warnList.appendChild(li);
    }
    warnBox.appendChild(warnList);
    container.appendChild(warnBox);
  }

  // 3. 出力タブナビゲーション
  const tabBar = document.createElement("div");
  tabBar.className = "export-tabs";
  tabBar.setAttribute("role", "tablist");
  tabBar.setAttribute("aria-label", "出力方法の選択");

  for (const tab of EXPORT_TABS) {
    const isActive = tab.id === activeTab;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `export-tab${isActive ? " is-active" : ""}`;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(isActive));
    btn.dataset.exportTab = tab.id;
    btn.textContent = tab.label;
    btn.addEventListener("click", () => onSelectTab(tab.id));
    tabBar.appendChild(btn);
  }
  container.appendChild(tabBar);

  // 4. タブパネル本体
  const panel = document.createElement("div");
  panel.className = "export-panel";
  panel.setAttribute("role", "tabpanel");

  if (activeTab === "ics") {
    if (isIosNonSafariEnv) {
      panel.appendChild(createIosNoticeElement(onCopyShareUrl));
    }

    const desc = document.createElement("p");
    desc.className = "export-panel__desc";
    desc.textContent =
      "表示中の単月分のシフトを1つの .ics ファイルにまとめて出力します。iPhoneのSafariで開くと標準カレンダーへ一括登録でき、同じファイルを再読込しても二重登録されません。";
    panel.appendChild(desc);

    const downloadBtn = document.createElement("button");
    downloadBtn.type = "button";
    downloadBtn.className = "btn btn--primary btn--block";
    downloadBtn.disabled = isLocked || events.length === 0;
    downloadBtn.textContent =
      events.length > 0
        ? `${getIcsFilename(yearMonth)} をダウンロード（${events.length}件）`
        : "シフトを入力するとダウンロードできます";
    downloadBtn.addEventListener("click", onDownloadIcs);
    panel.appendChild(downloadBtn);
  } else if (activeTab === "gcal") {
    if (events.length === 0) {
      const empty = document.createElement("p");
      empty.className = "export-panel__empty";
      empty.textContent =
        "表示中の月にシフトが登録されていません。カレンダーの日付をタップして入力してください。";
      panel.appendChild(empty);
    } else {
      const openedSet = new Set(openedGcalUids);
      const list = document.createElement("ul");
      list.className = "gcal-list";

      for (const ev of events) {
        const store = storeByCode.get(ev.storeCode);
        const isOpened = openedSet.has(ev.uid);

        const row = document.createElement("li");
        row.className = `gcal-row${isOpened ? " is-opened" : ""}`;

        const info = document.createElement("div");
        info.className = "gcal-row__info";

        const meta = document.createElement("div");
        meta.className = "gcal-row__meta";

        const dateSpan = document.createElement("span");
        dateSpan.className = "gcal-row__date";
        dateSpan.textContent = formatShortDateWithWeekday(ev.date);
        meta.appendChild(dateSpan);

        const timeSpan = document.createElement("span");
        timeSpan.className = "gcal-row__time";
        timeSpan.textContent = `${formatMinutes(ev.startMin)}-${formatMinutes(ev.endMin)}`;
        meta.appendChild(timeSpan);

        info.appendChild(meta);

        const detail = document.createElement("div");
        detail.className = "gcal-row__detail";

        const dot = document.createElement("span");
        dot.className = "store-dot";
        dot.style.backgroundColor = store?.color ?? "#475569";
        detail.appendChild(dot);

        const storeName = document.createElement("span");
        storeName.className = "gcal-row__store";
        storeName.textContent = store?.name ?? ev.title;
        detail.appendChild(storeName);

        const descSpan = document.createElement("span");
        descSpan.className = "gcal-row__desc";
        descSpan.textContent = ev.description;
        detail.appendChild(descSpan);

        info.appendChild(detail);
        row.appendChild(info);

        const actionWrap = document.createElement("div");
        actionWrap.className = "gcal-row__action";

        if (isOpened) {
          const doneTag = document.createElement("span");
          doneTag.className = "gcal-done-badge";
          doneTag.textContent = "済";
          actionWrap.appendChild(doneTag);
        }

        if (isLocked) {
          const disabledBtn = document.createElement("button");
          disabledBtn.type = "button";
          disabledBtn.className = "btn btn--secondary btn--sm";
          disabledBtn.disabled = true;
          disabledBtn.textContent = "登録";
          actionWrap.appendChild(disabledBtn);
        } else {
          const link = document.createElement("a");
          link.className = `btn btn--sm ${isOpened ? "btn--secondary" : "btn--primary"}`;
          link.href = buildGcalUrl(ev);
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = isOpened ? "再登録" : "登録";
          link.addEventListener("click", () => onOpenGcal(ev.uid));
          actionWrap.appendChild(link);
        }

        row.appendChild(actionWrap);
        list.appendChild(row);
      }

      panel.appendChild(list);
    }
  } else if (activeTab === "share") {
    const desc = document.createElement("p");
    desc.className = "export-panel__desc";
    desc.textContent =
      "PCで入力した当月シフトをLINE等でスマホへ送るための共有URLです。店名や個人情報は含まれず匿名コードのみで生成されます（LINEからタップ時は外部ブラウザで起動します）。";
    panel.appendChild(desc);

    const urlBox = document.createElement("div");
    urlBox.className = "share-url-box";

    const input = document.createElement("input");
    input.type = "text";
    input.className = "share-url-input";
    input.readOnly = true;
    input.value = shareUrl;
    input.setAttribute("aria-label", "共有URL");
    input.addEventListener("focus", () => input.select());
    urlBox.appendChild(input);

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn--primary btn--block";
    copyBtn.disabled = isLocked;
    copyBtn.textContent = "共有URLをコピー";
    copyBtn.addEventListener("click", onCopyShareUrl);
    urlBox.appendChild(copyBtn);

    const metaNote = document.createElement("p");
    metaNote.className = "share-url-meta";
    metaNote.textContent = `対象月：${yearMonth} ／ URL長：${shareUrl.length}文字`;
    urlBox.appendChild(metaNote);

    panel.appendChild(urlBox);
  }

  container.appendChild(panel);
}

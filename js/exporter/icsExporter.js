import { formatDateStr, parseDateStr } from "../domain/dayType.js";

const CRLF = "\r\n";

/**
 * RFC 5545 準拠のテキストエスケープ
 */
export function escapeIcsText(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

/**
 * RFC 5545 準拠の75オクテット行折り返し（UTF-8文字境界を安全に維持）
 */
export function foldIcsLine(line) {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) {
    return line;
  }

  const chunks = [];
  let current = "";
  let currentBytes = 0;
  let limit = 75;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    if (currentBytes + chBytes > limit && current.length > 0) {
      chunks.push(current);
      current = ch;
      currentBytes = chBytes;
      limit = 74; // 継続行は先頭に半角スペース1バイトを付与するため
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks.join(`${CRLF} `);
}

/**
 * 日付文字列("YYYY-MM-DD")と経過分から iCalendar ローカル日時 ("YYYYMMDDTHHMMSS") を生成する
 * minutes === 1440 (24:00) は翌日の 00:00:00 として正確に表現する
 */
export function formatIcsLocalDateTime(dateStr, minutes) {
  const { year, month, day } = parseDateStr(dateStr);
  if (minutes === 1440) {
    const next = new Date(year, month - 1, day + 1);
    const nextDate = formatDateStr(
      next.getFullYear(),
      next.getMonth() + 1,
      next.getDate()
    ).replace(/-/g, "");
    return `${nextDate}T000000`;
  }

  const yyyymmdd = dateStr.replace(/-/g, "");
  const h = String(Math.floor(minutes / 60)).padStart(2, "0");
  const m = String(minutes % 60).padStart(2, "0");
  return `${yyyymmdd}T${h}${m}00`;
}

/**
 * Date オブジェクトを UTC の DTSTAMP 形式 ("YYYYMMDDTHHMMSSZ") へ変換する
 */
export function formatUtcTimestamp(date = new Date()) {
  const y = String(date.getUTCFullYear()).padStart(4, "0");
  const mo = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const h = String(date.getUTCHours()).padStart(2, "0");
  const mi = String(date.getUTCMinutes()).padStart(2, "0");
  const s = String(date.getUTCSeconds()).padStart(2, "0");
  return `${y}${mo}${d}T${h}${mi}${s}Z`;
}

/**
 * 出力ファイル名（shifts_{YYYYMM}.ics）を返す
 */
export function getIcsFilename(yearMonth) {
  return `shifts_${yearMonth.replace(/-/g, "")}.ics`;
}

/**
 * RFC 5545 準拠の .ics コンテンツを生成する（UTF-8, CRLF 厳守, Asia/Tokyo VTIMEZONE付き）
 */
export function generateIcsContent(events, now = new Date()) {
  const dtStamp = formatUtcTimestamp(now);

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Shift Calendar Helper//JP",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VTIMEZONE",
    "TZID:Asia/Tokyo",
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0900",
    "TZOFFSETTO:+0900",
    "TZNAME:JST",
    "END:STANDARD",
    "END:VTIMEZONE",
  ];

  for (const ev of events) {
    const dtStart = formatIcsLocalDateTime(ev.date, ev.startMin);
    const dtEnd = formatIcsLocalDateTime(ev.date, ev.endMin);

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${ev.uid}`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;TZID=Asia/Tokyo:${dtStart}`);
    lines.push(`DTEND;TZID=Asia/Tokyo:${dtEnd}`);
    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);

    if (typeof ev.location === "string" && ev.location.trim() !== "") {
      lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    }

    lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`);
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");

  return `${lines.map(foldIcsLine).join(CRLF)}${CRLF}`;
}

/**
 * ブラウザ上で .ics ファイルをダウンロードさせる
 */
export function downloadIcsFile(events, yearMonth, now = new Date()) {
  const content = generateIcsContent(events, now);
  const filename = getIcsFilename(yearMonth);
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();

  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);

  return { filename, content };
}

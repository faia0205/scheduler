import { formatIcsLocalDateTime } from "./icsExporter.js";

const GCAL_BASE_URL = "https://calendar.google.com/calendar/render";

/**
 * 確定イベント1件から Googleカレンダー登録URL を生成する（セクション7.2準拠）
 */
export function buildGcalUrl(event) {
  const startStr = formatIcsLocalDateTime(event.date, event.startMin);
  const endStr = formatIcsLocalDateTime(event.date, event.endMin);

  const params = [
    "action=TEMPLATE",
    `text=${encodeURIComponent(event.title)}`,
    `dates=${startStr}/${endStr}`,
    "ctz=Asia/Tokyo",
    `details=${encodeURIComponent(event.description)}`,
  ];

  if (typeof event.location === "string" && event.location.trim() !== "") {
    params.push(`location=${encodeURIComponent(event.location)}`);
  }

  return `${GCAL_BASE_URL}?${params.join("&")}`;
}

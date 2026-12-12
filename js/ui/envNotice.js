/**
 * iOS（iPhone / iPad）かつ Safari 以外（LINE内ブラウザ、Chrome、X等）かを判定する
 */
export function isIosNonSafari(
  userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "",
  maxTouchPoints = typeof navigator !== "undefined" ? navigator.maxTouchPoints : 0
) {
  const isIos =
    /iPhone|iPad|iPod/i.test(userAgent) ||
    (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);

  if (!isIos) {
    return false;
  }

  const isKnownInAppOrOtherBrowser =
    /Line\/|CriOS|FxiOS|EdgiOS|OPiOS|Twitter|Instagram|FBAN|FBAV|YJApp|GSA\//i.test(
      userAgent
    );
  const hasSafariToken = /Safari\//i.test(userAgent);

  return isKnownInAppOrOtherBrowser || !hasSafariToken;
}

/**
 * テキストをクリップボードへコピーする（Clipboard API + フォールバック）
 */
export async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // フォールバックへ継続
    }
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/**
 * 画面上部のシステム警告バナー（Configエラー / 祝日年次未定義警告）を描画する
 */
export function renderTopBanners(
  container,
  { configErrors = [], missingHolidayYear = null }
) {
  container.innerHTML = "";

  if (configErrors.length > 0) {
    const banner = document.createElement("div");
    banner.className = "banner banner--error";
    banner.setAttribute("role", "alert");

    const title = document.createElement("p");
    title.className = "banner__title";
    title.textContent =
      "設定ファイル（js/config/shifts.js）にエラーがあるため出力機能をロックしました。";
    banner.appendChild(title);

    const list = document.createElement("ul");
    list.className = "banner__list";
    for (const err of configErrors) {
      const li = document.createElement("li");
      li.textContent = err;
      list.appendChild(li);
    }
    banner.appendChild(list);
    container.appendChild(banner);
  }

  if (missingHolidayYear !== null) {
    const banner = document.createElement("div");
    banner.className = "banner banner--warning";
    banner.setAttribute("role", "status");

    const text = document.createElement("p");
    text.className = "banner__text";
    text.textContent = `${missingHolidayYear}年の祝日データが未定義です。土日のみを休日として判定しています（js/config/holidays.js を更新してください）。`;
    banner.appendChild(text);
    container.appendChild(banner);
  }
}

/**
 * .ics タブ内の iOS 非Safari 警告バナーを生成する
 */
export function createIosNoticeElement(onCopyShareUrl) {
  const box = document.createElement("div");
  box.className = "ios-notice";
  box.setAttribute("role", "alert");

  const msg = document.createElement("p");
  msg.className = "ios-notice__text";
  msg.textContent = "iPhoneカレンダーへの一括登録はSafariで開く必要があります";
  box.appendChild(msg);

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn btn--secondary btn--sm";
  btn.textContent = "現在の入力を保持したURLをコピー";
  btn.addEventListener("click", onCopyShareUrl);
  box.appendChild(btn);

  return box;
}

/**
 * トースト通知コントローラを作成する
 */
export function createToastController(container) {
  let timerId = null;

  function show(message, type = "info", durationMs = 3600) {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }

    container.textContent = message;
    container.className = `toast toast--${type} is-visible`;

    timerId = setTimeout(() => {
      container.classList.remove("is-visible");
      timerId = null;
    }, durationMs);
  }

  return { show };
}

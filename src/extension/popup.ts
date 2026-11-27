import { extensionApi } from "./api";
import { BANDAI_HOST_PERMISSIONS } from "./hosts";
import { renderBuildInfo } from "./buildInfo";
import type { Translate } from "./i18n";
import { initPageI18n } from "./i18n/page";

// Catalogs load asynchronously from the packaged JSON files; until then `t`
// returns the key itself.
let t: Translate = (key) => key;

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing element: ${id}`);
  return found as T;
}

const startButton = element<HTMLButtonElement>("start");
const message = element<HTMLParagraphElement>("message");
const versionLine = element<HTMLParagraphElement>("version");

// Version, git sha and build date; written by renderBuildInfo at startup.
void renderBuildInfo(versionLine);

// Keep the button disabled until the catalogs are in, so the "Opening…" state
// below is never shown as a raw key.
startButton.disabled = true;
void (async () => {
  t = (await initPageI18n()).t;
  startButton.disabled = false;
})();

startButton.addEventListener("click", () => {
  const api = extensionApi();
  message.textContent = "";
  startButton.disabled = true;
  startButton.textContent = t("openingButton");

  const restore = () => {
    startButton.disabled = false;
    startButton.textContent = t("startButton");
  };

  // Firefox drops the user gesture as soon as the handler awaits, so the
  // permission request must be issued synchronously, before any await.
  let request: Promise<boolean>;
  try {
    request = api.permissions.request({
      origins: [...BANDAI_HOST_PERMISSIONS],
    });
  } catch {
    message.textContent = t("popupOpenFailed");
    restore();
    return;
  }

  request
    .then(async (granted) => {
      if (!granted) {
        message.textContent = t("popupNeedAccess");
        restore();
        return;
      }
      await api.tabs.create({ url: api.runtime.getURL("app.html?autostart=1") });
      // If the popup is kept open by the browser, leave it usable.
      restore();
      window.close();
    })
    .catch(() => {
      message.textContent = t("popupOpenFailed");
      restore();
    });
});

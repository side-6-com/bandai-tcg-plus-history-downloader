import { extensionApi } from "./api";
import { BANDAI_HOST_PERMISSIONS } from "./hosts";
import { renderBuildInfo } from "./buildInfo";
import type { Translate } from "./i18n";
import { initPageI18n } from "./i18n/page";

// Catalogs load asynchronously from the packaged JSON files; until then `t`
// returns the key itself. The handler reads `t` at click time, long after the
// catalogs are in.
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

void (async () => {
  t = (await initPageI18n()).t;
})();

startButton.addEventListener("click", () => {
  const api = extensionApi();
  // Firefox drops the user gesture as soon as the handler awaits, so the
  // permission request must be issued synchronously, before any await.
  const request = api.permissions.request({
    origins: [...BANDAI_HOST_PERMISSIONS],
  });
  startButton.disabled = true;

  request
    .then(async (granted) => {
      if (!granted) {
        message.textContent = t("popupNeedAccess");
        startButton.disabled = false;
        return;
      }
      await api.tabs.create({ url: api.runtime.getURL("app.html") });
      window.close();
    })
    .catch((error: unknown) => {
      message.textContent =
        error instanceof Error ? error.message : t("popupOpenFailed");
      startButton.disabled = false;
    });
});

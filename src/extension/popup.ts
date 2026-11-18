import { extensionApi } from "./api";
import { BANDAI_HOST_PERMISSIONS } from "./hosts";
import { initPageI18n } from "./i18n";

const { t } = initPageI18n();

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing element: ${id}`);
  return found as T;
}

const startButton = element<HTMLButtonElement>("start");
const message = element<HTMLParagraphElement>("message");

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

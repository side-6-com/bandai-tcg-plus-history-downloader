import { extensionApi } from "./api.js";
import { BANDAI_HOST_PERMISSIONS } from "./hosts.js";
/**
 * The toolbar button is the extension's only entry point: it asks for the two
 * Bandai origins (optional, so nothing is granted at install) and opens the
 * download page. The request is issued synchronously from the click because
 * Firefox drops the user gesture as soon as the handler awaits.
 *
 * A denied request opens nothing; the next click asks again. Opening the page
 * never starts a download: every run, including resuming a saved one, waits
 * for a button on the page.
 */
extensionApi().action.onClicked.addListener(() => {
    const api = extensionApi();
    let request;
    try {
        request = api.permissions.request({ origins: [...BANDAI_HOST_PERMISSIONS] });
    }
    catch {
        // If the request API is unavailable (or the gesture was lost), still open
        // the page when access was granted before; otherwise the next click retries.
        void api.permissions
            .contains({ origins: [...BANDAI_HOST_PERMISSIONS] })
            .then((granted) => {
            if (granted)
                return openDownloadPage();
        })
            .catch(() => { });
        return;
    }
    void request
        .then((granted) => {
        if (granted)
            return openDownloadPage();
    })
        .catch(() => { });
});
function openDownloadPage() {
    return extensionApi().tabs.create({
        url: extensionApi().runtime.getURL("app.html"),
    });
}

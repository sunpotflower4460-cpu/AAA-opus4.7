import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { readNativePreferredLanguages } from "./i18n/nativeLanguages";
import { isUiLocale, rememberUiLocale } from "./i18n/locales";
import { createUiPreferences, LANGUAGE_STORAGE_KEY } from "./lib/uiPreferences";
import { readDisplaySetting } from "./lib/displayStorage";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { initBrush } from "./lib/brushPreference";
import "./index.css";
import "./phase19.css";
import "./phase21.css";
import "./phase22.css";
import "./phase23.css";
import "./phase24.css";
import "./phase25.css";
import "./phase27.css";
import "./phase28.css";
import "./phase29.css";
import "./phase30.css";
import "./release.css";
import "./tsuzuri/surface.css";
import { resumeInterruptedErase } from "./tsuzuri/eraseMarker";
import { tsuzuriMessages } from "./tsuzuri/messages";

// 描画前に筆あとを反映し、字体の切り替わりでちらつかないようにする。
initBrush();

const root = document.getElementById("root");

if (!root) {
  throw new Error('Root element #root not found in index.html. Ensure the HTML template includes <div id="root"></div>.');
}

function start(container: HTMLElement) {
  const explicit = isUiLocale(readDisplaySetting(LANGUAGE_STORAGE_KEY).value);
  const nativeLanguages = readNativePreferredLanguages();
  const preferencesReady = (explicit ? Promise.resolve(null) : nativeLanguages).then((languages) => {
    const preferences = createUiPreferences(languages);
    if (explicit) void nativeLanguages.then(preferences.setNativeLanguages);
    rememberUiLocale(preferences.getSnapshot().locale);
    return preferences;
  });

  const root = ReactDOM.createRoot(container);
  async function open() {
    try {
      // Resolve the UI language while checking the erase marker. Render saved notes only when both are ready.
      const [preferences, eraseCompleted] = await Promise.all([preferencesReady, resumeInterruptedErase()]);
      let erased = eraseCompleted;
      try {
        erased = sessionStorage.getItem("zanshin.erased") === "1" || erased;
        sessionStorage.removeItem("zanshin.erased");
      } catch {
        // The data operation is complete even when session feedback is unavailable.
      }
      root.render(
        <React.StrictMode>
          <AppErrorBoundary>
            {erased && <p role="status" className="ts-erase-complete">{tsuzuriMessages[preferences.getSnapshot().locale].eraseDone}</p>}
            <App preferences={preferences} />
          </AppErrorBoundary>
        </React.StrictMode>,
      );
    } catch {
      const preferences = await preferencesReady;
      const copy = tsuzuriMessages[preferences.getSnapshot().locale];
      root.render(<main className="ts-inner"><p role="alert">{copy.erasePending}</p><button type="button" onClick={() => void open()}>{copy.retry}</button></main>);
    }
  }
  void open();
}

start(root);

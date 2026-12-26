import "@fontsource/ibm-plex-mono/300.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-sans/300.css";
import { createRoot } from "react-dom/client";
import { App, type Archive } from "./app/App";
import { ErrorScreen } from "./app/ErrorScreen";
import "./app/styles.css";
import { loadDatasets } from "./data";
import { normalizeDataset } from "./engine";
import { loadPack } from "./life/pack";
import "./life/life.css";

/** The home page holds a life; lunar.html, or `?dataset=<id>`, any other archive. */
async function loadArchive(): Promise<Archive> {
  const requested = new URLSearchParams(window.location.search).get("dataset");
  if (requested !== null || document.documentElement.dataset.archive === "dataset") {
    const { datasets, defaultId } = await loadDatasets();
    return { dataset: normalizeDataset(datasets[requested ?? defaultId] ?? datasets[defaultId]) };
  }
  const pack = await loadPack(import.meta.env.BASE_URL);
  if (!pack.sample) document.title = pack.name;
  return { pack };
}

const root = createRoot(document.getElementById("root")!);
root.render(
  <main className="error-screen" aria-busy="true">
    <h1>Temporal Slices</h1>
    {document.documentElement.lang.startsWith("zh") && <p>正在取出照片…</p>}
  </main>,
);
loadArchive().then(
  (archive) =>
    root.render(
      <ErrorScreen>
        <App archive={archive} />
      </ErrorScreen>,
    ),
  (error) => {
    console.error(error);
    root.render(
      <main className="error-screen" role="alert">
        <h1>Temporal Slices</h1>
        <p>照片没有加载出来，请检查网络后刷新页面。</p>
      </main>,
    );
  },
);

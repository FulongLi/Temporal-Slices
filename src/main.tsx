import "@fontsource/ibm-plex-mono/300.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-sans/300.css";
import { createRoot } from "react-dom/client";
import { App, type Archive } from "./app/App";
import { ErrorScreen } from "./app/ErrorScreen";
import "./app/styles.css";
import { loadDatasets } from "./data";
import { normalizeDataset } from "./engine";
import { createLifeArchive } from "./life/archive";
import { loadPack } from "./life/pack";
import "./life/life.css";

/** The home page holds a life; lunar.html, or `?dataset=<id>`, any other archive. */
async function loadArchive(): Promise<Archive> {
  const requested = new URLSearchParams(window.location.search).get("dataset");
  if (requested !== null || document.documentElement.dataset.archive === "dataset") {
    const { datasets, defaultId } = await loadDatasets();
    return { dataset: normalizeDataset(datasets[requested ?? defaultId] ?? datasets[defaultId]) };
  }
  const life = createLifeArchive(await loadPack(import.meta.env.BASE_URL));
  return { dataset: life.dataset, life };
}

const root = createRoot(document.getElementById("root")!);
root.render(
  <main className="error-screen" aria-busy="true">
    <h1>Temporal Slices</h1>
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

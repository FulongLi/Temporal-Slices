import { createRoot } from "react-dom/client";
import { ErrorScreen } from "../app/ErrorScreen";
import "../app/styles.css";
import { LifeApp } from "./LifeApp";
import "./life.css";
import { loadPack } from "./pack";

const root = createRoot(document.getElementById("root")!);
root.render(<p className="life-status">正在取出照片…</p>);
loadPack(import.meta.env.BASE_URL).then(
  (pack) =>
    root.render(
      <ErrorScreen>
        <LifeApp pack={pack} />
      </ErrorScreen>,
    ),
  (error) => {
    console.error(error);
    root.render(
      <p className="life-status" role="alert">
        照片没有加载出来，请检查网络后刷新页面。
      </p>,
    );
  },
);

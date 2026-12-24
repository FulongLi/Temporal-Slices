import { Component, type ReactNode } from "react";

/** three.js needs WebGL 2. Only checked once something has already failed. */
function supportsWebGL2() {
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

const MESSAGES = {
  en: {
    broken: "Something went wrong while opening the archive. Reloading the page may help.",
    webgl:
      "This archive is drawn with WebGL 2, which is not available here. Turn on hardware acceleration in your browser's settings, or try another browser or device.",
  },
  zh: {
    broken: "打开时出了点问题，刷新页面也许就好了。",
    webgl: "这里需要 WebGL 2 才能显示。请在浏览器设置里打开硬件加速，或换一个浏览器、换一台设备试试。",
  },
};

/** Shows a readable message instead of an empty page when the archive cannot be drawn. */
export class ErrorScreen extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null };

  static getDerivedStateFromError() {
    const problem = supportsWebGL2() ? "broken" : "webgl";
    return { message: MESSAGES[document.documentElement.lang.startsWith("zh") ? "zh" : "en"][problem] };
  }

  render() {
    if (this.state.message === null) return this.props.children;
    return (
      <main className="error-screen" role="alert">
        <h1>Temporal Slices</h1>
        <p>{this.state.message}</p>
      </main>
    );
  }
}

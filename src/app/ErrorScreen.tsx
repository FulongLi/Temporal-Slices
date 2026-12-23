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

/** Shows a readable message instead of an empty page when the archive cannot be drawn. */
export class ErrorScreen extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null };

  static getDerivedStateFromError() {
    return {
      message: supportsWebGL2()
        ? "Something went wrong while opening the archive. Reloading the page may help."
        : "This archive is drawn with WebGL 2, which is not available here. Turn on hardware acceleration in your browser's settings, or try another browser or device.",
    };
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

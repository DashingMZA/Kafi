import { Component, StrictMode, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/tokens.css";
import "./styles/app.css";
import { App } from "./App";
import { registerServiceWorker } from "./platform/register-sw";
import { AuthHandoff } from "./components/AuthHandoff";
import { appReturnUrl, isAppHandoff } from "./services/google-auth";

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[kafi] uncaught render error:", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        style={{
          minHeight: "100dvh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "12px",
          padding: "24px",
          textAlign: "center",
          background: "var(--bg-canvas, #14181b)",
          color: "var(--ink-primary, #e8ecef)",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <p style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
          Terjadi gangguan tampilan
        </p>
        <p style={{ margin: 0, fontSize: "13px", opacity: 0.75, maxWidth: "320px" }}>
          {this.state.error.message || "Aplikasi mengalami error tak terduga."}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            marginTop: "6px",
            padding: "10px 18px",
            borderRadius: "999px",
            border: "none",
            background: "#136f5a",
            color: "#fff",
            fontSize: "14px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Muat Ulang
        </button>
      </div>
    );
  }
}

/** A Google sign-in the Android app started lands here in the phone's browser; send it back. */
function appHandoffUrl(): string | null {
  try {
    const here = new URL(window.location.href);
    return isAppHandoff(here) ? appReturnUrl(here) : null;
  } catch {
    return null;
  }
}

const rootEl = document.getElementById("root");
if (rootEl) {
  const handoff = appHandoffUrl();
  createRoot(rootEl).render(
    <StrictMode>
      <AppErrorBoundary>
        {handoff ? <AuthHandoff appUrl={handoff} /> : <App />}
      </AppErrorBoundary>
    </StrictMode>,
  );
}

void registerServiceWorker();

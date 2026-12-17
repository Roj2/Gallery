import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { DialogHost } from "./ui/dialogs";
import "./index.css";
import { watchScrollbars } from "./ui/scrollbar";
import { installAndroidBack } from "./platform/back";
import { installInsets } from "./platform/insets";

function start() {
  installInsets();
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App />
      <DialogHost />
    </React.StrictMode>
  );
  watchScrollbars();
  installAndroidBack();
}

if (import.meta.env.DEV && !("__TAURI_INTERNALS__" in window)) {
  import("./dev/browserPreview").then(start);
} else {
  start();
}

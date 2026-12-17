import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { DialogHost } from "./dialogs";
import "./index.css";
import { watchScrollbars } from "./scrollbar";
import { installAndroidBack } from "./back";
import { installInsets } from "./insets";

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

import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { watchScrollbars } from "./scrollbar";
import { installAndroidBack } from "./back";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

watchScrollbars();
installAndroidBack();

import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/fonts.css";
import App from "./App";
import { preloadSavedData } from "./data/db";
import "./styles/app.css";
import "./styles/responsive.css";
import "./styles/refinement.css";
import "./styles/theme.css";
import "./styles/evolution.css";
import "./styles/performance.css";
import "./styles/identity.css";
import "./styles/insights.css";

preloadSavedData();
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

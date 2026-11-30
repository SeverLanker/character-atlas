import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { applyReduceMotion, readReduceMotion } from "./motion";
import "./styles/tokens.css";
import "./styles.css";
import "./styles/identity-cards.css";
import "./styles/reading-aids.css";
import "./styles/floating-card.css";
import "./styles/body-diagram.css";
import "./styles/graph.css";
import "./styles/visual-refresh.css";
import "./styles/batch.css";
import "./styles/catalog-filters.css";
import "./styles/themes.css";
import "./styles/themes/night.css";
import "./styles/themes/xuan.css";
import "./styles/themes/bureau.css";
import "./styles/markdown-export.css";
import "./styles/identity-detail.css";
import "./styles/documents.css";
import "./styles/doc-motion.css";
import "./styles/document-focus.css";
import "./styles/document-designs.css";
applyReduceMotion(readReduceMotion());
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

import "./styles/library-picker.css";
import "./styles/display-polish.css";
import "./styles/document-polish.css";
import "./styles/reading-cards.css";
import "./styles/body-study.css";
import "./styles/body-artwork.css";
import "./styles/body-silhouette.css";
import "./styles/art-polish.css";
import "./styles/atlas-redesign.css";
import "./styles/knockout-card.css";
import "./styles/document-optical.css";

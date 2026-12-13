// ------------------------------ MAIN ---------------------------------
// React entry point. Renders App into #root (Vite default).
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css"; // Global CSS
import "./styles/darkTheme.css"; // dark mode: its own fixed design (loaded last)
import { applyCoverColor, readCachedCoverColor } from "./utils/coverStyles";
import { applyTableWood, readCachedTableWood } from "./utils/tableWoodStyles";
import { initFloatingScrollbars } from "./utils/floatingScrollbars";
import { initInkOutlines } from "./utils/inkOutlines";
import { initTooltips } from "./utils/tooltips";
import { initSpiralHoles } from "./utils/spiralHoles";

// Fallback for the inline script in index.html: re-apply this device's last
// cover colour and table wood before React renders.
applyCoverColor(readCachedCoverColor(), { persist: false });
applyTableWood(readCachedTableWood(), { persist: false });

// Leather ribbon scrollbars that float over content (styles/scrollbar.css).
initFloatingScrollbars();

// Fountain-pen outlines on design-system fields (styles/design-system/fields.css).
initInkOutlines();

// The project tooltip on every [data-tooltip] (styles/design-system/tooltip.css).
initTooltips();

// Spiral notebook pages draw only whole punched holes (utils/spiralHoles.ts).
initSpiralHoles();

const el = document.getElementById("root")!;
const root = createRoot(el);
root.render(
  <React.StrictMode>
    <App/>
  </React.StrictMode>
);


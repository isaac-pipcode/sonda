import React from "react";
import { createRoot } from "react-dom/client";
// fontes servidas pelo próprio site (sem Google Fonts): Archivo com eixos de peso e largura, Plex Mono para chaves
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
// componente canônico, na raiz do repositório (não duplicado).
import SondaApp from "../../SondaApp.jsx";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <SondaApp />
  </React.StrictMode>
);

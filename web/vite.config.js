import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// O app consome os componentes canônicos da raiz do repositório (SondaApp.jsx,
// sonda_api_client.js) — sem duplicá-los. A API real é apontada por VITE_SONDA_API.

// og:image precisa de endereço absoluto: na Vercel vem do domínio de produção do projeto;
// fora dela, usa SONDA_SITE ou cai no caminho relativo.
const site = process.env.SONDA_SITE
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");

export default defineConfig({
  plugins: [react(), { name: "sonda-site", transformIndexHtml: (html) => html.replaceAll("__SITE__", site) }],
  server: {
    // permite importar arquivos fora de web/ no dev server
    fs: { allow: [".."] },
  },
});

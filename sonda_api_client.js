/*
  SONDA — cliente JS mínimo para apontar o SondaApp.jsx à API real.

  Toda resposta da API vem embrulhada num envelope { dados, proveniencia,
  avisos, servido_em }. Este cliente NUNCA descarta a proveniência: devolve o
  envelope inteiro, para que a interface possa exibi-la a um clique (porosidade
  2). Descartar `proveniencia` seria um antipadrão.
*/

// Em produção a API é servida no MESMO domínio (função Python da Vercel em /api):
// BASE vazio = caminho relativo. Em desenvolvimento, o padrão é o uvicorn local.
// VITE_SONDA_API, se definida, prevalece nos dois casos (ex.: backend em outro domínio).
// (acesso literal a import.meta.env.X: é o que o Vite substitui no build.)
const BASE = import.meta.env.VITE_SONDA_API ?? (import.meta.env.DEV ? "http://localhost:8000" : "");

async function get(rota) {
  const r = await fetch(`${BASE}${rota}`);
  if (!r.ok) throw new Error(`SONDA ${rota} → HTTP ${r.status}`);
  return r.json(); // envelope completo: { dados, proveniencia, avisos, servido_em }
}

async function post(rota, corpo) {
  const r = await fetch(`${BASE}${rota}`, {
    method: "POST",
    headers: corpo ? { "Content-Type": "application/json" } : {},
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (!r.ok) throw new Error(`SONDA ${rota} → HTTP ${r.status}`);
  return r.json();
}

// monta a query string de um recorte (ignora vazios)
function qs(obj) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj || {})) if (v !== undefined && v !== null && v !== "" && v !== false) p.set(k, String(v));
  const t = p.toString();
  return t ? `?${t}` : "";
}

export const SondaAPI = {
  // ── mesa de recorte ──
  mesa: () => get("/api/mesa"),
  // params: { entidade, uf, ano_de, ano_ate, tipo, fomento, chamada, lig, nivel, municipio, comfsa, q, ordem, desc, pagina, grupo, medida }
  recorte: (params) => get(`/api/recorte${qs(params)}`),
  urlRecorteCSV: (params) => `${BASE}/api/recorte.csv${qs(params)}`,
  recorteCSV: async (params) => {
    const r = await fetch(`${BASE}/api/recorte.csv${qs(params)}`);
    if (!r.ok) throw new Error(`SONDA /api/recorte.csv → HTTP ${r.status}`);
    return r.text();
  },
  ficha: (entidade, id) => get(`/api/ficha/${entidade}/${encodeURIComponent(id)}`),
  busca: (q) => get(`/api/busca${qs({ q })}`),
  // retorno ao FSA por obra (LAI 01481.000708/2026-13) e a leitura da hipótese custo × público
  retorno: () => get("/api/retorno"),
  // correlações de postos entre FSA liberado, público e retorno (simples, parciais, por ano, por variante)
  correlacoes: () => get("/api/retorno/correlacoes"),
  // séries anuais de bases diferentes alinhadas pelo ano (receita do FSA, contratos, retorno, público)
  cruzarSeries: () => get("/api/cruzar/series"),
  salvarRecorte: (receita) => post("/api/recortes", receita),
  recorteSalvo: (id) => get(`/api/recortes/${encodeURIComponent(id)}`),
  pedidos: () => get("/api/pedidos"),
  pedir: (pedido) => post("/api/pedidos", pedido),
  apoiar: (id) => post(`/api/pedidos/${encodeURIComponent(id)}/apoio`),

  catalogo: () => get("/api/catalogo"),
  territorio: ({ moeda = "real" } = {}) => get(`/api/territorio?moeda=${moeda}`),
  funil: () => get("/api/ligacoes/funil"),
  // uma linha por obra: bilheteria, FSA e valor captado (incentivo fiscal)
  obras: () => get("/api/obras"),
  // receitas do FSA por fonte e ano, ao lado do contratado
  fundo: () => get("/api/fundo"),
  // séries anuais (FSA + RIDAB), cada uma na sua unidade; moeda: "real" | "nominal"
  series: ({ de = 2009, ate = 2026, moeda = "real" } = {}) =>
    get(`/api/series?de=${de}&ate=${ate}&moeda=${moeda}`),
  snapshots: () => get("/api/snapshots"),
  raw: (base, { entidade, limite = 50, pagina = 1 } = {}) =>
    get(`/api/raw/${base}?limite=${limite}&pagina=${pagina}` + (entidade ? `&entidade=${encodeURIComponent(entidade)}` : "")),
  // endereço direto dos registros brutos de uma base (para download)
  urlRaw: (base, limite = 500) => `${BASE}/api/raw/${base}?limite=${limite}`,
  cruzamentos: () => get("/api/cruzamentos"),
  cruzamento: (id) => get(`/api/cruzamentos/${id}`),
  executar: (id) => post(`/api/cruzamentos/${id}/executar`),
  criar: (receita) => post("/api/cruzamentos", receita),
  bifurcar: (id, receita) => post(`/api/cruzamentos/${id}/fork`, receita),
  // rede de caminhos (percurso multi-salto)
  percursos: () => get("/api/percursos"),
  percurso: (id) => get(`/api/percursos/${id}`),
  percursoUltima: (id) => get(`/api/percursos/${id}/ultima`),
  executarPercurso: (id) => post(`/api/percursos/${id}/executar`),
};

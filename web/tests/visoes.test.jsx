// @vitest-environment jsdom
// Teste de fumaça: cada visão abre sem derrubar o app, também quando a API falha
// ou devolve listas vazias, e a visão ativa acompanha o hash da URL.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, act, waitFor } from "@testing-library/react";
import SondaApp from "../../SondaApp.jsx";
import MARCOS from "../../data/marcos_legais.json";

const IDS = ["inicio/sonda", "explorar/mesa", "analises/investimento", "analises/retorno", "analises/correlacoes", "analises/obras", "analises/fundo", "analises/territorio",
  "analises/telas", "cruzar/series", "cruzar/chaves", "bases/catalogo", "pedidos/fila", "marcos/cronologia", "marcos/relacoes", "sobre/agregadora"];
const envelope = (dados) => ({ ok: true, status: 200, json: async () => ({ dados, proveniencia: [], avisos: [], servido_em: "" }) });

beforeEach(() => { window.scrollTo = () => {}; window.location.hash = ""; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe.each([
  ["API fora do ar", () => ({ ok: false, status: 500, json: async () => ({}) })],
  ["API sem dados (null)", () => envelope(null)],
])("%s", (_, resposta) => {
  it.each(IDS)("a visão %s abre sem falha de renderização", async (id) => {
    vi.stubGlobal("fetch", vi.fn(async () => resposta()));
    window.location.hash = `/${id}`;
    render(<SondaApp />);
    await waitFor(() => expect(document.querySelector("[aria-current=page]")).not.toBeNull());
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(screen.queryByText(/esta visão falhou/)).toBeNull();
  });
});

describe("rotas por hash", () => {
  it("hash desconhecido cai na tela inicial", () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope([])));
    window.location.hash = "/inexistente";
    render(<SondaApp />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/audiovisual brasileiro/);
    expect(document.querySelector("nav [aria-current=page]")).toBeNull();
  });

  it("endereços antigos continuam valendo", () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope([])));
    window.location.hash = "/pesquisas/obras";
    render(<SondaApp />);
    expect(document.querySelector("nav [aria-current=page]").textContent).toBe("Análises");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Desempenho das obras/);
  });

  it("clicar na navegação grava o hash, e mudar o hash troca a visão", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope([])));
    render(<SondaApp />);
    const grupo = screen.getByRole("button", { name: /Base de Dados/ });
    await act(async () => { grupo.click(); });
    expect(window.location.hash).not.toMatch(/dados/);             // o grupo só abre o submenu
    const itens = screen.getAllByRole("menuitem").map((b) => b.textContent);
    expect(itens).toEqual(["Catálogo de bases", "Cruzar bases", "Pedidos de base"]);
    await act(async () => { screen.getByRole("menuitem", { name: "Cruzar bases" }).click(); });
    expect(window.location.hash).toBe("#/cruzar/series");
    await act(async () => { window.location.hash = "/bases/catalogo"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
    expect(screen.getByRole("button", { name: /Base de Dados/ }).getAttribute("aria-current")).toBe("page");
  });
});

// ——— mesa de recorte: a tela lê o envelope da API e encaminha os elos ausentes à fila ———
const RECORTE = {
  entidade: "obras", titulo: "770 obras com fomento do FSA", base: "Obras lançadas em sala (ANCINE conj. 28)", filtros: { fomento: "fsa" },
  ordem: "fsa_contratado", desc: true, id: "cpb", total: 1, pagina: 1, por_pagina: 50, paginas: 1, versao_base: "47e8d9",
  cifras: [{ valor: 770, rotulo: "obras", formato: "n" }, { valor: 1.12e9, rotulo: "FSA contratado", formato: "reais" }],
  faixas: [
    { base: "Contratos do FSA", descricao: "conj. 22", chave: "CPB", estado: "factual", n: 770, pct: 100 },
    { base: "Público por município e ano", descricao: "RIDAB", chave: "CPB", estado: "fora" },
    { base: "Retorno ao FSA por obra", descricao: "só o total anual", chave: "CPB", estado: "ausente", pedido: "retorno" },
  ],
  colunas: [{ chave: "titulo", rotulo: "Obra" }, { chave: "fsa_contratado", rotulo: "FSA contratado (R$)" }, { chave: "razao", rotulo: "Renda ÷ FSA" }],
  linhas: [{ cpb: "B1", titulo: "FILME UM", fsa_contratado: 7.5e6, razao: null }],
  grafico: { grupo: "regime", medida: "razao", rotulo: "Renda ÷ FSA (agregada)", grupos: ["regime"], medidas: { razao: "Renda ÷ FSA (agregada)" }, barras: [], cortado: false },
  ressalvas: ["Renda bruta não é retorno ao FSA."],
};

describe("mesa de recorte", () => {
  it("mostra título, cifras, faixas nos três estados e a tabela", async () => {
    const fetch = vi.fn(async (url) => envelope(String(url).includes("/api/recorte") ? RECORTE : null));
    vi.stubGlobal("fetch", fetch);
    window.location.hash = "/explorar";
    render(<SondaApp />);
    expect(await screen.findByRole("heading", { level: 1, name: "770 obras com fomento do FSA" })).toBeTruthy();
    expect(screen.getByText("R$ 1.120 mi")).toBeTruthy();
    expect(screen.getByText("100% · 770")).toBeTruthy();
    expect(screen.getByText("Na Sonda, ainda fora da mesa")).toBeTruthy();
    expect(screen.getByText("FILME UM")).toBeTruthy();
    expect(screen.getByText("R$ 7,5 mi")).toBeTruthy();
    // a mesa abre pelas obras lançadas em sala, sem filtro de fomento, ordenadas pelo público
    const url = String(fetch.mock.calls.find((c) => String(c[0]).includes("/api/recorte"))[0]);
    expect(url).toMatch(/entidade=obras/);
    expect(url).not.toMatch(/fomento=/);
    expect(url).toMatch(/medida=publico/);
  });

  it("‘Pedir esta base’ leva à fila com o pedido em destaque", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url) => envelope(String(url).includes("/api/recorte") ? RECORTE : null)));
    window.location.hash = "/explorar";
    render(<SondaApp />);
    const botao = await screen.findByRole("button", { name: "Pedir esta base" });
    await act(async () => { botao.click(); });
    expect(window.location.hash).toBe("#/pedidos/fila?pedido=retorno");
  });

  it("endereços antigos de indicadores vão para as pesquisas", () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope([])));
    window.location.hash = "/indicadores/fundo";
    render(<SondaApp />);
    expect(document.querySelector("nav [aria-current=page]").textContent).toBe("Análises");
  });
});

// ——— retorno ao FSA por filme (LAI): a pergunta, a busca e a comparação ———
const q = (n, taxa_agregada, taxa_mediana) => ({ n, fsa_liberado: 1e6 * n, retorno_fsa: taxa_agregada * 1e6 * n, taxa_agregada, taxa_mediana });
const ANALISE = {
  n: 8, mediana_fsa_liberado: 1.3e6, mediana_publico: 2700, cortes_fsa_liberado: [5e5, 1.3e6, 3e6], cortes_publico: [800, 2700, 20000],
  spearman_taxa_x_investimento: 0.06, spearman_taxa_x_publico: 0.42, spearman_taxa_x_publico_por_real: 0.45,
  total: q(8, 0.08, 0.03),
  quadrantes: { liberado_acima_publico_acima: q(2, 0.105, 0.05), liberado_acima_publico_ate: q(2, 0.05, 0.02), liberado_ate_publico_acima: q(2, 0.098, 0.063), liberado_ate_publico_ate: q(2, 0.034, 0.015) },
  matriz_investimento_x_publico: [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => ({ ...q(1, 0.05, 0.01 * (j + 1)), q_inv: i + 1, q_pub: j + 1 }))),
};
const OBRA = (cpb, obra, fsa_liberado, publico, taxa) => ({ cpb, obra, ano_lancamento: 2018, fsa_liberado, publico, renda: publico * 15, retorno_fsa: taxa * fsa_liberado,
  taxa_retorno: taxa, retorno_por_espectador: (taxa * fsa_liberado) / publico, retorno_sobre_renda: 0.2, n_contratos_retorno: 1, n_contratos_fsa: 1, confianca_min: 1, investimento_incompleto: 0, no_teste: true });
const RETORNO = {
  obras: [OBRA("B1", "FILME GRANDE", 8e6, 900000, 0.2), OBRA("B2", "FILME PEQUENO", 4e5, 900, 0.01), OBRA("B3", "OUTRO FILME", 2e6, 5000, 0.05)],
  hipotese: { universo: { obras_com_retorno_informado: 3, obras_no_teste: 3 }, principal: ANALISE, so_vinculo_confirmado: ANALISE, com_investimento_incompleto: ANALISE,
    sensibilidade_ausentes_zero: ANALISE, por_ano: [{ ano: 2018, ...q(3, 0.08, 0.05), spearman_taxa_x_investimento: 0.1, spearman_taxa_x_publico: 0.5 }], ressalvas: ["Só retornos positivos."] },
};

describe("retorno ao FSA por filme", () => {
  it("responde à pergunta, busca e compara filmes, e guarda a seleção no endereço", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url) => envelope(String(url).includes("/api/retorno") ? RETORNO : null)));
    window.location.hash = "/analises/retorno";
    render(<SondaApp />);
    expect(await screen.findByRole("heading", { level: 1, name: /Retorno ao FSA por obra/ })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: /3,1 vezes/ })).toBeTruthy();
    const busca = screen.getByRole("searchbox", { name: /Buscar filme/ });
    await act(async () => { busca.focus(); });
    const { fireEvent } = await import("@testing-library/react");
    fireEvent.change(busca, { target: { value: "grande" } });
    const resultados = screen.getByRole("list", { name: "Resultados da busca" });
    await act(async () => { resultados.querySelector("button").click(); });
    expect(window.location.hash).toBe("#/analises/retorno?c=B1");
    expect(screen.getByRole("table", { name: /Comparação/ }).textContent).toMatch(/FSA liberado acima de/);
  });
});

// ——— correlações do retorno ———
const C = (r) => ({ n: 40, r, de: r - 0.1, ate: r + 0.1 });
const COEF = { n: 40, taxa_fsa: C(-0.12), taxa_publico: C(0.36), taxa_fsa_mantido_publico: C(-0.32), taxa_publico_mantido_fsa: C(0.46), taxa_fsa_mantidos_publico_ano: C(-0.27), taxa_publico_mantidos_fsa_ano: C(0.38) };
const MED = ["fsa_liberado", "max_salas", "publico", "renda", "retorno_fsa", "taxa_retorno"];
const POS = (a) => Object.fromEntries(MED.map((m) => [m, a]));
const CORRELACOES = {
  universo: { n: 3, ano_de: 2016, ano_ate: 2023, ausentes: 2 },
  obras: [["B1700085300000", "ARÁBIA", 184000, 11565, 0.343], ["B1700611000000", "OS FAROFEIROS", 3092000, 2596209, 0.004], ["B3", "OUTRO", 1e6, 900, 0.05]]
    .map(([cpb, obra, fsa_liberado, publico, taxa_retorno]) => ({ cpb, obra, ano_lancamento: 2018, fsa_liberado, publico, renda: publico * 14, retorno_fsa: fsa_liberado * taxa_retorno, taxa_retorno, max_salas: 10 })),
  matriz: MED.flatMap((x, i) => MED.slice(i + 1).map((y) => ({ x, y, ...C(0.3) }))),
  retorno_absoluto: { fsa_mantido_publico: C(0.29), publico_mantido_fsa: C(0.47) },
  variantes: { principal: COEF, ausentes_zero: COEF, lancadas_2016_2019: COEF, lancadas_2020_2023: COEF, publico_listagem: COEF, so_vinculo_confirmado: COEF },
  por_ano: [{ ano: 2018, ...COEF, pares: 200, taxa_maior: 113, parte: 0.565 }], pares_mesmo_ano: { pares: 200, taxa_maior: 91, parte: 0.455 },
  caso: { ano: 2018, n: 76, obras: [{ cpb: "B1700085300000", posicoes: POS(4) }, { cpb: "B1700611000000", posicoes: POS(68) }] }, ressalvas: ["R."],
};

describe("correlações do retorno ao FSA", () => {
  it("mostra a matriz, troca a dispersão pela célula escolhida e apresenta o caso", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url) => envelope(String(url).includes("/api/retorno/correlacoes") ? CORRELACOES : null)));
    window.location.hash = "/analises/correlacoes";
    render(<SondaApp />);
    expect(await screen.findByRole("heading", { level: 2, name: /passa de −0,12 para −0,32/ })).toBeTruthy();
    expect(screen.getByRole("img", { name: /Dispersão de 3 obras: Público em salas .* Taxa de retorno/ })).toBeTruthy();
    await act(async () => { screen.getByRole("button", { name: /^Retorno ao FSA e FSA liberado/ }).click(); });
    expect(screen.getByRole("img", { name: /Dispersão de 3 obras: FSA liberado .* Retorno ao FSA/ })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: /Arábia e Os Farofeiros: taxas de 34,3% e 0,4%/ })).toBeTruthy();
    expect(screen.getByText(/deve ser lido como indício, não como achado/)).toBeTruthy();
    const variantes = [...screen.getByRole("table", { name: /cada variante/ }).querySelectorAll("tbody th")].map((t) => t.textContent);
    expect(variantes).toEqual([...variantes].sort((a, b) => a.localeCompare(b, "pt-BR")));
  });
});

describe("início e logo", () => {
  it("o logo leva à página inicial e o botão leva à mesa", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope(null)));
    window.location.hash = "/bases/catalogo";
    render(<SondaApp />);
    await act(async () => { screen.getByRole("link", { name: /página inicial/ }).click(); });
    expect(window.location.hash).toBe("#/inicio/sonda");
    await act(async () => { window.dispatchEvent(new HashChangeEvent("hashchange")); });
    await act(async () => { screen.getByRole("button", { name: /Comece a explorar/ }).click(); });
    expect(window.location.hash).toBe("#/explorar/mesa");
  });
});

describe("séries cruzadas", () => {
  it("mostra uma série por gráfico e a razão entre duas", async () => {
    const dados = {
      anos: [2019, 2020], razoes: [{ num: "retorno_obras", den: "receita_total", leitura: "Parte da receita." }], ressalvas: ["R."],
      variaveis: [
        { id: "receita_total", rotulo: "Receita bruta do FSA", unidade: "R$ mi", base: "Relatórios", ano: "ano da receita", nota: "", cobertura: [2019, 2020] },
        { id: "retorno_obras", rotulo: "Retorno das obras (investimentos)", unidade: "R$ mi", base: "Relatórios", ano: "ano da receita", nota: "", cobertura: [2019, 2020] },
      ],
      linhas: [{ ano: 2019, receita_total: 1000, retorno_obras: 20 }, { ano: 2020, receita_total: 500, retorno_obras: null }],
    };
    vi.stubGlobal("fetch", vi.fn(async (url) => envelope(String(url).includes("/api/cruzar/series") ? dados : null)));
    window.location.hash = "/cruzar/series";
    render(<SondaApp />);
    expect(await screen.findByRole("heading", { level: 1, name: "Séries cruzadas" })).toBeTruthy();
    expect(screen.getAllByText(/Receita bruta do FSA/).length).toBeGreaterThan(1);
    const tabela = screen.getAllByRole("table").at(-1);
    expect(tabela.textContent).toMatch(/2,0%/);
  });
});

describe("menu principal", () => {
  it("segue a ordem Explorar, Análises, Base de Dados, Marcos legais, Sobre", () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope(null)));
    render(<SondaApp />);
    const nav = document.querySelector("nav[aria-label=Principal]");
    expect([...nav.querySelectorAll(":scope > button, :scope > div > button")].map((b) => b.textContent.replace("▾", "").trim()))
      .toEqual(["Explorar", "Análises", "Base de Dados", "Marcos legais", "Sobre"]);
  });

  it("a página Sobre nomeia quem desenvolve a agregadora", () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope(null)));
    window.location.hash = "/sobre";
    render(<SondaApp />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sobre a agregadora");
    expect(document.body.textContent).toMatch(/Isaac Pipano e Lia Bahia/);
  });
});

describe("marcos legais", () => {
  const abrir = (q = "") => { window.location.hash = `/marcos/cronologia${q}`; render(<SondaApp />); };

  it("todo marco da cronologia dá acesso a uma fonte oficial", () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope(null)));
    abrir();
    const itens = [...document.querySelectorAll("article.marco")];
    expect(itens.length).toBe(MARCOS.marcos.length);
    itens.forEach((el) => expect(el.querySelector("a[href^=http]")).not.toBeNull());
  });

  it("busca pelo número da norma, com ou sem ponto", () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope(null)));
    abrir();
    for (const q of ["12.485", "12485"]) {
      fireEvent.change(screen.getByRole("searchbox", { name: /número da norma/ }), { target: { value: q } });
      expect([...document.querySelectorAll("article.marco")].map((e) => e.id)).toEqual(["marco-seac", "marco-cotas-2024"]); // a Lei 14.815 altera a 12.485
    }
  });

  it("a leitura do ano informa os órgãos existentes", () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope(null)));
    abrir();
    fireEvent.change(screen.getByRole("slider", { name: "Ano da leitura" }), { target: { value: "1980" } });
    expect(document.querySelector("[aria-live=polite]").textContent).toMatch(/em 1980: Conselho Nacional de Cinema \(Concine\) e Embrafilme\./);
  });

  it("abre o texto da norma, com os trechos riscados, e volta ao marco", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ portal: "planalto", fonte: "https://www.planalto.gov.br/x", obtido_em: "2026-12-22", paragrafos: [["Art. 1º Fica ", { r: "revogado" }]] }) })));
    abrir("?norma=lei-8685-1993&marco=lei-audiovisual");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Lei nº 8.685, de 20 de julho de 1993");
    expect((await screen.findByText("revogado")).tagName).toBe("S");
    await act(async () => { screen.getByRole("button", { name: "Voltar à linha do tempo" }).click(); });
    expect(window.location.hash).toBe("#/marcos/cronologia?marco=lei-audiovisual");
  });

  it("se o texto não abre, encaminha à fonte oficial", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404 })));
    abrir("?norma=lei-8685-1993");
    expect((await screen.findByRole("alert")).textContent).toMatch(/fonte oficial/);
  });

  it("nas relações, escolher uma norma mostra o que ela altera, com o trecho", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope(null)));
    window.location.hash = "/marcos/relacoes";
    // o jsdom emite o hashchange com atraso; se chegasse depois do clique, a tela seria remontada
    await new Promise((r) => { window.addEventListener("hashchange", r, { once: true }); });
    render(<SondaApp />);
    const painel = screen.getByRole("complementary", { name: "Norma escolhida" });
    expect(painel.textContent).toMatch(/Medida Provisória nº 2\.228-1.*Alterada ou revogada por/);
    await act(async () => { screen.getByRole("button", { name: /2024\s*Lei nº 14\.815/ }).click(); });
    expect(painel.textContent).toMatch(/Altera ou revoga.*2\.228-1.*12\.485.*31 de dezembro de 2038/);
    expect(window.location.hash).toBe("#/marcos/relacoes?ver=lei-14815-2024");
    fireEvent.click(screen.getByRole("checkbox", { name: /Altera ou revoga/ }));
    expect(painel.textContent).toMatch(/Sem relação exibida/);
  });
});

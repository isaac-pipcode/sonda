// @vitest-environment jsdom
// Teste de fumaça: cada visão abre sem derrubar o app, também quando a API falha
// ou devolve listas vazias, e a visão ativa acompanha o hash da URL.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, act, waitFor } from "@testing-library/react";
import SondaApp from "../../SondaApp.jsx";

const IDS = ["inicio/sonda", "explorar/mesa", "analises/investimento", "analises/retorno", "analises/obras", "analises/fundo", "analises/territorio",
  "analises/telas", "cruzar/series", "cruzar/chaves", "bases/catalogo", "pedidos/fila", "sobre/agregadora"];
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
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Fundo Setorial do Audiovisual/);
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
    // a partida "retorno" pede obras com FSA, ordenadas pelo contratado
    const url = String(fetch.mock.calls.find((c) => String(c[0]).includes("/api/recorte"))[0]);
    expect(url).toMatch(/entidade=obras/);
    expect(url).toMatch(/fomento=fsa/);
    expect(url).toMatch(/retorno=com/);
    expect(url).toMatch(/medida=taxa_retorno/);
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
  quadrantes: { caro_e_grande_publico: q(2, 0.105, 0.05), caro_e_pequeno_publico: q(2, 0.05, 0.02), barato_e_grande_publico: q(2, 0.098, 0.063), barato_e_pequeno_publico: q(2, 0.034, 0.015) },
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
    expect(screen.getByRole("table", { name: /Comparação/ }).textContent).toMatch(/caro, muito público/);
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
  it("segue a ordem Explorar, Análises, Base de Dados, Sobre", () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope(null)));
    render(<SondaApp />);
    const nav = document.querySelector("nav[aria-label=Principal]");
    expect([...nav.querySelectorAll(":scope > button, :scope > div > button")].map((b) => b.textContent.replace("▾", "").trim()))
      .toEqual(["Explorar", "Análises", "Base de Dados", "Sobre"]);
  });

  it("a página Sobre nomeia quem desenvolve a agregadora", () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope(null)));
    window.location.hash = "/sobre";
    render(<SondaApp />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sobre a agregadora");
    expect(document.body.textContent).toMatch(/Isaac Pipano e Lia Bahia/);
  });
});

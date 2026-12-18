// @vitest-environment jsdom
// Teste de fumaça: cada visão abre sem derrubar o app, também quando a API falha
// ou devolve listas vazias, e a visão ativa acompanha o hash da URL.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, act, waitFor } from "@testing-library/react";
import SondaApp from "../../SondaApp.jsx";

const IDS = ["explorar/mesa", "leituras/investimento", "leituras/obras", "leituras/fundo", "leituras/territorio", "leituras/telas", "cruzar/cruzamentos",
  "cruzar/encadear", "cruzar/historico", "cruzar/chaves", "bases/catalogo", "pedidos/fila"];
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
    expect(document.querySelector("nav [aria-current=page]").textContent).toBe("Explorar");
  });

  it("endereços antigos continuam valendo", () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope([])));
    window.location.hash = "/trajetoria";
    render(<SondaApp />);
    expect(document.querySelector("nav [aria-current=page]").textContent).toBe("Cruzar bases");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Histórico/);
  });

  it("clicar na navegação grava o hash, e mudar o hash troca a visão", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope([])));
    render(<SondaApp />);
    await act(async () => { screen.getByRole("button", { name: "Cruzar bases" }).click(); });
    expect(window.location.hash).toBe("#/cruzar/cruzamentos");
    await act(async () => { window.location.hash = "/bases/catalogo"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
    expect(document.querySelector("nav [aria-current=page]").textContent).toBe("Bases");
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
    expect(url).toMatch(/ordem=fsa_contratado/);
  });

  it("‘Pedir esta base’ leva à fila com o pedido em destaque", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url) => envelope(String(url).includes("/api/recorte") ? RECORTE : null)));
    window.location.hash = "/explorar";
    render(<SondaApp />);
    const botao = await screen.findByRole("button", { name: "Pedir esta base" });
    await act(async () => { botao.click(); });
    expect(window.location.hash).toBe("#/pedidos/fila?pedido=retorno");
  });

  it("endereços antigos de indicadores vão para as leituras prontas", () => {
    vi.stubGlobal("fetch", vi.fn(async () => envelope([])));
    window.location.hash = "/indicadores/fundo";
    render(<SondaApp />);
    expect(document.querySelector("nav [aria-current=page]").textContent).toBe("Leituras prontas");
  });
});

import React, { Component, useState, useEffect, useCallback, useRef } from "react";
import { SondaAPI } from "./sonda_api_client";
import { BuscaGlobal, CSS_MESA, Explorar, Gaveta, Pedidos } from "./SondaMesa.jsx";
import { RetornoPorFilme } from "./SondaRetorno.jsx";
import { CorrelacoesRetorno } from "./SondaCorrelacoes.jsx";
import { Inicio, BarraDeLogos } from "./SondaInicio.jsx";
import { SeriesCruzadas } from "./SondaCruzar.jsx";
import { Sobre } from "./SondaSobre.jsx";
import { MarcosLegais } from "./SondaMarcos.jsx";
import { RelacoesNormas } from "./SondaRelacoes.jsx";

/*
  SONDA — interface (Observatório de Dados e Políticas do Audiovisual, UFF)
  ========================================================================
  Áreas, nomeadas pelo que se faz nelas:

   0. Início             — apresentação do Observatório (ver SondaInicio.jsx); o logo leva a ela
   1. Explorar           — a mesa de recorte (ver SondaMesa.jsx)
   2. Análises           — investimento × público, retorno ao FSA por obra (SondaRetorno.jsx),
                           correlações do retorno (SondaCorrelacoes.jsx),
                           desempenho das obras, receitas do FSA, território, do contrato à exibição
   3. Base de Dados      — submenu: catálogo de bases, cruzar bases (SondaCruzar.jsx), pedidos de base
   4. Marcos legais      — linha do tempo e texto das normas (SondaMarcos.jsx),
                           relações entre as normas (SondaRelacoes.jsx)
   5. Sobre              — a agregadora, em linguagem técnica (SondaSobre.jsx)

  Regras de tela: gráfico antes de texto; ressalvas a um clique de cada número
  (nunca suprimidas); todo gráfico tem download. A API traz `proveniencia` em
  toda resposta e nenhuma tela a descarta.
*/

const S = {
  tinta: "#0B0D10",      // texto e traços fortes (sobre papel: 19,5:1)
  papel: "#FFFFFF",      // fundo
  painel: "#F2F3F5",     // superfícies internas
  linha: "#D9DCE0",      // réguas e bordas finas (decorativas)
  mudo: "#5B6068",       // texto secundário (6,3:1 sobre papel)
  sinal: "#FF3D2E",      // marca e realce gráfico; NÃO usar como cor de texto sobre papel (3,5:1)
  sinalTxt: "#C42A1E",   // texto de achado, órfão e alerta (5,7:1)
  sonar: "#00796B",      // leitura, ligados, links, a sonda (5,3:1)
  hachura: "#8A909A",    // ausência de dado
};

// ——— isótipo SVG inline (a marca como componente; versão para o cabeçalho escuro) ———
function Isotipo({ size = 40 }) {
  const linhas = [10, 22, 34, 50, 62, 78, 90];
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} style={{ flexShrink: 0 }} aria-hidden="true">
      {linhas.map((y, i) => {
        const curva = i === 2 || i === 3 || i === 4;
        const sinal = i === 3;
        const d = curva ? `M 8 ${y} Q 50 ${y - 12} 92 ${y}` : `M 8 ${y} L 92 ${y}`;
        return <path key={i} d={d} fill="none" stroke={sinal ? S.sinal : S.hachura}
          strokeWidth={sinal ? 4 : 2.6} strokeLinecap="round" />;
      })}
      <line x1="50" y1="4" x2="50" y2="96" stroke="#00C2A8" strokeWidth="1.8" strokeDasharray="3 4" />
      <circle cx="50" cy="42" r="6" fill={S.sinal} />
    </svg>
  );
}

function Wordmark() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <Isotipo size={34} />
      <span style={{ fontFamily: "'Archivo Variable','Archivo',sans-serif", fontWeight: 800, fontStretch: "72%", fontSize: 32, letterSpacing: ".02em", lineHeight: 1, color: "#FFFFFF" }}>
        S<span style={{ color: S.sinal }}>O</span>NDA
      </span>
    </div>
  );
}

// ——— estados de carga/erro (a costura também aparece aqui) ———
function Estado({ carregando, erro, vazio, vazioMsg = "Nenhum dado para exibir.", children }) {
  if (carregando) return <div role="status"><Mono cor={S.mudo}>Consultando a API…</Mono></div>;
  if (erro) return <div role="alert"><Mono cor={S.sinalTxt}>Não foi possível obter os dados: {erro}</Mono></div>;
  if (vazio) return <Mono cor={S.mudo}>{vazioMsg}</Mono>;
  return children;
}

const mensagem = (e) => String(e?.message || e);
// regra da Sonda: listas, menus e seletores em ordem alfabética (rankings dizem o critério)
const alfa = (a, b) => String(a).localeCompare(String(b), "pt-BR", { sensitivity: "base", numeric: true });
const porRotulo = (a, b) => alfa(a.rotulo, b.rotulo);

// falha de uma ação do usuário (executar, bifurcar…): visível e anunciada, nunca silenciosa.
function Falha({ erro }) {
  if (!erro) return null;
  return <div role="alert"><Mono cor={S.sinalTxt}>⚠ {erro}</Mono></div>;
}

// limite de erro: um defeito de renderização numa visão não pode derrubar o app inteiro.
class LimiteDeErro extends Component {
  state = { erro: null };
  static getDerivedStateFromError(erro) { return { erro }; }
  componentDidCatch(erro, info) {
    console.error("SONDA: falha ao renderizar a visão", erro, info?.componentStack);
  }
  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div role="alert" style={{ background: S.papel, border: `1px solid ${S.sinal}`, borderRadius: 8, padding: "18px 20px" }}>
        <Mono cor={S.sinalTxt}>⚠ esta visão falhou ao carregar — {mensagem(this.state.erro)}</Mono>
        <Botao cor={S.sonar} onClick={() => this.setState({ erro: null })}>tentar de novo</Botao>
      </div>
    );
  }
}

// hook mínimo de fetch que PRESERVA o envelope (dados + proveniencia).
// `fn` pode devolver null (ainda sem id) ou lançar de imediato: Promise.resolve().then(fn)
// absorve os dois casos, em vez de quebrar com "null.then" na primeira renderização.
function useEnvelope(fn, deps = []) {
  const [env, setEnv] = useState(null);
  const [erro, setErro] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const recarregar = useCallback(() => {
    setCarregando(true); setErro(null);
    return Promise.resolve().then(fn).then(setEnv).catch((e) => setErro(mensagem(e))).finally(() => setCarregando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { recarregar(); }, [recarregar]);
  return { env, erro, carregando, recarregar };
}

// ============ PAINEL: séries anuais de duas bases sobre o único eixo comum (o ano) ============
const FONTE_UI = "'Archivo Variable','Archivo',sans-serif";
const FONTE_NUM = "'IBM Plex Mono',monospace";
const DOMINIO = {
  participacao_brasileira: "Mercado",
  fomento_fsa: "Fomento direto",
  renuncia_fiscal: "Fomento indireto",
  publico_obras_brasileiras: "Demanda",
  salas_abertas: "Oferta de salas",
  preco_ingresso: "Preço",
};
const CASAS = { participacao_brasileira: 1, fomento_fsa: 1, renuncia_fiscal: 1, publico_obras_brasileiras: 2, salas_abertas: 0, preco_ingresso: 2 };
const ROTULO_BASE = { fsa: "■ fsa.db", ridab: "▲ RIDAB" };
const HACHURA_VAZIO = `repeating-linear-gradient(135deg, ${S.hachura} 0 1px, transparent 1px 6px)`;

const fmtNum = (v, d) => (v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));

// ano de leitura inicial: o mais recente em que ao menos quatro séries têm dado.
function anoPadrao(series, anos) {
  for (let i = anos.length - 1; i >= 0; i--) {
    if (series.filter((s) => s.dados[i]?.valor != null).length >= 4) return anos[i];
  }
  return anos[anos.length - 1];
}

function TituloSecao({ id, children }) {
  return (
    <h2 id={id} style={{ margin: 0, fontFamily: FONTE_UI, fontWeight: 800, fontStretch: "68%", textTransform: "uppercase", fontSize: 30, lineHeight: 1, letterSpacing: ".01em", color: S.tinta }}>
      {children}
    </h2>
  );
}

// ——— blocos comuns das telas: título curto, ressalvas sob demanda, download e citação ———
function baixarCSV(nome, cabecalho, linhas) {
  const cel = (v) => (v == null ? "" : /[",;\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const texto = [cabecalho, ...linhas].map((l) => l.map(cel).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob(["﻿" + texto], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const BTN_LEVE = { minHeight: 44, padding: "0 14px", border: `1px solid ${S.tinta}`, background: S.papel, color: S.tinta, fontFamily: FONTE_UI, fontWeight: 600, fontSize: 14.5, cursor: "pointer" };

function TituloTela({ titulo, sub, children }) {
  return (
    <header style={{ display: "flex", flexWrap: "wrap", gap: "16px 40px", alignItems: "flex-end", justifyContent: "space-between" }}>
      <div style={{ flex: "1 1 420px", minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        <h1 style={{ margin: 0, fontWeight: 800, fontStretch: "68%", fontSize: "clamp(30px, 4.4vw, 46px)", lineHeight: 1.05, letterSpacing: "-.005em" }}>{titulo}</h1>
        {sub && <p style={{ margin: 0, maxWidth: 760, fontSize: 16, lineHeight: 1.5, color: S.mudo }}>{sub}</p>}
      </div>
      {children && <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>{children}</div>}
    </header>
  );
}

// ressalvas: a um clique de cada número, sem ocupar a página (o asterisco continua lá).
function Notas({ itens, rotulo = "Ressalvas" }) {
  const lista = (itens || []).filter(Boolean);
  if (!lista.length) return null;
  return (
    <details style={{ fontSize: 14.5, lineHeight: 1.5 }}>
      <summary style={{ cursor: "pointer", minHeight: 44, display: "inline-flex", alignItems: "center", color: S.sonar, fontWeight: 600 }}>{rotulo} ({lista.length})</summary>
      <ul style={{ margin: "4px 0 8px", paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6 }}>
        {[...lista].sort(alfa).map((r, i) => <li key={i}>{r}</li>)}
      </ul>
    </details>
  );
}

function CopiarCitacao({ texto }) {
  const [msg, setMsg] = useState("");
  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto); setMsg("Citação copiada."); }
    catch { setMsg(texto); }
  };
  return (
    <>
      <button type="button" onClick={copiar} style={BTN_LEVE}>Copiar citação</button>
      <span role="status" style={{ fontSize: 13.5, color: S.mudo }}>{msg}</span>
    </>
  );
}
const hoje = () => new Date().toLocaleDateString("pt-BR");

// ============ INDICADORES · séries anuais (FSA e RIDAB), um gráfico por série ============
const COR_BASE = { fsa: "#2a78d6", ridab: "#1baf7a" }; // validadas: ver SERIE
const NOME_BASE_CURTO = { fsa: "FSA", ridab: "RIDAB" };
const compacto = (v) => (v === 0 ? "0" : v >= 1000 ? `${fmtNum(v / 1000, v >= 10000 ? 0 : 1)} mil` : fmtNum(v, v < 10 ? 1 : 0));

function CartaoSerie({ s, anos, ano, aoAno }) {
  const casas = CASAS[s.id] ?? 1;
  const idx = anos.indexOf(ano);
  const d = s.dados[idx];
  const ant = idx > 0 ? s.dados[idx - 1]?.valor : null;
  const max = Math.max(0, ...s.dados.map((x) => x.valor ?? 0)) || 1;
  const cor = COR_BASE[s.base] || S.tinta;
  const W = 560, H = 190, E = 66, D = 8, T = 10, B = 26;
  const larg = (W - E - D) / anos.length;
  const y = (v) => T + (H - T - B) * (1 - v / max);
  let delta = null;
  if (d?.valor != null && ant != null && ant !== 0) {
    const dd = (d.valor / ant - 1) * 100;
    delta = `${dd >= 0 ? "▲" : "▼"} ${fmtNum(Math.abs(dd), 0)}% sobre ${anos[idx - 1]}`;
  }
  const csv = () => baixarCSV(`sonda_${s.id}.csv`, ["serie", "base", "unidade", "ano", "valor", "n_registros", "parcial"],
    s.dados.map((x) => [s.titulo, s.base, s.unidade, x.ano, x.valor, x.n, x.parcial ? "sim" : ""]));
  return (
    <article style={{ border: `1px solid ${S.linha}`, borderTop: `4px solid ${cor}`, padding: "16px 18px 8px", display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700, lineHeight: 1.2 }}>{s.titulo}</h2>
          <span style={{ fontSize: 14, color: S.mudo }}>{s.unidade} · fonte: {NOME_BASE_CURTO[s.base] || s.base}</span>
        </div>
        <div style={{ textAlign: "right", flex: "0 0 auto" }}>
          <div style={{ fontFamily: FONTE_NUM, fontSize: 28, fontWeight: 600, lineHeight: 1.05, fontVariantNumeric: "tabular-nums" }}>{d?.valor == null ? "sem dado" : fmtNum(d.valor, casas)}</div>
          <div style={{ fontSize: 13.5, color: S.mudo }}>em {ano}{d?.parcial ? " (ano parcial)" : ""}{delta ? ` · ${delta}` : ""}</div>
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${s.titulo}, ${s.unidade}, de ${s.cobertura.de} a ${s.cobertura.ate}. Em ${ano}: ${d?.valor == null ? "sem dado" : fmtNum(d.valor, casas)}.`}
        style={{ width: "100%", height: "auto", display: "block" }} onMouseLeave={() => aoAno(null)}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={E} x2={W - D} y1={y(max * f)} y2={y(max * f)} stroke={f === 0 ? S.tinta : S.linha} strokeWidth={f === 0 ? 1.5 : 1} />
            <text x={E - 8} y={y(max * f) + 4} textAnchor="end" fontFamily="'IBM Plex Mono',monospace" fontSize="12" fill={S.mudo}>{compacto(max * f)}</text>
          </g>
        ))}
        {s.dados.map((x, i) => {
          const sel = x.ano === ano;
          const x0 = E + i * larg;
          return (
            <g key={x.ano} onMouseEnter={() => aoAno(x.ano)} onClick={() => aoAno(x.ano)} style={{ cursor: "pointer" }}>
              <rect x={x0} y={T} width={larg} height={H - T - B} fill={sel ? S.painel : "transparent"} />
              {x.valor == null
                ? <line x1={x0 + larg * 0.3} x2={x0 + larg * 0.7} y1={H - B - 5} y2={H - B - 5} stroke={S.hachura} strokeWidth="2" strokeDasharray="2 2" />
                : <rect x={x0 + larg * 0.16} width={larg * 0.68} y={Math.min(y(x.valor), H - B - 2)} height={Math.max(2, H - B - y(x.valor))} fill={sel ? S.sinal : cor} opacity={x.parcial && !sel ? 0.45 : 1} />}
              {(i % 3 === 0 || sel) && <text x={x0 + larg / 2} y={H - 8} textAnchor="middle" fontFamily="'IBM Plex Mono',monospace" fontSize="12" fontWeight={sel ? 700 : 400} fill={sel ? S.sinalTxt : S.mudo}>{sel || i % 3 === 0 ? x.ano : ""}</text>}
            </g>
          );
        })}
      </svg>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0 16px", alignItems: "flex-start", justifyContent: "space-between" }}>
        <div style={{ flex: "1 1 260px", minWidth: 0 }}><Notas itens={s.ressalvas} /></div>
        <button type="button" onClick={csv} style={{ ...BTN_LEVE, border: "none", padding: 0, color: S.sonar, textDecoration: "underline" }}>Baixar CSV</button>
      </div>
    </article>
  );
}

// ——— gráficos de abertura: participação de mercado e trajetórias indexadas ———
// Cores de série validadas (validate_palette.js): FSA azul, RIDAB verde-água; o vermelho da marca só destaca.
const SERIE = { fsa: "#2a78d6", ridab: "#1baf7a" };
const CINZA_CONTEXTO = "#C3C2BC";
const NOME_SERIE = {
  participacao_brasileira: "Participação brasileira", fomento_fsa: "Fomento FSA", renuncia_fiscal: "Renúncia fiscal",
  publico_obras_brasileiras: "Público brasileiro", salas_abertas: "Salas", preco_ingresso: "Preço do ingresso",
};

function Participacao({ s }) {
  const pontos = s.dados.filter((d) => d.valor != null);
  const fechados = pontos.filter((d) => !d.parcial);
  const [sob, setSob] = useState(null);
  if (pontos.length < 2) return null;
  const tot = s.extras?.publico_total_mi || {}, br = s.extras?.publico_brasileiro_mi || {};
  const W = 720, H = 280, E = 44, D = 70, T = 18, B = 28;
  const a0 = pontos[0].ano, a1 = pontos[pontos.length - 1].ano;
  const topo = Math.ceil(Math.max(...pontos.map((d) => d.valor)) / 5) * 5;
  const x = (a) => E + ((a - a0) / (a1 - a0)) * (W - E - D), y = (v) => T + (H - T - B) * (1 - v / topo);
  const min = fechados.reduce((m, d) => (d.valor < m.valor ? d : m), fechados[0]);
  const ult = fechados[fechados.length - 1];
  const lido = pontos.find((d) => d.ano === sob) || ult;
  const linha = (lista) => lista.map((d) => `${x(d.ano)},${y(d.valor)}`).join(" ");
  const marca = (d, txt, anc, dy = 4) => (
    <g key={`m${d.ano}`}>
      <circle cx={x(d.ano)} cy={y(d.valor)} r={5} fill={S.sinal} stroke={S.papel} strokeWidth={2} />
      <text x={x(d.ano) + (anc === "end" ? -9 : 9)} y={y(d.valor) + dy} textAnchor={anc || "start"} fontFamily={FONTE_UI} fontSize="13" fontWeight="700" fill={S.tinta}>{txt}</text>
    </g>
  );
  return (
    <section aria-labelledby="g-part" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <h2 id="g-part" style={{ margin: 0, fontSize: 21, fontWeight: 700, lineHeight: 1.25 }}>
        O filme brasileiro teve <span style={{ color: S.sinalTxt }}>{fmtNum(min.valor, 1)}%</span> do público em {min.ano} e {fmtNum(ult.valor, 1)}% em {ult.ano}
      </h2>
      <p aria-live="polite" style={{ margin: 0, fontSize: 14.5, color: S.mudo }}>
        {lido.ano}{lido.parcial ? " (ano em curso)" : ""}: <strong style={{ color: S.tinta }}>{fmtNum(lido.valor, 1)}%</strong> · {fmtNum(br[lido.ano], 2)} mi de {fmtNum(tot[lido.ano], 1)} mi de espectadores
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Participação do filme brasileiro no público de cinema, ${a0} a ${a1}. Mínimo de ${fmtNum(min.valor, 1)}% em ${min.ano}.`}
        style={{ width: "100%", height: "auto", display: "block" }} onMouseLeave={() => setSob(null)}>
        {Array.from({ length: topo / 5 + 1 }, (_, i) => i * 5).map((v) => (
          <g key={v}>
            <line x1={E} x2={W - D} y1={y(v)} y2={y(v)} stroke={v ? S.linha : S.tinta} strokeWidth={v ? 1 : 1.5} />
            <text x={E - 8} y={y(v) + 4} textAnchor="end" fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>{v}%</text>
          </g>
        ))}
        {pontos.filter((d) => d.ano % 2 === 0 || d.ano === a1).map((d) => (
          <text key={d.ano} x={x(d.ano)} y={H - 8} textAnchor="middle" fontFamily={FONTE_NUM} fontSize="12" fill={d.ano === lido.ano ? S.sinalTxt : S.mudo}>{d.ano}</text>
        ))}
        <line x1={x(lido.ano)} x2={x(lido.ano)} y1={T} y2={H - B} stroke={S.linha} strokeWidth="1" />
        <polyline fill="none" stroke={SERIE.ridab} strokeWidth="2.5" strokeLinejoin="round" points={linha(fechados)} />
        {pontos.some((d) => d.parcial) && <polyline fill="none" stroke={SERIE.ridab} strokeWidth="2.5" strokeDasharray="5 4" points={linha(pontos.slice(fechados.length - 1))} />}
        {marca(min, `${fmtNum(min.valor, 1)}%`, "start")}
        {marca(ult, `${fmtNum(ult.valor, 1)}%`, "end", -10)}
        {pontos.map((d) => (
          <rect key={`h${d.ano}`} x={x(d.ano) - (W - E - D) / (a1 - a0) / 2} y={T} width={(W - E - D) / (a1 - a0)} height={H - T - B} fill="transparent"
            onMouseEnter={() => setSob(d.ano)} onClick={() => setSob(d.ano)} style={{ cursor: "crosshair" }} />
        ))}
      </svg>
      <Notas itens={s.ressalvas} />
    </section>
  );
}

function Indice({ series }) {
  const BASE = 2019;
  const lista = series.filter((s) => s.id !== "participacao_brasileira").map((s) => {
    const b = s.dados.find((d) => d.ano === BASE)?.valor;
    return { ...s, idx: b ? s.dados.filter((d) => d.valor != null && !d.parcial && d.ano >= 2014).map((d) => ({ ano: d.ano, v: (d.valor / b) * 100, bruto: d.valor })) : [] };
  }).filter((s) => s.idx.length > 1);
  const [sel, setSel] = useState("publico_obras_brasileiras");
  const [sob, setSob] = useState(null);
  if (!lista.length) return null;
  const W = 720, H = 300, E = 44, D = 150, T = 14, B = 28;
  const a0 = 2014, a1 = Math.max(...lista.flatMap((s) => s.idx.map((p) => p.ano)));
  const topo = Math.ceil(Math.max(...lista.flatMap((s) => s.idx.map((p) => p.v))) / 50) * 50;
  const x = (a) => E + ((a - a0) / (a1 - a0)) * (W - E - D), y = (v) => T + (H - T - B) * (1 - v / topo);
  const atual = lista.find((s) => s.id === sel) || lista[0];
  const ordem = [...lista.filter((s) => s.id !== atual.id), atual];
  const trechos = (idx) => idx.reduce((acc, p, i) => {
    if (!i || p.ano - idx[i - 1].ano > 1) acc.push([]);
    acc[acc.length - 1].push(p);
    return acc;
  }, []);
  const fim = atual.idx[atual.idx.length - 1];
  return (
    <section aria-labelledby="g-idx" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <h2 id="g-idx" style={{ margin: 0, fontSize: 21, fontWeight: 700, lineHeight: 1.25 }}>Trajetórias desde 2019 (2019 = 100)</h2>
      <div role="group" aria-label="Série em destaque" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {lista.map((s) => (
          <button key={s.id} type="button" aria-pressed={s.id === atual.id} onClick={() => setSel(s.id)}
            style={{ minHeight: 40, padding: "0 14px", borderRadius: 20, border: `1px solid ${s.id === atual.id ? S.tinta : S.linha}`, background: s.id === atual.id ? S.tinta : S.papel, color: s.id === atual.id ? S.papel : S.tinta, fontFamily: FONTE_UI, fontSize: 14.5, cursor: "pointer" }}>
            {NOME_SERIE[s.id] || s.titulo}
          </button>
        ))}
      </div>
      <p aria-live="polite" style={{ margin: 0, fontSize: 14.5, color: S.mudo, minHeight: 22 }}>
        {sob == null
          ? `${NOME_SERIE[atual.id]}: ${fmtNum(fim.v, 0)} em ${fim.ano} (${fmtNum(fim.bruto, CASAS[atual.id] ?? 1)} ${atual.unidade}).`
          : `${sob}: ` + lista.map((s) => { const p = s.idx.find((q) => q.ano === sob); return `${NOME_SERIE[s.id]} ${p ? fmtNum(p.v, 0) : "—"}`; }).join(" · ")}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Séries indexadas a 2019 igual a 100; em destaque: ${NOME_SERIE[atual.id]}, ${fmtNum(fim.v, 0)} em ${fim.ano}.`}
        style={{ width: "100%", height: "auto", display: "block" }} onMouseLeave={() => setSob(null)}>
        {Array.from({ length: topo / 50 + 1 }, (_, i) => i * 50).map((v) => (
          <g key={v}>
            <line x1={E} x2={W - D} y1={y(v)} y2={y(v)} stroke={v === 100 ? S.hachura : S.linha} strokeWidth={v === 100 ? 1.5 : 1} />
            <text x={E - 8} y={y(v) + 4} textAnchor="end" fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>{v}</text>
          </g>
        ))}
        {Array.from({ length: Math.floor((a1 - a0) / 2) + 1 }, (_, i) => a0 + i * 2).map((a) => (
          <text key={a} x={x(a)} y={H - 8} textAnchor="middle" fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>{a}</text>
        ))}
        {sob != null && <line x1={x(sob)} x2={x(sob)} y1={T} y2={H - B} stroke={S.linha} />}
        {ordem.map((s) => {
          const on = s.id === atual.id;
          return trechos(s.idx).map((tr, i) => (
            <polyline key={`${s.id}${i}`} fill="none" stroke={on ? SERIE[s.base] : CINZA_CONTEXTO} strokeWidth={on ? 2.5 : 1.5} strokeLinejoin="round"
              points={tr.map((p) => `${x(p.ano)},${y(p.v)}`).join(" ")} />
          ));
        })}
        <circle cx={x(fim.ano)} cy={y(fim.v)} r={4.5} fill={SERIE[atual.base]} stroke={S.papel} strokeWidth={2} />
        <text x={x(fim.ano) + 9} y={y(fim.v) + 4} fontFamily={FONTE_UI} fontSize="13" fontWeight="700" fill={S.tinta}>{NOME_SERIE[atual.id]} {fmtNum(fim.v, 0)}</text>
        <text x={W - D + 6} y={y(100) + 4} fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>2019 = 100</text>
        {Array.from({ length: a1 - a0 + 1 }, (_, i) => a0 + i).map((a) => (
          <rect key={`h${a}`} x={x(a) - (W - E - D) / (a1 - a0) / 2} y={T} width={(W - E - D) / (a1 - a0)} height={H - T - B} fill="transparent"
            onMouseEnter={() => setSob(a)} onClick={() => setSob(a)} style={{ cursor: "crosshair" }} />
        ))}
      </svg>
      <Notas rotulo="Como ler" itens={[
        "Cada série dividida pelo seu valor de 2019 e multiplicada por 100: compara direções, não magnitudes.",
        "Os valores absolutos, cada um na sua unidade, estão nos cartões abaixo e no CSV.",
        "Público brasileiro é por ano de lançamento; a participação ao lado é por ano de exibição.",
        "Anos em curso ficam fora do índice.",
      ]} />
    </section>
  );
}

function Investimento() {
  const [moeda, setMoeda] = useState("real");
  const [fixo, setFixo] = useState(null);      // ano escolhido na lista
  const [sobre, setSobre] = useState(null);    // ano sob o cursor
  const { env, erro, carregando } = useEnvelope(() => SondaAPI.series({ de: 2009, ate: 2026, moeda }), [moeda]);
  const anos = env?.dados?.anos || [];
  const series = env?.dados?.series || [];
  const ano = sobre ?? fixo ?? (series.length ? anoPadrao(series, anos) : null);
  const prov = Array.isArray(env?.proveniencia) ? env.proveniencia : [];
  const citacao = `SONDA — Observatório de Dados e Políticas do Audiovisual (UFF). Séries anuais do audiovisual brasileiro, 2009–2026. Fontes: ${prov.map((p) => `${p.fonte} (versão ${String(p.instancia_versao).slice(0, 12)})`).join("; ")}. Consultado em ${hoje()}.`;
  const csvTudo = () => baixarCSV("sonda_series_anuais.csv", ["serie", "base", "unidade", "ano", "valor", "n_registros", "parcial"],
    series.flatMap((s) => s.dados.map((x) => [s.titulo, s.base, s.unidade, x.ano, x.valor, x.n, x.parcial ? "sim" : ""])));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, fontFamily: FONTE_UI }}>
      <TituloTela titulo="Investimento × público" sub="As séries abaixo foram compostas a partir dos contratos do Fundo Setorial do Audiovisual (FSA), dos dados de bilheteria da ANCINE e da base RIDAB, que reúne incentivo fiscal e exibição em salas. Cada gráfico mantém a sua unidade e a sua escala; ao sobrepor o cursor a um ano, são exibidos os valores de todas as séries naquele ano, o que permite comparar a evolução do fomento com a do mercado.">
        <SeletorMoeda moeda={moeda} aoMudar={setMoeda} />
      </TituloTela>

      <Estado carregando={carregando && !env} erro={erro} vazio={series.length === 0} vazioMsg="Nenhuma série disponível no momento.">
        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 20px", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 20px", alignItems: "center", fontSize: 14.5 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8 }}>Ano
              <select value={ano ?? ""} onChange={(e) => setFixo(parseInt(e.target.value, 10))} style={{ minHeight: 44, border: `1px solid ${S.tinta}`, background: S.papel, padding: "0 10px", fontFamily: FONTE_UI, fontSize: 15 }}>
                {anos.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            {Object.entries(NOME_BASE_CURTO).map(([k, n]) => (
              <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span aria-hidden="true" style={{ width: 12, height: 12, background: COR_BASE[k], display: "inline-block" }} />{n}</span>
            ))}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
            <button type="button" onClick={csvTudo} style={BTN_LEVE}>Baixar tudo (CSV)</button>
            <CopiarCitacao texto={citacao} />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(520px, 100%), 1fr))", gap: "28px 40px", alignItems: "start" }}>
          {series.find((s) => s.id === "participacao_brasileira") && <Participacao s={series.find((s) => s.id === "participacao_brasileira")} />}
          <Indice series={series} />
        </div>
        <h2 style={{ margin: "8px 0 0", fontSize: 21, fontWeight: 700, borderTop: `1px solid ${S.linha}`, paddingTop: 20 }}>Cada série na sua unidade</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(460px, 100%), 1fr))", gap: 20 }}>
          {[...series].sort((a, b) => alfa(a.titulo, b.titulo)).map((s) => <CartaoSerie key={s.id} s={s} anos={anos} ano={ano} aoAno={setSobre} />)}
        </div>
      </Estado>
    </div>
  );
}

// ============ INDICADORES · por filme: uma linha por obra, medidas escolhidas pela pesquisadora ============
const MEDIDAS = [
  { id: "publico", rotulo: "Público (espectadores)", curto: "Público", casas: 0 },
  { id: "renda", rotulo: "Renda de bilheteria (R$)", curto: "Renda R$", casas: 0 },
  { id: "fsa_contratado", rotulo: "FSA contratado (R$)", curto: "FSA contratado R$", casas: 0 },
  { id: "fsa_liberado", rotulo: "FSA liberado (R$)", curto: "FSA liberado R$", casas: 0 },
  { id: "fsa_comercializacao", rotulo: "FSA em comercialização (R$)", curto: "FSA comercialização R$", casas: 0 },
  { id: "captado", rotulo: "Captado por incentivo fiscal (R$)", curto: "Captado R$", casas: 0 },
  { id: "publico_diario", rotulo: "Público pelos relatórios diários (RIDAB)", curto: "Público diário", casas: 0 },
  { id: "municipios", rotulo: "Municípios onde passou", curto: "Municípios", casas: 0 },
  { id: "ufs", rotulo: "UFs onde passou", curto: "UFs", casas: 0 },
  { id: "complexos_pico", rotulo: "Complexos de cinema (ano de pico)", curto: "Complexos", casas: 0 },
  { id: "publico_fora_capitais_pct", rotulo: "Público fora das capitais (%)", curto: "Fora capitais %", casas: 1 },
];
const MEDIDA = Object.fromEntries(MEDIDAS.map((m) => [m.id, m]));
const POR_PAGINA = 50;

// correlação de postos (Spearman), com empates pela média dos postos.
function postos(v) {
  const ord = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(v.length);
  for (let i = 0; i < ord.length;) {
    let j = i;
    while (j + 1 < ord.length && ord[j + 1][0] === ord[i][0]) j++;
    for (let k = i; k <= j; k++) r[ord[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}
function spearman(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const rx = postos(xs), ry = postos(ys);
  const m = (n + 1) / 2;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) { num += (rx[i] - m) * (ry[i] - m); dx += (rx[i] - m) ** 2; dy += (ry[i] - m) ** 2; }
  return dx && dy ? num / Math.sqrt(dx * dy) : null;
}
const curtoNum = (v) => {
  const a = Math.abs(v);
  if (a >= 1e9) return `${fmtNum(v / 1e9, 1)} bi`;
  if (a >= 1e6) return `${fmtNum(v / 1e6, a >= 1e7 ? 0 : 1)} mi`;
  if (a >= 1e3) return `${fmtNum(v / 1e3, 0)} mil`;
  return fmtNum(v, 0);
};

const mediana = (vs) => {
  const s = [...vs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null;
};

// Dispersão com as duas medianas: o quadrante "x abaixo, y acima" é o destaque; o resto é contexto.
function Dispersao({ linhas, x, y, log, sel, aoSel }) {
  const W = 760, H = 420, E = 64, B = 44, T = 12, D = 30;
  const [sob, setSob] = useState(null);
  const pts = linhas.filter((o) => o[x] != null && o[y] != null && (!log || (o[x] > 0 && o[y] > 0)));
  const fora = linhas.filter((o) => o[x] != null && o[y] != null).length - pts.length;
  const tr = (v) => (log ? Math.log10(v) : v);
  const ext = (k) => {
    const vs = pts.map((o) => tr(o[k]));
    let a = Math.min(...vs), b = Math.max(...vs);
    if (!isFinite(a)) { a = 0; b = 1; }
    if (a === b) { a -= 1; b += 1; }
    return [log ? Math.floor(a) : 0, log ? Math.ceil(b) : b * 1.05];
  };
  const [x0, x1] = ext(x), [y0, y1] = ext(y);
  const px = (v) => E + ((tr(v) - x0) / (x1 - x0)) * (W - E - D);
  const py = (v) => H - B - ((tr(v) - y0) / (y1 - y0)) * (H - B - T);
  const ticks = (a, b) => (log ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [0, 0.25, 0.5, 0.75, 1].map((f) => a + (b - a) * f));
  const rot = (v) => (log ? curtoNum(10 ** v) : fmtNum(v, Math.abs(v) < 10 && v % 1 ? 1 : 0));
  const pos = (v, a, b, r0, r1) => r0 + ((v - a) / (b - a)) * (r1 - r0);
  const rho = spearman(pts.map((o) => o[x]), pts.map((o) => o[y]));
  const mx = mediana(pts.map((o) => o[x])), my = mediana(pts.map((o) => o[y]));
  const noQuadrante = (o) => mx != null && o[x] < mx && o[y] > my;
  const nQ = pts.filter(noQuadrante).length;
  const marcados = pts.map((o) => ({ o, cx: px(o[x]), cy: py(o[y]), q: noQuadrante(o) }));
  const aoMover = (e) => {
    const r = e.currentTarget.getBoundingClientRect(), k = W / r.width;
    const mxp = (e.clientX - r.left) * k, myp = (e.clientY - r.top) * k;
    let melhor = null, dist = 900;                      // raio de ~30 unidades: não exige mira exata
    marcados.forEach((m) => { const d = (m.cx - mxp) ** 2 + (m.cy - myp) ** 2; if (d < dist) { dist = d; melhor = m; } });
    setSob(melhor);
  };
  const realce = sob || marcados.find((m) => m.o.cpb === sel);
  const rx = MEDIDA[x].curto.replace(/ R\$$/, ""), ry = MEDIDA[y].curto.replace(/ R\$$/, "");
  return (
    <figure style={{ margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      <p style={{ margin: 0, fontSize: 17, fontWeight: 700, lineHeight: 1.3 }}>
        {mx == null ? "Sem obras com as duas medidas neste recorte." : <><span style={{ color: S.sinalTxt }}>{fmtNum(nQ, 0)}</span> obras têm {rx.toLowerCase()} abaixo da mediana e {ry.toLowerCase()} acima dela</>}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Dispersão de ${MEDIDA[y].rotulo} contra ${MEDIDA[x].rotulo}, ${pts.length} obras, com as medianas; ${nQ} no quadrante de destaque.`}
        style={{ width: "100%", height: "auto", display: "block", cursor: "crosshair" }}
        onMouseMove={aoMover} onMouseLeave={() => setSob(null)} onClick={() => sob && aoSel(sob.o.cpb)}>
        {ticks(x0, x1).map((v) => (
          <g key={`x${v}`}>
            <line x1={pos(v, x0, x1, E, W - D)} x2={pos(v, x0, x1, E, W - D)} y1={T} y2={H - B} stroke={S.linha} />
            <text x={pos(v, x0, x1, E, W - D)} y={H - B + 18} textAnchor="middle" fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>{rot(v)}</text>
          </g>
        ))}
        {ticks(y0, y1).map((v) => (
          <g key={`y${v}`}>
            <line x1={E} x2={W - D} y1={pos(v, y0, y1, H - B, T)} y2={pos(v, y0, y1, H - B, T)} stroke={S.linha} />
            <text x={E - 8} y={pos(v, y0, y1, H - B, T) + 4} textAnchor="end" fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>{rot(v)}</text>
          </g>
        ))}
        <line x1={E} x2={W - D} y1={H - B} y2={H - B} stroke={S.tinta} strokeWidth="1.5" />
        <text x={(E + W - D) / 2} y={H - 6} textAnchor="middle" fontSize="13" fill={S.tinta} fontFamily={FONTE_UI}>{MEDIDA[x].rotulo}{log ? " · escala log" : ""}</text>
        {mx != null && <rect x={E} y={T} width={px(mx) - E} height={py(my) - T} fill={S.sinal} fillOpacity="0.05" />}
        {marcados.filter((m) => !m.q).map((m) => <circle key={m.o.cpb} cx={m.cx} cy={m.cy} r={3} fill={S.hachura} fillOpacity="0.5" />)}
        {marcados.filter((m) => m.q).map((m) => <circle key={m.o.cpb} cx={m.cx} cy={m.cy} r={3.6} fill={S.sinal} stroke={S.papel} strokeWidth="1" />)}
        {mx != null && (
          <g>
            <line x1={px(mx)} x2={px(mx)} y1={T} y2={H - B} stroke={S.mudo} strokeWidth="1.2" />
            <line x1={E} x2={W - D} y1={py(my)} y2={py(my)} stroke={S.mudo} strokeWidth="1.2" />
            <text x={E + 8} y={T + 16} fontFamily={FONTE_UI} fontSize="13" fontWeight="700" fill={S.sinalTxt}>{rx} abaixo, {ry.toLowerCase()} acima</text>
            <text x={W - D - 6} y={H - B - 8} textAnchor="end" fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>medianas: {curtoNum(mx)} · {curtoNum(my)}</text>
          </g>
        )}
        {realce && (
          <g pointerEvents="none">
            <circle cx={realce.cx} cy={realce.cy} r={8} fill="none" stroke={S.tinta} strokeWidth="2" />
            <text x={realce.cx + (realce.cx > W * 0.7 ? -12 : 12)} y={realce.cy - 10} textAnchor={realce.cx > W * 0.7 ? "end" : "start"}
              fontFamily={FONTE_UI} fontSize="13" fontWeight="700" fill={S.tinta} stroke={S.papel} strokeWidth="4" paintOrder="stroke">{realce.o.titulo}</text>
          </g>
        )}
      </svg>
      <figcaption style={{ fontSize: 14, color: S.mudo, lineHeight: 1.5 }}>
        Vertical: {MEDIDA[y].rotulo}. {fmtNum(pts.length, 0)} obras com as duas medidas{fora > 0 ? ` (${fmtNum(fora, 0)} com valor zero ficam fora da escala log)` : ""}.
        {rho != null && <> Correlação de postos (Spearman): <strong style={{ color: S.tinta }}>{fmtNum(rho, 2)}</strong>. Descreve associação, não causa.</>}
        {" "}Passe o cursor para ver a obra mais próxima; clique para abrir o detalhe.
      </figcaption>
    </figure>
  );
}

// Curva de concentração do público no recorte filtrado: filmes do maior ao menor, parte acumulada do total.
function Concentracao({ linhas }) {
  const pubs = linhas.map((o) => o.publico).filter((v) => v != null && v > 0).sort((a, b) => b - a);
  const [sob, setSob] = useState(null);
  if (pubs.length < 20) return null;
  const total = pubs.reduce((s, v) => s + v, 0);
  const acum = []; let s = 0;
  pubs.forEach((v) => { s += v; acum.push((s / total) * 100); });
  const n = pubs.length, top = Math.min(10, n), parteTop = acum[top - 1], med = mediana(pubs);
  const metade = acum.findIndex((v) => v >= 50) + 1;
  // eixo dos filmes em escala log: os primeiros (onde está a concentração) ganham espaço.
  const W = 720, H = 260, E = 44, D = 30, T = 12, B = 34, L = Math.log10(n);
  const x = (i) => E + (Math.log10(Math.max(1, i)) / L) * (W - E - D), y = (v) => T + (H - T - B) * (1 - v / 100);
  const pontos = acum.map((v, i) => [i + 1, v]).filter((p, i) => i < 100 || i % Math.ceil(i / 100) === 0 || i === n - 1);
  const lido = sob ?? top;
  const kpi = (v, t) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
      <span style={{ fontFamily: FONTE_NUM, fontSize: 28, fontWeight: 600, lineHeight: 1.05 }}>{v}</span>
      <span style={{ fontSize: 14, color: S.mudo, maxWidth: "26ch" }}>{t}</span>
    </div>
  );
  return (
    <section aria-labelledby="g-conc" style={{ display: "flex", flexDirection: "column", gap: 12, borderTop: `1px solid ${S.linha}`, paddingTop: 20 }}>
      <h2 id="g-conc" style={{ margin: 0, fontSize: 21, fontWeight: 700, lineHeight: 1.25 }}>
        Os {top} maiores filmes do recorte somam <span style={{ color: S.sinalTxt }}>{fmtNum(parteTop, 0)}%</span> do público
      </h2>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "12px 40px" }}>
        {kpi(`${fmtNum(metade, 0)}`, `filmes fazem metade do público, de ${fmtNum(n, 0)}`)}
        {kpi(fmtNum(med, 0), "espectadores: o filme do meio da fila")}
        {kpi(`${fmtNum((pubs.filter((v) => v < 1000).length / n) * 100, 0)}%`, "dos filmes não passaram de mil espectadores")}
      </div>
      <p aria-live="polite" style={{ margin: 0, fontSize: 14.5, color: S.mudo }}>
        Os {fmtNum(lido, 0)} maiores: {fmtNum(acum[lido - 1], 1)}% do público ({fmtNum(lido / n * 100, 1)}% dos filmes).
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Curva de concentração: os ${top} maiores filmes somam ${fmtNum(parteTop, 1)}% do público; ${metade} filmes fazem metade.`}
        style={{ width: "100%", maxWidth: 820, height: "auto", display: "block", cursor: "crosshair" }}
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const f = ((e.clientX - r.left) * (W / r.width) - E) / (W - E - D); setSob(Math.min(n, Math.max(1, Math.round(10 ** (Math.max(0, f) * L))))); }}
        onMouseLeave={() => setSob(null)}>
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={E} x2={W - D} y1={y(v)} y2={y(v)} stroke={v ? S.linha : S.tinta} strokeWidth={v ? 1 : 1.5} />
            <text x={E - 8} y={y(v) + 4} textAnchor="end" fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>{v}%</text>
          </g>
        ))}
        {[1, 10, 100, 1000, 10000].filter((v) => v <= n).map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={T} y2={H - B} stroke={S.linha} />
            <text x={x(v)} y={H - B + 18} textAnchor="middle" fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>{fmtNum(v, 0)}</text>
          </g>
        ))}
        <text x={(E + W - D) / 2} y={H - 2} textAnchor="middle" fontFamily={FONTE_UI} fontSize="13" fill={S.tinta}>número de filmes, do maior ao menor público (escala log)</text>
        <path d={`M${x(1)},${y(0)} ${pontos.map(([i, v]) => `L${x(i)},${y(v)}`).join(" ")} L${x(n)},${y(0)}Z`} fill={SERIE.fsa} fillOpacity="0.1" />
        <polyline fill="none" stroke={SERIE.fsa} strokeWidth="2.5" strokeLinejoin="round" points={pontos.map(([i, v]) => `${x(i)},${y(v)}`).join(" ")} />
        <circle cx={x(top)} cy={y(parteTop)} r={5} fill={S.sinal} stroke={S.papel} strokeWidth="2" />
        <text x={x(top) + 10} y={y(parteTop) + 18} fontFamily={FONTE_UI} fontSize="13" fontWeight="700" fill={S.tinta}>{top} filmes: {fmtNum(parteTop, 0)}%</text>
        {sob != null && <circle cx={x(sob)} cy={y(acum[sob - 1])} r={4} fill="none" stroke={S.tinta} strokeWidth="2" />}
      </svg>
      <Notas rotulo="Como ler" itens={[
        "Filmes ordenados do maior ao menor público; a curva mostra a parte acumulada do público total.",
        "O eixo dos filmes está em escala logarítmica: cada marca é dez vezes a anterior.",
        "Quanto mais a curva sobe à esquerda, mais concentrado é o público. A curva segue os filtros da tela.",
      ]} />
    </section>
  );
}

function PorFilme() {
  const { env, erro, carregando } = useEnvelope(() => SondaAPI.obras());
  const todas = env?.dados?.obras || [];
  const [busca, setBusca] = useState("");
  const [uf, setUf] = useState("");
  const [tipo, setTipo] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [x, setX] = useState("captado");
  const [y, setY] = useState("publico");
  const [log, setLog] = useState(true);
  const [ordem, setOrdem] = useState(["publico", -1]);
  const [pagina, setPagina] = useState(0);
  const [sel, setSel] = useState(null);
  const [soVerificar, setSoVerificar] = useState(false);

  const ufs = [...new Set(todas.map((o) => o.uf).filter(Boolean))].sort();
  const tipos = [...new Set(todas.map((o) => o.tipo).filter(Boolean))].sort();
  const termo = busca.trim().toLowerCase();
  const ano = (o) => o.ano_lancamento ?? o.ano_primeiro_contrato;
  const linhas = todas.filter((o) =>
    (!termo || [o.titulo, o.distribuidora, o.produtora].some((s) => s && s.toLowerCase().includes(termo)))
    && (!uf || o.uf === uf) && (!tipo || o.tipo === tipo)
    && (!de || (ano(o) ?? 0) >= +de) && (!ate || (ano(o) ?? 9999) <= +ate) && (!soVerificar || o.publico_verificar));
  const nVerificar = env?.dados?.totais?.publico_a_verificar || 0;
  const [col, dir] = ordem;
  const ordenadas = [...linhas].sort((a, b) => {
    const va = a[col], vb = b[col];
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    return (typeof va === "string" ? va.localeCompare(vb) : va - vb) * dir;
  });
  const paginas = Math.max(1, Math.ceil(ordenadas.length / POR_PAGINA));
  const pg = Math.min(pagina, paginas - 1);
  const visiveis = ordenadas.slice(pg * POR_PAGINA, (pg + 1) * POR_PAGINA);
  const obraSel = todas.find((o) => o.cpb === sel);
  const filtro = (f) => (v) => { f(v); setPagina(0); };
  const campo = { minHeight: 44, border: `1px solid ${S.tinta}`, background: S.papel, padding: "0 10px", fontFamily: FONTE_UI, fontSize: 15, color: S.tinta };
  const rotulo = { display: "flex", flexDirection: "column", gap: 4, fontSize: 14, color: S.mudo };
  const colunas = [["titulo", "Obra"], ["ano_lancamento", "Lançamento"], ["uf", "UF"], ...MEDIDAS.map((m) => [m.id, m.curto])];
  const csv = () => baixarCSV("sonda_obras.csv",
    ["cpb", "titulo", "tipo", "ano_lancamento", "uf_proponente_fsa", "proponente_fsa", "distribuidora", "publico", "renda_R$", "contratos_fsa",
      "fsa_contratado_R$", "fsa_liberado_R$", "fsa_comercializacao_R$", "projetos_incentivo", "captado_R$", "captado_compartilhado",
      "publico_relatorios_diarios", "publico_a_verificar", "municipios", "ufs", "complexos_ano_pico", "anos_em_cartaz", "publico_fora_capitais_%"],
    ordenadas.map((o) => [o.cpb, o.titulo, o.tipo, o.ano_lancamento, o.uf, o.produtora, o.distribuidora, o.publico, o.renda, o.contratos_fsa,
      o.fsa_contratado, o.fsa_liberado, o.fsa_comercializacao, o.projetos_incentivo, o.captado, o.captado_compartilhado ? "sim" : "",
      o.publico_diario, o.publico_verificar ? "sim" : "", o.municipios, o.ufs, o.complexos_pico, o.anos_em_cartaz, o.publico_fora_capitais_pct]));
  const prov = Array.isArray(env?.proveniencia) ? env.proveniencia : [];
  const citacao = `SONDA — Observatório de Dados e Políticas do Audiovisual (UFF). Obras do audiovisual brasileiro: bilheteria, FSA e incentivo fiscal. Fontes: ${prov.map((p) => `${p.fonte} (versão ${String(p.instancia_versao).slice(0, 12)})`).join("; ")}. Consultado em ${hoje()}.`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, fontFamily: FONTE_UI }}>
      <TituloTela titulo="Desempenho das obras" sub="Cada linha corresponde a uma obra brasileira lançada em sala de cinema, identificada pelo Certificado de Produto Brasileiro (CPB). Reúnem-se público e renda (ANCINE), recursos do FSA contratados e liberados, valores captados por incentivo fiscal e indicadores de circulação em salas. O gráfico confronta duas dessas medidas; a tabela pode ser filtrada e baixada.">
        {env && <button type="button" onClick={csv} style={BTN_LEVE}>Baixar CSV ({fmtNum(ordenadas.length, 0)} obras)</button>}
        {env && <CopiarCitacao texto={citacao} />}
      </TituloTela>

      <Estado carregando={carregando && !env} erro={erro} vazio={todas.length === 0} vazioMsg="Nenhuma obra disponível no momento.">
        {nVerificar > 0 && (
          <p role="note" style={{ margin: 0, padding: "10px 14px", borderLeft: `4px solid ${S.sinal}`, background: S.painel, fontSize: 14.5, lineHeight: 1.45, display: "flex", flexWrap: "wrap", gap: "4px 16px", alignItems: "center" }}>
            <span><strong>{fmtNum(nVerificar, 0)} obras com público a verificar</strong> (⚠): os relatórios diários somam mais que o dobro do público registrado. São sobretudo lançamentos recentes.</span>
            <label style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44 }}><input type="checkbox" checked={soVerificar} onChange={(e) => { setSoVerificar(e.target.checked); setPagina(0); }} style={{ width: 20, height: 20 }} />Mostrar só essas</label>
          </p>
        )}
        <section aria-label="Filtros" style={{ display: "flex", flexWrap: "wrap", gap: "12px 16px", alignItems: "flex-end" }}>
          <label style={{ ...rotulo, flex: "1 1 260px" }}>Buscar título, produtora ou distribuidora
            <input type="search" value={busca} onChange={(e) => filtro(setBusca)(e.target.value)} style={campo} />
          </label>
          <label style={rotulo}>UF (proponente do FSA)
            <select value={uf} onChange={(e) => filtro(setUf)(e.target.value)} style={campo}><option value="">Todas</option>{ufs.map((u) => <option key={u}>{u}</option>)}</select>
          </label>
          <label style={rotulo}>Tipo
            <select value={tipo} onChange={(e) => filtro(setTipo)(e.target.value)} style={campo}><option value="">Todos</option>{tipos.map((u) => <option key={u}>{u}</option>)}</select>
          </label>
          <label style={rotulo}>Ano de
            <input type="number" inputMode="numeric" min="1995" max="2026" value={de} onChange={(e) => filtro(setDe)(e.target.value)} style={{ ...campo, width: 96 }} />
          </label>
          <label style={rotulo}>até
            <input type="number" inputMode="numeric" min="1995" max="2026" value={ate} onChange={(e) => filtro(setAte)(e.target.value)} style={{ ...campo, width: 96 }} />
          </label>
          <span role="status" style={{ fontSize: 14.5, minHeight: 44, display: "flex", alignItems: "center" }}>{fmtNum(linhas.length, 0)} de {fmtNum(todas.length, 0)} obras</span>
        </section>

        <section aria-label="Comparar duas medidas" style={{ display: "flex", flexWrap: "wrap", gap: "20px 32px", alignItems: "flex-start" }}>
          <div style={{ flex: "2 1 520px", minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 16px", alignItems: "flex-end" }}>
              <label style={rotulo}>Eixo horizontal
                <select value={x} onChange={(e) => setX(e.target.value)} style={campo}>{[...MEDIDAS].sort(porRotulo).map((m) => <option key={m.id} value={m.id}>{m.rotulo}</option>)}</select>
              </label>
              <label style={rotulo}>Eixo vertical
                <select value={y} onChange={(e) => setY(e.target.value)} style={campo}>{[...MEDIDAS].sort(porRotulo).map((m) => <option key={m.id} value={m.id}>{m.rotulo}</option>)}</select>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, fontSize: 14.5 }}>
                <input type="checkbox" checked={log} onChange={(e) => setLog(e.target.checked)} style={{ width: 20, height: 20 }} /> Escala logarítmica
              </label>
            </div>
            <Dispersao linhas={linhas} x={x} y={y} log={log} sel={sel} aoSel={setSel} />
          </div>
          <aside aria-label="Obra selecionada" aria-live="polite" style={{ flex: "1 1 260px", minWidth: 0, borderTop: `4px solid ${S.tinta}`, paddingTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
            {!obraSel && <p style={{ margin: 0, fontSize: 15, color: S.mudo }}>Clique num ponto do gráfico ou numa linha da tabela para ver a obra.</p>}
            {obraSel && (
              <>
                <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, lineHeight: 1.2 }}>{obraSel.titulo}</h2>
                <span style={{ fontSize: 14, color: S.mudo }}>{[obraSel.tipo, obraSel.ano_lancamento, obraSel.uf, obraSel.distribuidora].filter(Boolean).join(" · ")}</span>
                <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "1fr auto", gap: "6px 12px", fontSize: 14.5 }}>
                  {MEDIDAS.map((m) => (
                    <React.Fragment key={m.id}>
                      <dt>{m.rotulo}</dt>
                      <dd style={{ margin: 0, fontFamily: FONTE_NUM, textAlign: "right" }}>{obraSel[m.id] == null ? "—" : fmtNum(obraSel[m.id], m.casas)}</dd>
                    </React.Fragment>
                  ))}
                </dl>
                {obraSel.publico_verificar && <p style={{ margin: 0, fontSize: 13.5, color: S.sinalTxt }}>Público a verificar: os relatórios diários somam {fmtNum(obraSel.publico_diario, 0)} espectadores, contra {fmtNum(obraSel.publico, 0)} registrados na fsa.db.</p>}
                {obraSel.captado_compartilhado && <p style={{ margin: 0, fontSize: 13.5, color: S.sinalTxt }}>O valor captado é de um projeto que cobre mais de uma obra.</p>}
                <span style={{ fontFamily: FONTE_NUM, fontSize: 12.5, color: S.mudo }}>CPB {obraSel.cpb}</span>
              </>
            )}
          </aside>
        </section>

        <Concentracao linhas={linhas} />
        <section aria-label="Tabela de obras" style={{ display: "flex", flexDirection: "column", gap: 10 }}>

          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 1640, fontSize: 14 }}>
              <caption style={{ position: "absolute", left: -9999 }}>Obras, com as medidas de cada base</caption>
              <thead>
                <tr style={{ borderBottom: `2px solid ${S.tinta}` }}>
                  {colunas.map(([id, r]) => (
                    <th key={id} scope="col" aria-sort={col === id ? (dir > 0 ? "ascending" : "descending") : "none"} style={{ textAlign: id === "titulo" || id === "uf" ? "left" : "right", padding: 0 }}>
                      <button type="button" onClick={() => { setOrdem([id, col === id ? -dir : id === "titulo" || id === "uf" ? 1 : -1]); setPagina(0); }}
                        style={{ minHeight: 44, width: "100%", padding: "6px 8px", border: "none", background: "transparent", fontFamily: FONTE_UI, fontWeight: 700, fontSize: 14, textAlign: "inherit", cursor: "pointer", color: S.tinta }}>
                        {r}{col === id ? (dir > 0 ? " ▲" : " ▼") : ""}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visiveis.map((o) => (
                  <tr key={o.cpb} onClick={() => setSel(o.cpb)} style={{ borderBottom: `1px solid ${S.linha}`, background: o.cpb === sel ? S.painel : "transparent", cursor: "pointer" }}>
                    <th scope="row" style={{ textAlign: "left", fontWeight: 600, padding: "8px" }}>{o.titulo}{o.publico_verificar && <span title="Público a verificar" aria-label="público a verificar" style={{ color: S.sinalTxt, marginLeft: 6 }}>⚠</span>}</th>
                    <td style={{ padding: "8px", textAlign: "right", fontFamily: FONTE_NUM }}>{o.ano_lancamento ?? "—"}</td>
                    <td style={{ padding: "8px", fontFamily: FONTE_NUM }}>{o.uf ?? "—"}</td>
                    {MEDIDAS.map((m) => <td key={m.id} style={{ padding: "8px", textAlign: "right", fontFamily: FONTE_NUM, color: o[m.id] == null ? S.hachura : S.tinta }}>{o[m.id] == null ? "—" : fmtNum(o[m.id], m.casas)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: "flex", gap: 12, alignItems: "center", fontSize: 14.5 }}>
            <button type="button" disabled={pg === 0} onClick={() => setPagina(pg - 1)} style={{ ...BTN_LEVE, opacity: pg === 0 ? 0.4 : 1 }}>← Anteriores</button>
            <span>Página {pg + 1} de {paginas}</span>
            <button type="button" disabled={pg >= paginas - 1} onClick={() => setPagina(pg + 1)} style={{ ...BTN_LEVE, opacity: pg >= paginas - 1 ? 0.4 : 1 }}>Seguintes →</button>
          </div>
        </section>
        <Notas itens={env?.dados?.ressalvas} />
      </Estado>
    </div>
  );
}

// ============ INDICADORES · o fundo: o que entra, o que sai e o que volta ============
const OBRAS = "Retorno das obras (investimentos)";

// Grade de 100 quadrados: cada um é 1% das receitas do período; o retorno das obras em destaque.
function Grade100({ parte, rotulo }) {
  const L = 22, G = 3, N = 10, W = N * L + (N - 1) * G;
  return (
    <svg viewBox={`0 0 ${W} ${W}`} role="img" aria-label={`${fmtNum(parte, 2)} de cada 100 reais: ${rotulo}.`} style={{ width: "100%", maxWidth: 280, height: "auto", display: "block" }}>
      {Array.from({ length: N * N }, (_, k) => {
        const x = (k % N) * (L + G), y = Math.floor(k / N) * (L + G);
        const f = Math.max(0, Math.min(1, parte - k));
        return (
          <g key={k}>
            <rect x={x} y={y} width={L} height={L} fill={CINZA_CONTEXTO} />
            {f > 0 && <rect x={x} y={y} width={L * f} height={L} fill={S.sinal} />}
          </g>
        );
      })}
    </svg>
  );
}

function FontesOrdenadas({ totais, total }) {
  const max = Math.max(1, ...totais.map((f) => f.mi));
  return (
    <>
    <p style={{ margin: "0 0 6px", fontSize: 13.5, color: S.mudo }}>Fontes ordenadas pela receita acumulada no período, da maior para a menor.</p>
    <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
      {totais.map((f) => {
        const on = f.fonte === OBRAS;
        return (
          <li key={f.fonte} style={{ display: "grid", gridTemplateColumns: "minmax(140px, 260px) 1fr auto", gap: 10, alignItems: "center", fontSize: 14 }}>
            <span style={{ fontWeight: on ? 700 : 400, lineHeight: 1.25 }}>{f.fonte}</span>
            <span aria-hidden="true" style={{ display: "block", height: 16, width: `${Math.max(0.4, (f.mi / max) * 100)}%`, background: on ? S.sinal : SERIE.fsa }} />
            <span style={{ fontFamily: FONTE_NUM, textAlign: "right", whiteSpace: "nowrap", fontWeight: on ? 700 : 400 }}>{fmtNum(f.mi, f.mi < 100 ? 1 : 0)} mi · {fmtNum((f.mi / total) * 100, 1)}%</span>
          </li>
        );
      })}
    </ul>
    </>
  );
}

function Fundo() {
  const { env, erro, carregando } = useEnvelope(() => SondaAPI.fundo());
  const d = env?.dados;
  const linhas = d?.linhas || [];
  const fontes = d?.fontes || [];
  const r = d?.resumo;
  const parteObras = r?.receita_total_mi ? (r.retorno_obras_mi / r.receita_total_mi) * 100 : null;
    const csv = () => baixarCSV("sonda_fsa_receitas.csv", ["ano", "fonte", "valor_R$_mi_correntes"],
    linhas.flatMap((l) => [...Object.entries(l.por_fonte_mi).map(([f, v]) => [l.ano, f, v]), [l.ano, "Contratado no ano (saída)", l.contratado_mi]]));
  const prov = env?.proveniencia;
  const citacao = `SONDA — Observatório de Dados e Políticas do Audiovisual (UFF). Receitas do Fundo Setorial do Audiovisual por fonte, ${r?.periodo}. Fonte: ${prov?.fonte || "fsa.db"} (Relatórios de Gestão do FSA). Consultado em ${hoje()}.`;
  const numero = (valor, legenda, cor) => (
    <div style={{ flex: "1 1 220px", borderTop: `4px solid ${cor || S.tinta}`, paddingTop: 10, display: "flex", flexDirection: "column", gap: 4 }}>
      <span style={{ fontFamily: FONTE_NUM, fontSize: 30, fontWeight: 600, lineHeight: 1.05 }}>{valor}</span>
      <span style={{ fontSize: 14.5, lineHeight: 1.4 }}>{legenda}</span>
    </div>
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, fontFamily: FONTE_UI }}>
      <TituloTela
        titulo={r ? <>O retorno das obras foi <span style={{ color: S.sinalTxt }}>{fmtNum(r.parte_obras_na_receita, 1)}%</span> das receitas do FSA entre {r.periodo.replace("–", " e ")}</> : "O que entra no fundo, o que sai e o que volta"}
        sub="Receitas anuais do Fundo Setorial do Audiovisual por fonte, extraídas dos Relatórios de Gestão, apresentadas ao lado do valor contratado em cada ano. A comparação dimensiona o peso do retorno das obras frente às receitas de natureza tributária, como a Condecine. Valores em R$ correntes.">
        {d && <button type="button" style={BTN_LEVE} onClick={csv}>Baixar CSV</button>}
        {d && <CopiarCitacao texto={citacao} />}
      </TituloTela>
      <Estado carregando={carregando && !env} erro={erro} vazio={!linhas.length} vazioMsg="Nenhuma receita disponível no momento.">
        {r && (
          <section aria-label="Resumo do período" style={{ display: "flex", flexWrap: "wrap", gap: "16px 32px" }}>
            {numero(`R$ ${fmtNum(r.retorno_obras_mi, 1)} mi`, `voltaram das obras (retorno de investimentos), ${r.periodo}`, S.sinal)}
            {numero(`R$ ${fmtNum(r.retorno_emprestimos_mi, 1)} mi`, "voltaram de empréstimos (outro mecanismo)", "#E8A39C")}
            {numero(`R$ ${fmtNum(r.contratado_mi, 0)} mi`, "contratados pelo FSA no mesmo período")}
            {numero(`R$ ${fmtNum(r.receita_total_mi, 0)} mi`, "de receita total do fundo no período")}
          </section>
        )}
        {r && r.receita_total_mi > 0 && (
          <section aria-labelledby="fundo-graf" style={{ display: "flex", flexWrap: "wrap", gap: "28px 48px", alignItems: "flex-start" }}>
            <div style={{ flex: "0 1 280px", display: "flex", flexDirection: "column", gap: 10 }}>
              <h2 id="fundo-graf" style={{ margin: 0, fontSize: 20, fontWeight: 700, lineHeight: 1.3 }}>
                De cada R$ 100 que entraram no fundo, <span style={{ color: S.sinalTxt }}>R$ {fmtNum(parteObras, 2)}</span> voltaram das obras
              </h2>
              <Grade100 parte={parteObras} rotulo="retorno das obras (investimentos)" />
              <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexWrap: "wrap", gap: "6px 16px", fontSize: 13.5 }}>
                <li style={{ display: "flex", alignItems: "center", gap: 6 }}><span aria-hidden="true" style={{ width: 12, height: 12, background: S.sinal, display: "inline-block" }} />retorno das obras</li>
                <li style={{ display: "flex", alignItems: "center", gap: 6 }}><span aria-hidden="true" style={{ width: 12, height: 12, background: CINZA_CONTEXTO, display: "inline-block" }} />demais receitas</li>
              </ul>
              <p style={{ margin: 0, fontSize: 13.5, color: S.mudo }}>Cada quadrado é 1% das receitas de {r.periodo} (R$ {fmtNum(r.receita_total_mi / 100, 0)} mi).</p>
            </div>
            <div style={{ flex: "1 1 460px", minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Receitas por fonte, {r.periodo} (R$ mi correntes)</h2>
              <FontesOrdenadas total={r.receita_total_mi} totais={fontes.map((f) => ({ fonte: f, mi: linhas.reduce((s, l) => s + (l.por_fonte_mi[f] || 0), 0) })).filter((f) => f.mi > 0).sort((a, b) => b.mi - a.mi)} />
              <p style={{ margin: 0, fontSize: 13.5, color: S.mudo }}>Retorno de empréstimos é outro mecanismo e não entra no destaque. O valor ano a ano, com o contratado, está na tabela abaixo.</p>
            </div>
          </section>
        )}
        <details>
          <summary style={{ cursor: "pointer", minHeight: 44, display: "inline-flex", alignItems: "center", color: S.sonar, fontWeight: 600, fontSize: 14.5 }}>Ver a tabela por fonte e ano</summary>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", minWidth: 720, fontSize: 14 }}>
              <caption style={{ textAlign: "left", fontSize: 13.5, color: S.mudo, padding: "6px 0" }}>R$ mi correntes.</caption>
              <thead><tr style={{ borderBottom: `2px solid ${S.tinta}` }}><th scope="col" style={{ textAlign: "left", padding: "8px 12px 8px 0" }}>Fonte</th>{linhas.map((l) => <th key={l.ano} scope="col" style={{ textAlign: "right", padding: "8px 0 8px 12px" }}>{l.ano}</th>)}</tr></thead>
              <tbody style={{ fontFamily: FONTE_NUM }}>
                {fontes.map((f) => (
                  <tr key={f} style={{ borderBottom: `1px solid ${S.linha}` }}>
                    <th scope="row" style={{ textAlign: "left", fontFamily: FONTE_UI, fontWeight: 500, padding: "8px 12px 8px 0" }}>{f}</th>
                    {linhas.map((l) => <td key={l.ano} style={{ textAlign: "right", padding: "8px 0 8px 12px" }}>{l.por_fonte_mi[f] == null ? "—" : fmtNum(l.por_fonte_mi[f], 1)}</td>)}
                  </tr>
                ))}
                <tr style={{ borderTop: `2px solid ${S.tinta}` }}>
                  <th scope="row" style={{ textAlign: "left", fontFamily: FONTE_UI, padding: "8px 12px 8px 0" }}>Receita total</th>
                  {linhas.map((l) => <td key={l.ano} style={{ textAlign: "right", padding: "8px 0 8px 12px", fontWeight: 600 }}>{fmtNum(l.receita_total_mi, 1)}</td>)}
                </tr>
                <tr style={{ borderBottom: `1px solid ${S.linha}` }}>
                  <th scope="row" style={{ textAlign: "left", fontFamily: FONTE_UI, padding: "8px 12px 8px 0" }}>Contratado no ano (saída)</th>
                  {linhas.map((l) => <td key={l.ano} style={{ textAlign: "right", padding: "8px 0 8px 12px" }}>{fmtNum(l.contratado_mi, 1)}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
        </details>
        <Notas itens={d?.ressalvas} />
      </Estado>
    </div>
  );
}

// ============ TERRITÓRIO: fomento do FSA e salas de exibição, por UF ============
// Cartograma de quadrados iguais: indica posição, não área. [coluna, linha] em grade 7 × 8.
const GRADE = {
  RR: [3, 1], AP: [5, 1],
  AM: [2, 2], PA: [4, 2], MA: [5, 2], CE: [6, 2], RN: [7, 2],
  AC: [1, 3], RO: [2, 3], MT: [3, 3], TO: [4, 3], PI: [5, 3], PE: [6, 3], PB: [7, 3],
  MS: [3, 4], GO: [4, 4], BA: [5, 4], AL: [6, 4], SE: [7, 4],
  DF: [4, 5], MG: [5, 5], ES: [6, 5],
  SP: [5, 6], RJ: [6, 6],
  PR: [5, 7],
  RS: [4, 8], SC: [5, 8],
};
// rampas monotônicas em luminosidade: a ordem se lê sem depender do matiz.
// rampas de um tom, validadas (claro: primeiro passo ≥ 2:1 sobre o fundo)
const RAMPA_FOMENTO = ["#86b6ef", "#5598e7", "#2a78d6", "#1c5cab", "#104281"];
const RAMPA_SALAS = ["#5cbd99", "#1f9e70", "#14805a", "#0c6244", "#06452f"];
const TEXTO_RAMPA = [S.tinta, S.tinta, "#FFFFFF", "#FFFFFF", "#FFFFFF"];
const binFomento = (v) => (v < 10 ? 0 : v < 30 ? 1 : v < 100 ? 2 : v < 300 ? 3 : 4);
const binSalas = (v) => (v < 1 ? 0 : v < 1.5 ? 1 : v < 2 ? 2 : v < 2.5 ? 3 : 4);
const HACHURA_VERIFICAR = `repeating-linear-gradient(135deg, ${S.hachura} 0 1px, ${S.papel} 1px 5px)`;

function SeletorMoeda({ moeda, aoMudar }) {
  const b = (valor, rotulo, primeiro) => (
    <button type="button" onClick={() => aoMudar(valor)} aria-pressed={moeda === valor}
      style={{ minHeight: 44, padding: "0 18px", border: `2px solid ${S.tinta}`, borderRight: primeiro ? "none" : `2px solid ${S.tinta}`, background: moeda === valor ? S.tinta : S.papel, color: moeda === valor ? S.papel : S.tinta, fontFamily: FONTE_UI, fontWeight: 700, fontSize: 15, cursor: "pointer" }}>
      {rotulo}
    </button>
  );
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px 16px" }}>
      <span id="rot-moeda-t" style={{ fontSize: 14.5, color: S.mudo }}>Valores em</span>
      <div role="group" aria-labelledby="rot-moeda-t" style={{ display: "flex" }}>
        {b("nominal", "R$ correntes", true)}
        {b("real", "R$ de 2024 (IPCA)", false)}
      </div>
    </div>
  );
}

function MapaUF({ titulo, subtitulo, ufs, ufSel, aoSel, texto, cor, legenda }) {
  return (
    <div style={{ flex: "0 0 374px", maxWidth: "100%", display: "flex", flexDirection: "column", gap: 14 }}>
      <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, lineHeight: 1.3 }}>
        {titulo}<br /><span style={{ color: S.mudo, fontWeight: 400, fontSize: 14.5 }}>{subtitulo}</span>
      </h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 50px)", gridTemplateRows: "repeat(8, 50px)", gap: 4 }}>
        {ufs.map((u) => {
          const pos = GRADE[u.sigla];
          if (!pos) return null;
          const c = cor(u);
          return (
            <button key={u.sigla} type="button" tabIndex={-1} onClick={() => aoSel(u.sigla)} onMouseEnter={() => aoSel(u.sigla)}
              aria-label={`${u.nome}: ${texto(u).aria}`}
              style={{ gridColumn: pos[0], gridRow: pos[1], background: c.bg, color: c.fg, boxShadow: u.sigla === ufSel ? `inset 0 0 0 4px ${S.sinal}` : "none", border: "none", padding: 0, cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 1, fontFamily: FONTE_NUM, lineHeight: 1.05 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{u.sigla}</span>
              <span style={{ fontSize: 12 }}>{texto(u).curto}</span>
            </button>
          );
        })}
      </div>
      <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexWrap: "wrap", gap: "6px 14px", fontFamily: FONTE_NUM, fontSize: 12, color: S.tinta }}>
        {legenda.map((l) => (
          <li key={l.rotulo} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span aria-hidden="true" style={{ width: 14, height: 14, display: "inline-block", boxSizing: "border-box", background: l.cor, border: `1px solid ${S.linha}` }} />{l.rotulo}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ——— Onde: barras divergentes (fomento − salas) e alcance dos filmes por UF ———
const COR_MENOS = "#e34948"; // polo oposto ao azul (par divergente validado azul ↔ vermelho)

function BarrasUF({ titulo, sub, linhas, valor, rotulo, cor, corSel = S.sinal, sel, aoSel, min, max, legenda, notas, rotuloEixo }) {
  const W = 560, lh = 20, E = 40, D = 64, T = 4, B = 40, H = T + linhas.length * lh + B;
  const x = (v) => E + ((v - min) / (max - min)) * (W - E - D);
  const passo = (max - min) / 4;
  const ticks = Array.from({ length: 5 }, (_, i) => Math.round((min + i * passo) * 10) / 10);
  const lido = linhas.find((r) => r.uf === sel);
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
      <h2 style={{ margin: 0, fontSize: 21, fontWeight: 700, lineHeight: 1.25 }}>{titulo}</h2>
      {sub && <p style={{ margin: 0, fontSize: 14.5, color: S.mudo }}>{sub}</p>}
      {lido && <p aria-live="polite" style={{ margin: 0, fontSize: 14.5 }}><strong>{lido.uf}</strong>: {rotulo(lido)}</p>}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${titulo}. Destaque: ${sel}.`} style={{ width: "100%", height: "auto", display: "block" }}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={T} y2={H - B + 4} stroke={v === 0 ? S.hachura : S.linha} strokeWidth={v === 0 ? 1.5 : 1} />
            <text x={x(v)} y={H - B + 18} textAnchor="middle" fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>{v > 0 && min < 0 ? "+" : ""}{fmtNum(v, 0)}</text>
          </g>
        ))}
        {rotuloEixo && <text x={(E + W - D) / 2} y={H - 1} textAnchor="middle" fontFamily={FONTE_UI} fontSize="12.5" fill={S.mudo}>{rotuloEixo}</text>}
        {linhas.map((r, i) => {
          const v = valor(r), on = r.uf === sel, y = T + i * lh;
          const x0 = x(Math.max(min, 0)), x1 = x(v);
          return (
            <g key={r.uf} onClick={() => aoSel(r.uf)} onMouseEnter={() => aoSel(r.uf)} style={{ cursor: "pointer" }}>
              <rect x={0} y={y} width={W} height={lh} fill={on ? S.painel : "transparent"} />
              <text x={E - 8} y={y + 14} textAnchor="end" fontFamily={FONTE_NUM} fontSize="12" fontWeight={on ? 700 : 400} fill={on ? S.tinta : S.mudo}>{r.uf}</text>
              <rect x={Math.min(x0, x1)} y={y + 3} width={Math.max(2, Math.abs(x1 - x0))} height={lh - 6} rx="2" fill={on ? corSel : cor(r)} fillOpacity={on ? 1 : 0.8} />
              {(on || i === 0 || i === linhas.length - 1) && (
                <text x={v >= 0 ? x1 + 6 : x1 - 6} y={y + 14} textAnchor={v >= 0 ? "start" : "end"} fontFamily={FONTE_UI} fontSize="12.5" fontWeight="700" fill={S.tinta}>
                  {min < 0 && v > 0 ? "+" : ""}{fmtNum(v, 1)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {legenda && <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", fontSize: 13.5, color: S.mudo }}>{legenda}</div>}
      <Notas rotulo="Como ler" itens={notas} />
    </section>
  );
}

function DiferencaFomentoSalas({ ufs, sel, aoSel }) {
  const linhas = ufs.filter((u) => u.parte_fomento != null && u.parte_salas != null)
    .map((u) => ({ ...u, uf: u.sigla, dif: u.parte_fomento - u.parte_salas })).sort((a, b) => b.dif - a.dif);
  if (!linhas.length) return null;
  const topo = linhas[0], m = Math.ceil(Math.max(...linhas.map((r) => Math.abs(r.dif))) / 5) * 5;
  const sw = (c, t) => <span key={t} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 2, background: c, display: "inline-block" }} />{t}</span>;
  return (
    <BarrasUF titulo={<>{topo.uf} recebe <span style={{ color: S.sinalTxt }}>{fmtNum(topo.dif, 1)} pontos</span> a mais do fomento do que tem das salas</>}
      linhas={linhas} valor={(r) => r.dif} min={-m} max={m} sel={sel} aoSel={aoSel}
      cor={(r) => (r.dif >= 0 ? SERIE.fsa : COR_MENOS)} corSel={S.tinta} rotuloEixo="pontos percentuais"
      rotulo={(r) => `${fmtNum(r.parte_fomento, 1)}% do fomento e ${fmtNum(r.parte_salas, 1)}% das salas: ${r.dif > 0 ? "+" : ""}${fmtNum(r.dif, 1)} pontos`}
      legenda={[sw(SERIE.fsa, "mais fomento que salas"), sw(COR_MENOS, "mais salas que fomento")]}
      notas={["Parte do fomento do FSA (desde 2009) menos parte das salas do país, em pontos percentuais.",
        "Zero significa que a UF recebe do fomento a mesma parte que tem das salas.",
        "UF do fomento é a sede da produtora proponente, não o local da filmagem."]} />
  );
}

// preposição com o nome de cada UF: "ao Rio de Janeiro", "à Bahia", "a São Paulo".
const PREP_UF = {
  AC: "ao", AP: "ao", AM: "ao", CE: "ao", DF: "ao", ES: "ao", MA: "ao", MT: "ao", MS: "ao", PA: "ao", PR: "ao",
  PI: "ao", RJ: "ao", RN: "ao", RS: "ao", TO: "ao", BA: "à", PB: "à",
};

function AlcancePorUF({ alcance, nomes, sel, aoSel }) {
  if (!alcance?.ufs?.length) return null;
  const linhas = alcance.ufs, topo = linhas[0], lido = linhas.find((r) => r.uf === sel) || linhas[linhas.length - 1];
  const nome = (uf) => `${PREP_UF[uf] || "a"} ${nomes[uf] || uf}`;
  return (
    <BarrasUF titulo={<>{lido.uf === topo.uf ? "" : "Só "}<span style={{ color: S.sinalTxt }}>{fmtNum(lido.parte, 1)}%</span> dos filmes brasileiros lançados de {alcance.de} a {alcance.ate} chegaram {nome(lido.uf)}{lido.uf === topo.uf ? "" : `; ${nome(topo.uf)}, ${fmtNum(topo.parte, 0)}%`}</>}
      linhas={linhas} valor={(r) => r.parte} min={0} max={100} sel={sel} aoSel={aoSel}
      cor={() => SERIE.fsa} rotuloEixo={`% dos ${fmtNum(alcance.filmes, 0)} filmes`}
      rotulo={(r) => `${fmtNum(r.filmes, 0)} de ${fmtNum(alcance.filmes, 0)} filmes (${fmtNum(r.parte, 1)}%)`}
      notas={[`Obras brasileiras com primeira exibição entre ${alcance.de} e ${alcance.ate} nos relatórios diários de bilheteria (RIDAB).`,
        "Uma obra chegou à UF se teve ao menos uma sessão com público lá; não mede quanto tempo ficou em cartaz."]} />
  );
}

function Territorio() {
  const [moeda, setMoeda] = useState("real");
  const [uf, setUf] = useState("RJ");
  const { env, erro, carregando } = useEnvelope(() => SondaAPI.territorio({ moeda }), [moeda]);
  const d = env?.dados;
  const ufs = d?.ufs || [];
  const sel = ufs.find((u) => u.sigla === uf) || ufs[0];
  const conc = d?.concentracao;
  const ressalvas = d?.ressalvas || [];
  const unidade = d?.unidade || "";

  const linhaDl = (rotulo, valor) => (
    <React.Fragment key={rotulo}>
      <dt style={{ color: S.tinta, fontSize: 15 }}>{rotulo}</dt>
      <dd style={{ margin: 0, fontFamily: FONTE_NUM, fontWeight: 600, fontSize: 17, textAlign: "right" }}>{valor}</dd>
    </React.Fragment>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 28, fontFamily: FONTE_UI }}>
      <TituloTela
        titulo={conc ? <>{conc.ufs.join(" e ")} têm <span style={{ color: S.sinalTxt }}>{fmtNum(conc.parte_salas, 0)}%</span> das salas e <span style={{ color: S.sinalTxt }}>{fmtNum(conc.parte_fomento, 0)}%</span> do fomento</> : "Onde está o fomento e onde estão as salas"}
        sub="Distribuição do fomento do FSA entre as unidades da federação, desde 2009, segundo a UF da produtora proponente, comparada à oferta de salas de cinema por habitante. Selecione uma UF para consultar os seus valores.">
        <SeletorMoeda moeda={moeda} aoMudar={setMoeda} />
        <button type="button" style={BTN_LEVE} onClick={() => baixarCSV("sonda_territorio.csv",
          ["uf", "nome", "contratos", `fomento_${unidade}`, "parte_fomento_%", "salas", "parte_salas_%", "populacao", "salas_por_100mil", "fomento_por_habitante_R$", "verificar"],
          ufs.map((u) => [u.sigla, u.nome, u.contratos, u.fomento_mi, u.parte_fomento, u.salas, u.parte_salas, u.populacao, u.salas_por_100mil, u.fomento_por_habitante, u.verificar]))}>Baixar CSV</button>
      </TituloTela>

      <Estado carregando={carregando} erro={erro} vazio={!sel} vazioMsg="Nenhum dado territorial disponível. Verifique se a base FSA está instalada.">
        {sel && (
          <section style={{ display: "flex", flexWrap: "wrap", gap: "40px 56px", alignItems: "flex-start" }}>
            <div style={{ flex: "0 1 788px", minWidth: 0, display: "flex", flexWrap: "wrap", gap: "36px 40px", alignItems: "flex-start" }}>
              <MapaUF titulo="Fomento do FSA" subtitulo={unidade} ufs={ufs} ufSel={sel.sigla} aoSel={setUf}
                texto={(u) => ({ curto: fmtNum(u.fomento_mi, 0), aria: `${fmtNum(u.fomento_mi, 1)} ${unidade} de fomento` })}
                cor={(u) => ({ bg: RAMPA_FOMENTO[binFomento(u.fomento_mi)], fg: TEXTO_RAMPA[binFomento(u.fomento_mi)] })}
                legenda={[["<10", 0], ["10–30", 1], ["30–100", 2], ["100–300", 3], ["≥300", 4]].map(([rotulo, i]) => ({ rotulo, cor: RAMPA_FOMENTO[i] }))} />
              <MapaUF titulo="Salas por 100 mil habitantes" subtitulo={`média nacional: ${fmtNum(d.media_nacional_salas_100mil, 2)}`} ufs={ufs} ufSel={sel.sigla} aoSel={setUf}
                texto={(u) => (u.verificar ? { curto: "?", aria: "população a verificar" } : { curto: fmtNum(u.salas_por_100mil, 2), aria: `${fmtNum(u.salas_por_100mil, 2)} salas por 100 mil habitantes` })}
                cor={(u) => (u.verificar ? { bg: HACHURA_VERIFICAR, fg: S.tinta } : { bg: RAMPA_SALAS[binSalas(u.salas_por_100mil)], fg: TEXTO_RAMPA[binSalas(u.salas_por_100mil)] })}
                legenda={[["<1,0", 0], ["1,0–1,5", 1], ["1,5–2,0", 2], ["2,0–2,5", 3], ["≥2,5", 4]].map(([rotulo, i]) => ({ rotulo, cor: RAMPA_SALAS[i] })).concat([{ rotulo: "a verificar", cor: HACHURA_VERIFICAR }])} />
            </div>

            <div style={{ flex: "1 1 300px", minWidth: 0, display: "flex", flexDirection: "column", gap: 28 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label htmlFor="uf-sel" style={{ fontSize: 14.5, color: S.mudo }}>UF</label>
                <select id="uf-sel" value={sel.sigla} onChange={(e) => setUf(e.target.value)} style={{ minHeight: 48, border: `2px solid ${S.tinta}`, background: S.papel, padding: "0 12px", fontFamily: FONTE_UI, fontWeight: 600, fontSize: 16, color: S.tinta }}>
                  {ufs.map((u) => <option key={u.sigla} value={u.sigla}>{u.sigla} · {u.nome}</option>)}
                </select>
              </div>

              <div style={{ borderTop: `4px solid ${S.tinta}`, paddingTop: 16, display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
                  <span style={{ fontWeight: 800, fontStretch: "62%", fontSize: 104, lineHeight: 0.82, color: S.sinal }}>{sel.sigla}</span>
                  <span style={{ fontWeight: 700, fontSize: 20, lineHeight: 1.2 }}>{sel.nome}</span>
                </div>
                <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "1fr auto", gap: "10px 16px", alignItems: "baseline" }}>
                  {linhaDl(`Fomento FSA, ${unidade}`, fmtNum(sel.fomento_mi, 1))}
                  {linhaDl("Parte do fomento do país", `${fmtNum(sel.parte_fomento, 1)}%`)}
                  {linhaDl("Contratos", fmtNum(sel.contratos, 0))}
                  {linhaDl("Fomento por habitante, R$", fmtNum(sel.fomento_por_habitante, 1))}
                  {linhaDl("Salas", fmtNum(sel.salas, 0))}
                  {linhaDl("Parte das salas do país", `${fmtNum(sel.parte_salas, 1)}%`)}
                  {linhaDl("Salas por 100 mil hab.", sel.verificar ? `${fmtNum(sel.salas_por_100mil, 2)} (a verificar)` : fmtNum(sel.salas_por_100mil, 2))}
                </dl>
                {sel.verificar && (
                  <p role="note" style={{ margin: 0, border: `2px solid ${S.sinalTxt}`, padding: "12px 14px", fontSize: 14.5, lineHeight: 1.45 }}>
                    <strong style={{ color: S.sinalTxt }}>A verificar.</strong> {sel.verificar}
                  </p>
                )}
              </div>

            </div>
          </section>
        )}

        {sel && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(460px, 100%), 1fr))", gap: "32px 48px", alignItems: "start", borderTop: `1px solid ${S.linha}`, paddingTop: 24 }}>
            <DiferencaFomentoSalas ufs={ufs} sel={sel.sigla} aoSel={setUf} />
            <AlcancePorUF alcance={d?.alcance} nomes={Object.fromEntries(ufs.map((u) => [u.sigla, u.nome]))} sel={sel.sigla} aoSel={setUf} />
          </div>
        )}
        <Notas itens={ressalvas} />
      </Estado>
    </div>
  );
}

// ============ LIGAÇÕES: do contrato do FSA à obra e à bilheteria ============
const CHAVES_COLUNAS = ["Tabela", "CNPJ", "CPB", "Nº contrato", "SALIC", "Município", "Ano"];
// FSA verificada em 2026-12-22; RIDAB em 2026-11-02, RIDAB@6c5e6ae (docs/RIDAB_INVENTARIO.md).
const CHAVES = [
  ["■ FSA · contratos", "● sim", null, "● sim", "○ não", "± só nome", "● DOU"],
  ["■ FSA · ponte contrato↔CPB", "○ não", "● sim", "● sim", "○ não", "○ não", "○ não"],
  ["■ FSA · bilheteria (conj. 28)", "● distribuidora", "● sim", "○ não", "○ não", "○ não", "● lançamento"],
  ["■ FSA · exibições no SCB (LAI)", "○ não", "● sim", "○ não", "○ não", "○ não", "● 1ª exibição"],
  ["■ FSA · listagem de filmes lançados", "○ não", "● sim", "○ não", "○ não", "○ não", "● lançamento"],
  ["■ FSA · retorno por contrato (LAI)", "○ não", "● sim", "● sim", "○ não", "○ não", "● 1ª exibição"],
  ["▲ RIDAB · agentes econômicos", "● sim", "○ não", "○ não", "○ não", "● código IBGE", "● registro"],
  ["▲ RIDAB · renúncia fiscal", "● sim", "○ não", "○ não", "● sim", "± só nome", "● aprovação"],
  ["▲ RIDAB · obras com fomento indireto", "○ não", "● sim", "○ não", "● sim", "○ não", "○ não"],
  ["▲ RIDAB · projetos FSA", "● sim", "○ não", "○ não", "○ não", "○ não", "● DOU"],
];

function Salto({ n, tipo, titulo, chave, fonte, children, ausente }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "20px 40px", padding: "28px 0", borderBottom: ausente ? `2px solid ${S.tinta}` : `1px solid ${S.linha}` }}>
      <div style={{ flex: "0 0 260px", maxWidth: "100%", display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={{ fontSize: 14, fontWeight: 600, color: ausente ? S.sinalTxt : S.mudo }}>{tipo}</span>
        <h2 style={{ margin: 0, fontWeight: 700, fontSize: 24, lineHeight: 1.15 }}>{titulo}</h2>
        <span style={{ fontSize: 14.5, color: S.mudo }}>{chave}</span>
      </div>
      <div style={{ flex: "1 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }}>{children}</div>
    </div>
  );
}

function Segmento({ peso, fundo, cor, grande, pequeno, hachura }) {
  return (
    <div style={{ flex: `${peso} 1 0`, minWidth: 0, background: fundo, color: cor, display: "flex", flexDirection: "column", justifyContent: "center", padding: peso < 3 ? 0 : "0 16px", fontFamily: FONTE_NUM }}>
      {grande && (hachura
        ? <span style={{ alignSelf: "flex-start", background: S.papel, color: S.tinta, padding: "0 8px" }}><span style={{ fontSize: 22, fontWeight: 600 }}>{grande}</span> <span style={{ fontSize: 13 }}>{pequeno}</span></span>
        : <><span style={{ fontSize: 22, fontWeight: 600 }}>{grande}</span><span style={{ fontSize: 13 }}>{pequeno}</span></>)}
    </div>
  );
}

// Linha da parte de contratos sem obra; os dois últimos anos ficam "em aberto" (obras ainda sem lançamento).
const ANOS_EM_ABERTO = 2;

function SemObraPorAno({ porAno }) {
  const [sob, setSob] = useState(null);
  if (porAno.length < 2) return null;
  const W = 640, H = 280, E = 40, D = 28, T = 30, B = 28;
  const a0 = porAno[0].ano, a1 = porAno[porAno.length - 1].ano, corte = a1 - ANOS_EM_ABERTO + 1;
  const topo = Math.max(80, Math.ceil(Math.max(...porAno.map((a) => a.parte_sem_obra)) / 20) * 20);
  const x = (a) => E + ((a - a0) / (a1 - a0)) * (W - E - D), y = (v) => T + (H - T - B) * (1 - v / topo);
  const pts = (l) => l.map((a) => `${x(a.ano)},${y(a.parte_sem_obra)}`).join(" ");
  const fechados = porAno.filter((a) => a.ano < corte), abertos = porAno.filter((a) => a.ano >= corte - 1);
  const passo = (W - E - D) / (a1 - a0);
  const lido = porAno.find((a) => a.ano === sob);
  const ultimoFechado = fechados[fechados.length - 1];
  const parte = (l) => (l.reduce((s, a) => s + a.sem_obra, 0) / Math.max(1, l.reduce((s, a) => s + a.contratos, 0))) * 100;
  const emAberto = porAno.filter((a) => a.ano >= corte);
  return (
    <>
      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, lineHeight: 1.3 }}><span style={{ color: S.sinalTxt }}>{fmtNum(parte(emAberto), 0)}%</span> dos contratos de {corte}–{a1} ainda não têm obra identificada; nos anos anteriores, {fmtNum(parte(fechados), 0)}%</h2>
      <p aria-live="polite" style={{ margin: 0, fontSize: 14.5, minHeight: 22 }}>
        {lido
          ? <><strong>{lido.ano}</strong>: {fmtNum(lido.parte_sem_obra, 1)}% sem obra — {fmtNum(lido.sem_obra, 0)} de {fmtNum(lido.contratos, 0)} contratos{lido.ano >= corte ? " (em aberto)" : ""}</>
          : <span style={{ color: S.mudo }}>Passe o cursor sobre um ano para ver o número de contratos.</span>}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Porcentagem de contratos sem obra, de ${a0} a ${a1}; ${ultimoFechado.ano}: ${fmtNum(ultimoFechado.parte_sem_obra, 1)}%; ${corte} em diante em aberto.`}
        style={{ width: "100%", height: "auto", display: "block" }} onMouseLeave={() => setSob(null)}>
        <rect x={x(corte) - passo / 2} y={T - 22} width={W - D - x(corte) + passo / 2} height={H - B - T + 22} fill={S.linha} fillOpacity={0.45} />
        <text x={x(corte) - passo / 2 + 6} y={T - 8} fontFamily={FONTE_UI} fontSize="12.5" fontWeight="700" fill={S.mudo}>em aberto</text>
        {Array.from({ length: topo / 20 + 1 }, (_, i) => i * 20).map((v) => (
          <g key={v}>
            <line x1={E} x2={W - D} y1={y(v)} y2={y(v)} stroke={S.linha} />
            <text x={E - 8} y={y(v) + 4} textAnchor="end" fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>{v}%</text>
          </g>
        ))}
        {porAno.filter((a) => (a.ano - a0) % 3 === 0 || a.ano === a1).map((a) => (
          <text key={a.ano} x={x(a.ano)} y={H - 8} textAnchor="middle" fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>{a.ano}</text>
        ))}
        {sob != null && <line x1={x(sob)} x2={x(sob)} y1={T} y2={H - B} stroke={S.hachura} />}
        <polyline points={pts(fechados)} fill="none" stroke={S.tinta} strokeWidth={2.5} strokeLinejoin="round" />
        <polyline points={pts(abertos)} fill="none" stroke={S.tinta} strokeWidth={2} strokeDasharray="5 4" />
        {porAno.map((a) => (
          <circle key={a.ano} cx={x(a.ano)} cy={y(a.parte_sem_obra)} r={a.ano === sob ? 5 : 3} fill={a.ano >= corte ? S.papel : S.tinta} stroke={S.tinta} strokeWidth={1.5} />
        ))}
        {porAno.map((a) => (
          <rect key={`h${a.ano}`} x={x(a.ano) - passo / 2} y={T} width={passo} height={H - T - B} fill="transparent"
            onMouseEnter={() => setSob(a.ano)} onClick={() => setSob(a.ano)} style={{ cursor: "crosshair" }} />
        ))}
      </svg>
      <p style={{ margin: 0, fontSize: 14, color: S.mudo }}>Ano do contrato. Trecho tracejado: contratos de {corte} em diante, muitos de obras que ainda não foram lançadas — a parte sem obra desses anos deve cair à medida que elas chegarem às salas. O tempo não explica tudo: anos já fechados também variam muito. Anos com poucos contratos oscilam mais.</p>
    </>
  );
}

function Ligacoes({ ir }) {
  const { env, erro, carregando } = useEnvelope(() => SondaAPI.funil());
  const d = env?.dados;
  const seg = d?.salto_contrato_obra?.segmentos;
  const ob = d?.salto_obra_bilheteria;
  const metodos = d?.salto_contrato_obra?.metodos || [];
  const nMetodo = (m) => metodos.filter((x) => x.metodo === m).reduce((s, x) => s + x.contratos, 0);
  const porAno = d?.por_ano || [];
  const maxChamada = Math.max(1, ...(d?.por_chamada || []).map((c) => c.sem_obra));
  const ausente = d?.elo_ausente;
  const f0 = (v) => fmtNum(v, 0);
  const f1 = (v) => fmtNum(v, 1);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 28, fontFamily: FONTE_UI }}>
      <TituloTela
        titulo={seg ? <><span style={{ color: S.sinalTxt }}>{f0(seg.sem_obra.parte)}%</span> dos contratos do FSA ainda não têm obra identificada</> : "O que chega às telas"}
        sub={d?.contratos ? `Percurso dos contratos do FSA até as salas de exibição: em que medida cada contrato se liga a uma obra identificada e cada obra a registros de bilheteria. Universo de ${f0(d.contratos.total)} contratos, R$ ${fmtNum(d.contratos.valor_mi / 1000, 2)} bi em valores correntes.` : null}>
        {d && <button type="button" style={BTN_LEVE} onClick={() => baixarCSV("sonda_contratos_sem_obra_por_ano.csv", ["ano", "contratos", "sem_obra", "parte_sem_obra_%"], porAno.map((a) => [a.ano, a.contratos, a.sem_obra, a.parte_sem_obra]))}>Baixar CSV</button>}
      </TituloTela>

      <Estado carregando={carregando} erro={erro} vazio={!d} vazioMsg="Nenhum dado disponível. Verifique se a base FSA está instalada.">
        {d && (
          <>
            <section aria-label="Os três saltos" style={{ display: "flex", flexDirection: "column" }}>
              <Salto tipo="Etapa 1" titulo="Do contrato à obra" chave="ligados pelo número do contrato ou por título e produtora">
                <div style={{ display: "flex", height: 76, border: `2px solid ${S.tinta}` }}>
                  <Segmento peso={seg.seguro.parte} fundo={S.tinta} cor="#FFFFFF" grande={f0(seg.seguro.contratos)} pequeno={`com obra · ${f1(seg.seguro.parte)}%`} />
                  <Segmento peso={Math.max(seg.ambiguo.parte, 0.4)} fundo={`repeating-linear-gradient(135deg, ${S.tinta} 0 2px, ${S.papel} 2px 5px)`} />
                  <Segmento peso={seg.sem_obra.parte} fundo={S.sinal} cor={S.tinta} grande={f0(seg.sem_obra.contratos)} pequeno={`sem obra · ${f1(seg.sem_obra.parte)}%`} />
                </div>
                <Notas rotulo="Como a ligação é feita" itens={[
                  `${f0(nMetodo("num_contrato") + nMetodo("num_contrato_lai"))} contratos ligam pelo número do contrato (confiança 1,00) e ${f0(nMetodo("titulo_cnpj"))} por título e produtora iguais (0,95).`,
                  `Os ${f0(seg.ambiguo.contratos)} com vínculo não confirmado (0,60) ficam fora das análises: mesmo título com outra produtora, ou mais de uma obra possível.`,
                  `Em R$ mi correntes: com obra ${fmtNum(seg.seguro.valor_mi, 1)}; vínculo não confirmado ${fmtNum(seg.ambiguo.valor_mi, 1)}; sem obra ${fmtNum(seg.sem_obra.valor_mi, 1)}.`,
                ]} />
              </Salto>

              <Salto tipo="Etapa 2" titulo="Da obra à bilheteria" chave="ligadas pelo certificado da obra (CPB)">
                <div style={{ display: "flex", height: 76, border: `2px solid ${S.tinta}` }}>
                  <Segmento peso={ob.parte_com_bilheteria} fundo={S.tinta} cor="#FFFFFF" grande={f0(ob.com_bilheteria)} pequeno={`com bilheteria · ${f1(ob.parte_com_bilheteria)}%`} />
                  <Segmento peso={100 - ob.parte_com_bilheteria} fundo={HACHURA_VAZIO} grande={f0(ob.sem_bilheteria)} pequeno={`sem bilheteria · ${f1(100 - ob.parte_com_bilheteria)}%`} hachura />
                </div>
                <Notas rotulo="Por que há obras sem bilheteria" itens={[
                  `De ${f0(ob.obras_com_vinculo_seguro)} obras identificadas, ${f0(ob.com_bilheteria)} constam na base de bilheteria da ANCINE, que só registra cinema.`,
                  "Hipótese para as demais, não verificada: obras de TV ou de vídeo sob demanda, ou ainda sem lançamento em sala.",
                ]} />
              </Salto>

              <Salto tipo="Etapa 3 · falta uma base" titulo="Da obra ao município de exibição" chave="nenhuma base reunida aqui responde a isto" ausente>
                <div style={{ border: `2px dashed ${S.sinalTxt}`, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
                  <p style={{ margin: 0, fontSize: 20, lineHeight: 1.3, fontWeight: 700 }}>{ausente.pergunta}</p>
                  <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>
                    Base candidata: {ausente.candidato.base}, tabela de bilheteria por município, filme e ano ({f0(ausente.candidato.linhas)} linhas). {ausente.candidato.observacao}
                  </p>
                  <button type="button" onClick={() => ir("cruzar/encadear")} style={{ alignSelf: "flex-start", minHeight: 44, padding: "0 20px", border: `2px solid ${S.tinta}`, background: S.papel, color: S.tinta, fontFamily: FONTE_UI, fontWeight: 700, fontSize: 15, cursor: "pointer" }}>Ver em Cruzar bases →</button>
                </div>
              </Salto>
            </section>

            <section style={{ display: "flex", flexWrap: "wrap", gap: "40px 56px", alignItems: "flex-start" }}>
              <div style={{ flex: "1 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }}>
                <SemObraPorAno porAno={porAno} />
              </div>

              <div style={{ flex: "1 1 440px", minWidth: 0, display: "flex", flexDirection: "column", gap: 32 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Chamadas com mais contratos sem obra</h2>
                  <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
                    {d.por_chamada.map((c) => (
                      <li key={c.chamada} style={{ display: "grid", gridTemplateColumns: "140px 1fr 96px", gap: 12, alignItems: "center", fontSize: 14.5 }}>
                        <span style={{ fontWeight: 600 }}>{c.chamada}</span>
                        <span aria-hidden="true" style={{ display: "block", height: 18, width: `${(c.sem_obra / maxChamada) * 100}%`, background: S.tinta }} />
                        <span style={{ fontFamily: FONTE_NUM, fontWeight: 600, textAlign: "right" }}>{f0(c.sem_obra)} · {f0(c.parte_sem_obra)}%</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Maiores contratos sem obra</h2>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 420, fontSize: 14.5 }}>
                      <caption style={{ textAlign: "left", fontSize: 13.5, color: S.mudo, paddingBottom: 8 }}>Em R$ mi correntes.</caption>
                      <thead><tr style={{ borderBottom: `2px solid ${S.tinta}` }}>{["Projeto", "Proponente", "UF", "Ano", "R$ mi"].map((h) => <th key={h} scope="col" style={{ textAlign: "left", padding: "8px 12px 8px 0", fontWeight: 700 }}>{h}</th>)}</tr></thead>
                      <tbody>
                        {d.maiores_sem_obra.map((m) => (
                          <tr key={m.projeto} style={{ borderBottom: `1px solid ${S.linha}` }}>
                            <th scope="row" style={{ textAlign: "left", fontWeight: 600, padding: "8px 12px 8px 0" }}>{m.projeto}</th>
                            <td style={{ padding: "8px 12px 8px 0" }}>{m.proponente}</td>
                            <td style={{ padding: "8px 12px 8px 0", fontFamily: FONTE_NUM }}>{m.uf || "sem UF"}</td>
                            <td style={{ padding: "8px 12px 8px 0", fontFamily: FONTE_NUM }}>{m.ano}</td>
                            <td style={{ padding: "8px 0", fontFamily: FONTE_NUM }}>{fmtNum(m.valor_mi, 1)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </section>

            <Notas itens={d.ressalvas} />
          </>
        )}
      </Estado>
    </div>
  );
}

// ============ CRUZAR · o que cruza com o quê (chaves de cada tabela) ============
function Chaves() {
  const { env } = useEnvelope(() => SondaAPI.funil());
  const parte = env?.dados?.salto_contrato_obra?.segmentos?.seguro?.parte;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, fontFamily: FONTE_UI }}>
      <TituloTela titulo="Chaves entre bases" sub="Duas bases só podem ser cruzadas quando compartilham um identificador, como o CPB da obra, o CNPJ do agente ou o número do contrato. A matriz indica, para cada base, quais chaves ela contém: ● contém · ± contém em parte · ○ não contém." />
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 860, fontSize: 15 }}>
          <caption style={{ position: "absolute", left: -9999 }}>Identificadores presentes em cada tabela</caption>
          <thead><tr style={{ borderBottom: `2px solid ${S.tinta}` }}>{CHAVES_COLUNAS.map((h) => <th key={h} scope="col" style={{ textAlign: "left", padding: "10px 12px 10px 0", fontWeight: 700 }}>{h}</th>)}</tr></thead>
          <tbody style={{ fontFamily: FONTE_NUM, fontSize: 14 }}>
            {CHAVES.map((linha) => (
              <tr key={linha[0]} style={{ borderBottom: `1px solid ${S.linha}` }}>
                <th scope="row" style={{ textAlign: "left", fontFamily: FONTE_UI, fontSize: 15, fontWeight: 600, padding: "12px 12px 12px 0" }}>{linha[0]}</th>
                {linha.slice(1).map((c, j) => <td key={j} style={{ padding: "12px 12px 12px 0" }}>{c ?? (parte == null ? "±" : `± ${fmtNum(parte, 1)}%`)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "16px 40px" }}>
        {[["91,5%", "dos contratos do FSA até 2024 ganham o município da produtora, pelo CNPJ (4.094 de 4.473, base de novembro de 2026)."],
          ["89,1%", "das obras com incentivo fiscal ganham o valor captado, pelo número SALIC (2.780 de 3.120)."]].map(([n, x]) => (
          <div key={n} style={{ flex: "1 1 280px", display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontFamily: FONTE_NUM, fontSize: 30, fontWeight: 600, lineHeight: 1.05 }}>{n}</span>
            <span style={{ fontSize: 14.5, lineHeight: 1.45 }}>{x}</span>
          </div>
        ))}
      </div>
      <Notas itens={["Verificado em 2026-11-02 sobre a fsa.db e a revisão fixada do RIDAB (docs/RIDAB_INVENTARIO.md).", "O município vem do cadastro atual de agentes, não da data do contrato."]} />
    </div>
  );
}

// ============ CATÁLOGO: as bases agregadas, cada uma na sua língua ============
const ORDEM = {
  1: "Coletada da fonte pela Sonda",
  2: "Base de pesquisa",
  3: "Dados oficiais organizados por terceiros",
};
const NOME_BASE = { mapa_cultural: "Mapa Cultural", oca: "OCA", fsa: "FSA", ridab: "RIDAB" };
const DESCRICAO_BASE = {
  mapa_cultural: "Agentes culturais de cinema coletados da rede de mapas do Ministério da Cultura.",
  oca: "Salas de exibição registradas na ANCINE, publicadas pelo Observatório Brasileiro do Cinema.",
  fsa: "Base de pesquisa sobre o fomento do Fundo Setorial do Audiovisual: fatos, dimensões e visões, com as ressalvas de cada coluna.",
  ridab: "Repositório Independente dos Dados do Audiovisual Brasileiro: dados oficiais da ANCINE e do IBGE, organizados por terceiros.",
};

function citacao(nome, p) {
  const hoje = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
  return `SONDA. Observatório de Dados e Políticas do Audiovisual (UFF). ${nome}. Versão: ${p.instancia_versao || "—"}. `
    + (p.autoria ? `Dados: ${p.autoria}${p.licenca ? `, ${p.licenca}` : ""}. ` : "")
    + `Integridade (sha256): ${p.fixity || "—"}. Acesso em: ${hoje}.`;
}

const LINK_BASE = {
  fsa: { href: "https://github.com/isaac-pipcode/sonda/releases/download/fsa.db-2026-12-22/fsa.db", rotulo: "Baixar a base (SQLite, 10 MB)" },
  ridab: { href: "https://huggingface.co/datasets/riabr-dados/riab", rotulo: "Abrir no Hugging Face" },
};

function BaseCatalogo({ b, snaps }) {
  const nome = NOME_BASE[b.base] || b.base;
  // proveniência: a que a API envia por base (FSA, RIDAB) ou o snapshot mais recente (bases coletadas).
  const s0 = snaps[0];
  const p = b.proveniencia || (s0 ? { fonte: s0.fonte, instancia_versao: s0.instancia_versao, fixity: s0.fixity, regime_retencao: s0.politica_retencao?.regime } : null);
  const link = LINK_BASE[b.base] || { href: SondaAPI.urlRaw(b.base), rotulo: "Baixar os registros (JSON)" };
  const linha = (rotulo, valor, mono) => valor == null || valor === "" ? null : (
    <React.Fragment key={rotulo}>
      <dt style={{ color: S.mudo, fontSize: 14 }}>{rotulo}</dt>
      <dd style={{ margin: 0, fontFamily: mono ? FONTE_NUM : FONTE_UI, fontSize: mono ? 13 : 14.5, wordBreak: "break-all" }}>{valor}</dd>
    </React.Fragment>
  );
  return (
    <li style={{ border: `1px solid ${S.linha}`, borderTop: `4px solid ${S.tinta}`, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
      <span style={{ fontSize: 13.5, color: S.mudo }}>{ORDEM[b.ordem] || ""}</span>
      <h2 style={{ margin: 0, fontWeight: 800, fontStretch: "68%", fontSize: 30, lineHeight: 1 }}>{nome}</h2>
      <p style={{ margin: 0, fontSize: 15, lineHeight: 1.45 }}>{DESCRICAO_BASE[b.base] || ""}</p>
      <p style={{ margin: 0, display: "flex", alignItems: "baseline", gap: 8 }}>
        <span style={{ fontFamily: FONTE_NUM, fontSize: 26, fontWeight: 600, lineHeight: 1 }}>{fmtNum(b.n_registros, 0)}</span>
        <span style={{ fontSize: 14.5, color: S.mudo }}>{b.unidade_registro || "registros"}{(b.base === "mapa_cultural" || b.base === "oca") && b.n_registros <= 20 ? " (amostra de exemplo)" : ""}</span>
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginTop: "auto" }}>
        <a href={link.href} target="_blank" rel="noreferrer" style={{ ...BTN_LEVE, display: "inline-flex", alignItems: "center", textDecoration: "none", background: S.tinta, color: S.papel }}>{link.rotulo}</a>
        {p && <CopiarCitacao texto={citacao(nome, p)} />}
      </div>
      {p && (
        <details style={{ fontSize: 14.5 }}>
          <summary style={{ cursor: "pointer", minHeight: 44, display: "inline-flex", alignItems: "center", color: S.sonar, fontWeight: 600 }}>Origem e versão</summary>
          <dl style={{ margin: "4px 0 0", display: "grid", gridTemplateColumns: "120px 1fr", gap: "6px 16px", alignItems: "baseline" }}>
            {linha("Fonte", p.fonte)}
            {linha("Versão", p.instancia_versao, true)}
            {linha("Integridade (sha256)", p.fixity, true)}
            {linha("Autoria", p.autoria)}
            {linha("Licença", p.licenca)}
            {linha("Origem declarada", p.origem_declarada)}
            {linha("Unidade nativa", b.entidade_nativa)}
            {b.tabelas_lidas && linha("Tabelas lidas", b.tabelas_lidas.join(" · "), true)}
          </dl>
        </details>
      )}
    </li>
  );
}

function Catalogo({ ir }) {
  const { env, erro, carregando } = useEnvelope(() => SondaAPI.catalogo());
  const bases = env?.dados || [];
  const provPorFonte = Array.isArray(env?.proveniencia) ? env.proveniencia : [];
  const snapsDaBase = (entidade) =>
    provPorFonte.flatMap((p) => (p.snapshots || []).filter((s) => s.entidade === entidade).map((s) => ({ ...s, fonte: p.fonte })));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, fontFamily: FONTE_UI }}>
      <TituloTela titulo="Bases reunidas" sub="Baixe cada base na forma original e copie a citação, com a versão exata que a Sonda lê." />
      <Estado carregando={carregando} erro={erro} vazio={bases.length === 0} vazioMsg="Nenhuma base disponível no momento.">
        <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(340px, 100%), 1fr))", gap: 20 }}>
          {bases.map((b) => <BaseCatalogo key={`${b.base}:${b.entidade_nativa}`} b={b} snaps={snapsDaBase(b.entidade_nativa)} />)}
        </ol>
        <p style={{ margin: 0, fontSize: 15 }}>
          Falta alguma base? <button type="button" onClick={() => ir("cruzar/encadear")} style={{ minHeight: 44, padding: 0, border: "none", background: "transparent", color: S.sonar, fontFamily: FONTE_UI, fontWeight: 600, fontSize: 15, textDecoration: "underline", cursor: "pointer" }}>Veja as bases que ainda faltam</button>.
        </p>
      </Estado>
    </div>
  );
}

// ============ ações e blocos comuns (Percurso e Cruzamentos) ============
const BTN = { minHeight: 44, padding: "0 20px", border: `2px solid ${S.tinta}`, background: S.papel, color: S.tinta, fontFamily: FONTE_UI, fontWeight: 700, fontSize: 15, cursor: "pointer" };
function Btn({ forte, ocupado, children, ...p }) {
  return (
    <button type="button" disabled={ocupado} {...p}
      style={{ ...BTN, ...(forte ? { background: S.tinta, color: S.papel } : {}), opacity: ocupado ? 0.55 : 1, cursor: ocupado ? "wait" : "pointer" }}>
      {children}
    </button>
  );
}
const fmtQuando = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : `${d.toLocaleDateString("pt-BR")}, ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
};
const plural = (n, um, varios) => `${fmtNum(n, 0)} ${n === 1 ? um : varios}`;

// confirmação antes de gravar um ponto permanente na série (decisão 6: append-only).
function Confirmacao({ id, titulo, children, rotuloConfirmar, ocupado, aoConfirmar, aoCancelar }) {
  return (
    <div role="group" aria-labelledby={id} style={{ border: `2px solid ${S.tinta}`, background: S.painel, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
      <strong id={id} style={{ fontSize: 16 }}>{titulo}</strong>
      <div style={{ fontSize: 15, lineHeight: 1.55, display: "flex", flexDirection: "column", gap: 8 }}>{children}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        <Btn forte ocupado={ocupado} onClick={aoConfirmar}>{ocupado ? "Registrando…" : rotuloConfirmar}</Btn>
        <Btn ocupado={ocupado} onClick={aoCancelar}>Cancelar</Btn>
      </div>
    </div>
  );
}

// amostra de sem par: o que não liga é achado, nunca filtro (porosidade 4).
function AmostraOrfaos({ itens, total }) {
  if (!itens.length) return null;
  return (
    <details style={{ fontSize: 14.5 }}>
      <summary style={{ cursor: "pointer", minHeight: 32, color: S.sinalTxt, fontWeight: 700 }}>
        Ver registros sem par ({itens.length} de {fmtNum(total, 0)})
      </summary>
      <ul style={{ margin: "8px 0 0", padding: "0 0 0 20px", fontFamily: FONTE_NUM, fontSize: 13, lineHeight: 1.7, color: S.mudo }}>
        {itens.map((o, i) => <li key={i}>{o.rotulo ?? "(sem rótulo)"} <span style={{ color: S.mudo }}>· {o.lado}</span></li>)}
      </ul>
    </details>
  );
}

function Contrato({ contrato }) {
  if (!contrato) return null;
  return (
    <div style={{ border: `2px dashed ${S.sinalTxt}`, padding: "16px 18px", display: "flex", flexDirection: "column", gap: 8 }}>
      <span style={{ fontFamily: FONTE_NUM, fontSize: 12.5, fontWeight: 600, letterSpacing: ".1em", color: S.sinalTxt }}>BASE QUE FALTA</span>
      <p style={{ margin: 0, fontSize: 17, fontWeight: 700, lineHeight: 1.4 }}>{contrato.pergunta_de_pesquisa}</p>
      {contrato.eixo_de_ligacao_hipotese && (
        <>
          <span style={{ fontSize: 14, color: S.mudo }}>Eixo de ligação ({contrato.eixo_de_ligacao_hipotese.eixo}), hipóteses a confirmar:</span>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 14.5, lineHeight: 1.6 }}>
            {(contrato.eixo_de_ligacao_hipotese.hipoteses || []).map((h, i) => <li key={i}>{h}</li>)}
          </ul>
        </>
      )}
      <span style={{ fontSize: 14, color: S.mudo }}>Retenção: {contrato.regime_retencao}</span>
    </div>
  );
}

// ============ PERCURSO: a rede de caminhos como lista navegável de saltos ============
const GLIFO = { factual: "●", derivado: "◇", ausente: "┄" };
const NOME_TIPO = { factual: "medida nas bases", derivado: "calculada", ausente: "falta uma base" };

function Percurso() {
  const [pid, setPid] = useState(null);
  const [selIdx, setSelIdx] = useState(0);
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [falha, setFalha] = useState(null);
  const [aviso, setAviso] = useState(null);

  const { env: lista, erro: erroLista, carregando: carLista } = useEnvelope(() => SondaAPI.percursos());
  const percursos = lista?.dados || [];
  const id = pid || percursos[0]?.id;
  const { env: det, erro: erroDet, carregando: carDet, recarregar: recDet } = useEnvelope(
    () => (id ? SondaAPI.percurso(id) : null), [id]);
  const { env: ult, erro: erroUlt, carregando: carUlt, recarregar: recUlt } = useEnvelope(
    () => (id ? SondaAPI.percursoUltima(id) : null), [id]);

  const p = det?.dados;
  const nos = Object.fromEntries((p?.definicao?.nos || []).map((n) => [n.id, n]));
  const arestas = p?.definicao?.arestas || [];
  const ultExec = ult?.dados;
  const saltos = ultExec?.saltos || [];
  const resumo = ultExec?.resumo;
  const itens = arestas.map((a) => {
    const s = saltos.find((x) => x.de === a.de && x.para === a.para);
    const tipo = s?.tipo || a.tipo || nos[a.para]?.tipo || "factual";
    return { a, s, tipo, de: nos[a.de], para: nos[a.para] };
  });
  const atual = itens[Math.min(selIdx, itens.length - 1)];
  const ultimaSerie = p?.serie?.[p.serie.length - 1];

  const escolher = (novo) => { setPid(novo); setSelIdx(0); setConfirmando(false); setFalha(null); setAviso(null); };
  const registrar = async () => {
    setOcupado(true); setFalha(null); setAviso(null);
    try {
      await SondaAPI.executarPercurso(id);
      setConfirmando(false);
      await Promise.all([recDet(), recUlt()]);
      setAviso("Execução registrada no histórico.");
    } catch (e) { setFalha(`Não foi possível executar: ${mensagem(e)}`); }
    finally { setOcupado(false); }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 32, fontFamily: FONTE_UI }}>
      <TituloTela titulo="Encadear cruzamentos" sub="Um cruzamento depois do outro. Cada etapa é medida nas bases, calculada a partir delas ou depende de uma base que falta." />

      <Estado carregando={(carLista || carDet || carUlt) && !p} erro={erroLista || erroDet || erroUlt} vazio={percursos.length === 0} vazioMsg="Nenhum encadeamento registrado.">
        {p && (
          <>
            <section aria-labelledby="sec-perc" style={{ display: "flex", flexWrap: "wrap", gap: "16px 32px", alignItems: "flex-end", justifyContent: "space-between" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                <TituloSecao id="sec-perc">{p.nome}</TituloSecao>
                <span style={{ fontFamily: FONTE_NUM, fontSize: 13, color: S.mudo }}>
                  regra {p.versao_regra} · assinado por <span style={{ color: S.tinta }}>{p.autor}</span> · {plural(p.serie.length, "execução", "execuções")}
                </span>
                {percursos.length > 1 && (
                  <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 15, marginTop: 6 }}>
                    Percurso
                    <select value={id} onChange={(e) => escolher(e.target.value)} style={{ minHeight: 44, fontFamily: FONTE_UI, fontSize: 15, padding: "0 10px", border: `2px solid ${S.tinta}`, background: S.papel }}>
                      {percursos.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                    </select>
                  </label>
                )}
              </div>
              <Btn forte aria-expanded={confirmando} onClick={() => setConfirmando((v) => !v)}>Executar de novo</Btn>
            </section>

            {confirmando && (
              <Confirmacao id="conf-perc" titulo="Executar o encadeamento de novo?" rotuloConfirmar="Confirmar e executar" ocupado={ocupado}
                aoConfirmar={registrar} aoCancelar={() => setConfirmando(false)}>
                <span>A execução fica <strong>registrada no histórico</strong> e não pode ser apagada.</span>
                <span style={{ color: S.mudo }}>
                  {ultimaSerie
                    ? `Última execução: ${fmtQuando(ultimaSerie.data)}, com ${fmtNum(ultimaSerie.ligados_total, 0)} ligados e ${fmtNum(ultimaSerie.orfaos_total, 0)} sem par. Se as fontes não mudaram, o resultado será o mesmo.`
                    : "Este encadeamento ainda não foi executado."}
                </span>
              </Confirmacao>
            )}
            <Falha erro={falha} />
            <p role="status" style={{ margin: 0, fontSize: 15, color: S.sonar, fontWeight: 600 }}>{aviso}</p>

            {resumo && (
              <p style={{ margin: 0, fontSize: 15.5, lineHeight: 1.6 }}>
                Execução de {fmtQuando(ultExec.data)}: <strong>{fmtNum(resumo.ligados_total, 0)}</strong> ligados, <strong style={{ color: S.sinalTxt }}>{fmtNum(resumo.orfaos_total, 0)}</strong> sem par,{" "}
                {plural(resumo.n_derivados, "etapa calculada", "etapas calculadas")} e {plural(resumo.n_elos_ausentes, "base que falta", "bases que faltam")}.
              </p>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: "24px 40px", alignItems: "flex-start" }}>
              <div style={{ flex: "1 1 380px", minWidth: 0 }}>
                <p style={{ margin: "0 0 10px", fontSize: 14, color: S.mudo }}>
                  <span aria-hidden="true">●</span> medida nas bases · <span aria-hidden="true">◇</span> calculada · <span aria-hidden="true">┄</span> falta uma base
                </p>
                <ol aria-label="Etapas do encadeamento" style={{ margin: 0, padding: 0, listStyle: "none", borderTop: `2px solid ${S.tinta}` }}>
                  {itens.map((it, i) => {
                    const on = atual === it;
                    const resumoSalto = it.tipo === "factual" && it.s
                      ? `${fmtNum(it.s.ligados, 0)} ligados · ${fmtNum(it.s.orfaos_esquerda + it.s.orfaos_direita, 0)} sem par`
                      : it.tipo === "factual" ? "ainda não executada" : "";
                    return (
                      <li key={i} style={{ borderBottom: `1px solid ${S.linha}` }}>
                        <button type="button" aria-pressed={on} onClick={() => setSelIdx(i)}
                          style={{ width: "100%", minHeight: 64, display: "flex", alignItems: "center", gap: 14, textAlign: "left", padding: "10px 12px", border: "none", outline: on ? `3px solid ${S.tinta}` : "none", outlineOffset: -3, background: on ? S.painel : S.papel, color: S.tinta, fontFamily: FONTE_UI, cursor: "pointer" }}>
                          <span aria-hidden="true" style={{ fontFamily: FONTE_NUM, fontSize: 22, color: it.tipo === "ausente" ? S.sinalTxt : S.sonar, width: 24, textAlign: "center" }}>{GLIFO[it.tipo]}</span>
                          <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                            <span style={{ fontWeight: 700, fontSize: 16 }}>{it.de?.rotulo || it.a.de} → {it.para?.rotulo || it.a.para}</span>
                            <span style={{ fontSize: 14, color: S.mudo }}>{NOME_TIPO[it.tipo]}{resumoSalto ? ` · ${resumoSalto}` : ""}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>

              <aside aria-label="Detalhe da etapa" style={{ flex: "1 1 360px", minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }}>
                {atual ? <DetalheSalto it={atual} /> : <p style={{ margin: 0, color: S.mudo }}>Este encadeamento não tem etapas.</p>}
              </aside>
            </div>
          </>
        )}
      </Estado>
    </div>
  );
}

function DetalheSalto({ it }) {
  const { s, tipo, de, para, a } = it;
  const titulo = `${de?.rotulo || a.de} → ${para?.rotulo || a.para}`;
  const orfaos = s ? [
    ...(s.amostra_orfaos_esquerda || []).slice(0, 5).map((o) => ({ ...o, lado: de?.rotulo || "esquerda" })),
    ...(s.amostra_orfaos_direita || []).slice(0, 5).map((o) => ({ ...o, lado: para?.rotulo || "direita" })),
  ] : [];
  return (
    <>
      <h3 style={{ margin: 0, fontWeight: 800, fontStretch: "68%", textTransform: "uppercase", fontSize: 28, lineHeight: 1.05 }}>{titulo}</h3>
      <span style={{ fontFamily: FONTE_NUM, fontSize: 13, color: S.mudo }}>etapa {NOME_TIPO[tipo]}{a.eixo ? ` · ligação por ${a.eixo}` : ""}</span>
      {tipo === "factual" && !s && <p style={{ margin: 0, fontSize: 15 }}>Esta etapa ainda não foi executada.</p>}
      {tipo === "factual" && s && (
        <>
          <p style={{ margin: 0, fontSize: 15.5, lineHeight: 1.55 }}>
            <strong style={{ fontFamily: FONTE_NUM, fontSize: 26 }}>{fmtNum(s.ligados, 0)}</strong> ligados ·{" "}
            <strong style={{ fontFamily: FONTE_NUM, fontSize: 26, color: S.sinalTxt }}>{fmtNum(s.orfaos_esquerda + s.orfaos_direita, 0)}</strong> sem par
            <br /><span style={{ color: S.mudo, fontSize: 14 }}>{fmtNum(s.orfaos_esquerda, 0)} sem par à esquerda, {fmtNum(s.orfaos_direita, 0)} à direita. </span>
          </p>
          <AmostraOrfaos itens={orfaos} total={s.orfaos_esquerda + s.orfaos_direita} />
        </>
      )}
      {tipo === "derivado" && (
        <p style={{ margin: 0, fontSize: 15.5, lineHeight: 1.55 }}>
          <strong>{para?.rotulo}</strong> não vem de uma base: é calculado.
          {(s?.derivacao || para?.derivacao) && <><br /><span style={{ color: S.mudo }}>Cálculo: {s?.derivacao || para?.derivacao}</span></>}
        </p>
      )}
      {tipo === "ausente" && (
        s?.contrato ? <Contrato contrato={s.contrato} />
          : <p style={{ margin: 0, fontSize: 15 }}>Falta uma base. Execute o encadeamento para descrever a base que falta.</p>
      )}
    </>
  );
}

// ============ TRAJETÓRIA: um cruzamento como série temporal ============
const fmtData = (d) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
const fmtHora = (d) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

function Trajetoria({ ir }) {
  const { env: lista } = useEnvelope(() => SondaAPI.cruzamentos());
  const candidatos = (lista?.dados || []).filter((c) => c.execucoes > 0 && !/faltante/i.test(c.nome));
  const [escolhido, setEscolhido] = useState(null);
  const cid = escolhido ?? candidatos[0]?.id;
  const { env, erro, carregando } = useEnvelope(async () => (cid ? SondaAPI.cruzamento(cid) : null), [cid]);
  const serie = (env?.dados?.serie || []).map((s) => ({ data: new Date(s.data), lig: s.ligados, orf: s.orfaos, mig: s.tipo === "migracao" }));
  const n = serie.length;
  const prim = serie[0], ult = serie[n - 1];
  const taxa = ult && ult.lig + ult.orf ? (ult.lig / (ult.lig + ult.orf)) * 100 : 0;
  const maxV = Math.max(1, ...serie.flatMap((s) => [s.lig, s.orf]));
  const passo = Math.ceil(maxV / 4);
  const topo = passo * 4;
  const ticks = [0, 1, 2, 3, 4].map((i) => i * passo);
  const identicas = n > 1 && serie.every((s) => s.lig === prim.lig && s.orf === prim.orf);
  const mesmoDia = n > 1 && serie.every((s) => fmtData(s.data) === fmtData(prim.data));
  const delta = (a, b, piora) => {
    const dd = b - a;
    if (dd === 0) return `= sem variação desde a 1ª execução (${a} → ${b})`;
    return `${dd > 0 ? "▲" : "▼"} ${dd > 0 ? "+" : ""}${dd} desde a 1ª execução${piora ? (dd > 0 ? " (mais sem par)" : " (menos sem par)") : ""}`;
  };
  const tile = (rotulo, valor, apoio) => (
    <div style={{ flex: "1 1 260px", borderTop: `4px solid ${S.tinta}`, paddingTop: 14, display: "flex", flexDirection: "column", gap: 4 }}>
      <span style={{ fontFamily: FONTE_NUM, fontSize: 12.5, fontWeight: 600, letterSpacing: ".1em", color: S.mudo }}>{rotulo}</span>
      <span style={{ fontWeight: 800, fontStretch: "62%", fontSize: 76, lineHeight: 0.9 }}>{valor}</span>
      <span style={{ fontSize: 14.5, color: S.tinta }}>{apoio}</span>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 44, fontFamily: FONTE_UI }}>
      <TituloTela titulo="Histórico de um cruzamento" sub="Cada execução fica registrada. Se o resultado muda de uma para outra, mudaram as fontes." />
        {candidatos.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: 680 }}>
            <label htmlFor="cruz-sel" style={{ fontSize: 14.5, color: S.mudo }}>Cruzamento</label>
            <select id="cruz-sel" value={cid || ""} onChange={(e) => setEscolhido(e.target.value)} style={{ minHeight: 48, border: `2px solid ${S.tinta}`, background: S.papel, padding: "0 12px", fontFamily: FONTE_UI, fontWeight: 600, fontSize: 16, color: S.tinta }}>
              {candidatos.map((c) => <option key={c.id} value={c.id}>{c.nome} · {c.execucoes} execução(ões)</option>)}
            </select>
          </div>
        )}


      <Estado carregando={carregando} erro={erro} vazio={n === 0} vazioMsg="Nenhum cruzamento com execuções registradas. Execute um cruzamento em Cruzamentos para iniciar a série.">
        {n > 0 && (
          <>
            <section aria-label="Resumo" style={{ display: "flex", flexWrap: "wrap", gap: "20px 32px" }}>
              {tile("COM PAR", `${fmtNum(taxa, 0)}%`, "dos registros têm par, na última execução")}
              {tile("LIGADOS", fmtNum(ult.lig, 0), delta(prim.lig, ult.lig, false))}
              {tile("SEM PAR", fmtNum(ult.orf, 0), delta(prim.orf, ult.orf, true))}
            </section>

            <section aria-labelledby="sec-traj" style={{ display: "flex", flexDirection: "column", gap: 22 }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 32px", alignItems: "baseline", justifyContent: "space-between" }}>
                <TituloSecao id="sec-traj">Com par e sem par, por execução</TituloSecao>
                <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexWrap: "wrap", gap: "8px 24px", fontSize: 14.5 }}>
                  <li style={{ display: "flex", alignItems: "center", gap: 8 }}><span aria-hidden="true" style={{ width: 14, height: 14, background: S.tinta, display: "inline-block" }} />com par</li>
                  <li style={{ display: "flex", alignItems: "center", gap: 8 }}><span aria-hidden="true" style={{ width: 14, height: 14, background: S.sinal, display: "inline-block" }} />sem par</li>
                  <li style={{ display: "flex", alignItems: "center", gap: 8 }}><span aria-hidden="true" style={{ width: 18, height: 18, border: `2px solid ${S.sinalTxt}`, boxSizing: "border-box", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: S.sinalTxt }}>!</span>migração de esquema na fonte</li>
                </ul>
              </div>
              <div style={{ overflowX: "auto" }}>
                <div role="img" aria-label={`Barras de ligados e sem par em ${n} execuções. Na última: ${ult.lig} ligados e ${ult.orf} sem par.`} style={{ minWidth: Math.max(520, n * 96 + 60), display: "flex", gap: 12 }}>
                  <div aria-hidden="true" style={{ flex: "0 0 36px", height: 300, display: "flex", flexDirection: "column-reverse", justifyContent: "space-between", alignItems: "flex-end", fontFamily: FONTE_NUM, fontSize: 12.5, color: S.mudo, lineHeight: 1 }}>
                    {ticks.map((t) => <span key={t}>{fmtNum(t, 0)}</span>)}
                  </div>
                  <div style={{ flex: "1 1 0", minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ position: "relative", height: 300, borderLeft: `2px solid ${S.tinta}`, borderBottom: `2px solid ${S.tinta}` }}>
                      {ticks.slice(1).map((t, i) => <div key={t} aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, top: `${(1 - t / topo) * 100}%`, borderTop: `1px solid ${S.linha}` }} />)}
                      <div style={{ position: "absolute", inset: 0, display: "flex" }}>
                        {serie.map((s, i) => (
                          <div key={i} style={{ flex: "1 1 0", minWidth: 0, height: "100%", display: "flex", gap: 8, alignItems: "flex-end", justifyContent: "center", position: "relative" }}>
                            {s.mig && <span aria-hidden="true" style={{ position: "absolute", top: 0, left: "50%", transform: "translateX(-50%)", width: 22, height: 22, border: `2px solid ${S.sinalTxt}`, boxSizing: "border-box", background: S.papel, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, color: S.sinalTxt }}>!</span>}
                            {[[s.lig, S.tinta], [s.orf, S.sinal]].map(([v, cor], j) => (
                              <div key={j} style={{ width: "min(36%, 64px)", height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", gap: 4 }}>
                                <span style={{ fontFamily: FONTE_NUM, fontSize: 15, fontWeight: 600 }}>{fmtNum(v, 0)}</span>
                                <span style={{ width: "100%", height: `${(v / topo) * 100}%`, minHeight: v > 0 ? 2 : 0, background: cor, display: "block" }} />
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                    <div style={{ display: "flex" }}>
                      {serie.map((s, i) => (
                        <div key={i} style={{ flex: "1 1 0", minWidth: 0, textAlign: "center", display: "flex", flexDirection: "column" }}>
                          <span style={{ fontWeight: 600, fontSize: 14.5 }}>Execução {i + 1}</span>
                          <span style={{ fontFamily: FONTE_NUM, fontSize: 12.5, color: S.mudo }}>{fmtData(s.data)} · {fmtHora(s.data)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10, borderTop: `1px solid ${S.linha}`, paddingTop: 18, fontSize: 15.5, lineHeight: 1.5, maxWidth: 860 }}>
                {n < 2 && <p style={{ margin: 0 }}>Há uma única execução. O histórico começa com duas.</p>}
                {identicas && <p style={{ margin: 0 }}>As {n} execuções registradas não diferem entre si{mesmoDia ? ` e foram feitas no mesmo dia (${fmtData(prim.data)})` : ""}: as fontes não mudaram no intervalo. Para ler uma tendência, é preciso registrar execuções ao longo do tempo.</p>}
                {serie.some((s) => s.mig) && <p style={{ margin: 0 }}><strong style={{ color: S.sinalTxt }}>Migração de esquema.</strong> Nas execuções assinaladas com “!”, a variação decorre de mudança no esquema da fonte, e não de fenômeno real.</p>}
              </div>
              <details style={{ borderTop: `1px solid ${S.linha}`, paddingTop: 14 }}>
                <summary style={{ fontWeight: 700, fontSize: 15, color: S.sonar, cursor: "pointer", minHeight: 44, display: "flex", alignItems: "center" }}>Ver os dados em tabela</summary>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ borderCollapse: "collapse", minWidth: 480, fontSize: 15, marginTop: 8 }}>
                    <caption style={{ textAlign: "left", fontSize: 13.5, color: S.mudo, paddingBottom: 8 }}>Resultado por execução</caption>
                    <thead><tr style={{ borderBottom: `2px solid ${S.tinta}` }}>{["Execução", "Data e hora", "Ligados", "Sem par", "Nota"].map((h) => <th key={h} scope="col" style={{ textAlign: "left", padding: "10px 16px 10px 0", fontWeight: 700 }}>{h}</th>)}</tr></thead>
                    <tbody>
                      {serie.map((s, i) => (
                        <tr key={i} style={{ borderBottom: `1px solid ${S.linha}` }}>
                          <th scope="row" style={{ textAlign: "left", fontWeight: 500, padding: "10px 16px 10px 0" }}>{i + 1}</th>
                          <td style={{ padding: "10px 16px 10px 0", fontFamily: FONTE_NUM, fontSize: 14 }}>{fmtData(s.data)} {fmtHora(s.data)}</td>
                          <td style={{ padding: "10px 16px 10px 0", fontFamily: FONTE_NUM }}>{s.lig}</td>
                          <td style={{ padding: "10px 16px 10px 0", fontFamily: FONTE_NUM }}>{s.orf}</td>
                          <td style={{ padding: "10px 0" }}>{s.mig ? "migração de esquema" : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </section>

            <section aria-label="Proveniência desta série" style={{ display: "flex", flexWrap: "wrap", gap: "8px 32px", borderTop: `4px solid ${S.tinta}`, paddingTop: 20, fontSize: 15, color: S.mudo }}>
              <span><strong style={{ color: S.tinta, fontWeight: 600 }}>Cruzamento</strong> {env?.dados?.nome}</span>
              <span><strong style={{ color: S.tinta, fontWeight: 600 }}>Execuções</strong> {n}</span>
              <button type="button" onClick={() => ir("cruzamentos")} style={{ minHeight: 44, padding: 0, border: "none", background: "transparent", color: S.sonar, fontFamily: FONTE_UI, fontWeight: 700, fontSize: 15, textDecoration: "underline", cursor: "pointer" }}>Ver a receita e registrar nova execução →</button>
            </section>
          </>
        )}
      </Estado>
    </div>
  );
}

// ============ CRUZAMENTOS: receitas persistentes, assinadas, versionadas, bifurcáveis ============
const REGRAS = {
  igualdade_estrita: "Igualdade estrita (a chave deve coincidir exatamente)",
  igualdade_normalizada: "Igualdade normalizada (sem acento, caixa e espaços duplos)",
};
const proximaVersao = (v) => `v${(parseInt(String(v).replace(/\D/g, ""), 10) || 1) + 1}`;

function Cruzamentos() {
  const { env, erro, carregando, recarregar } = useEnvelope(() => SondaAPI.cruzamentos());
  const [destaque, setDestaque] = useState(null);
  const cs = env?.dados || [];
  const criado = async (novo) => {
    await recarregar();
    setDestaque(novo);
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 32, fontFamily: FONTE_UI }}>
      <TituloTela titulo="Cruzamentos" sub="Cada cruzamento liga duas bases por um campo em comum e mostra o que tem par e o que fica sem par." />
      <p role="status" style={{ margin: 0, fontSize: 15, fontWeight: 600, color: S.sonar }}>
        {destaque && "Variante criada. Ela está destacada na lista."}
      </p>
      <Estado carregando={carregando && !env} erro={erro} vazio={cs.length === 0} vazioMsg="Nenhum cruzamento registrado.">
        <ol style={{ margin: 0, padding: 0, listStyle: "none", borderTop: `2px solid ${S.tinta}` }}>
          {cs.map((c) => <CartaoCruzamento key={c.id} c={c} nomes={cs} destacado={c.id === destaque} aoMudar={recarregar} aoCriar={criado} />)}
        </ol>
      </Estado>
    </div>
  );
}

function CartaoCruzamento({ c, nomes, destacado, aoMudar, aoCriar }) {
  const { env: detEnv, erro: erroDet, recarregar: recDet } = useEnvelope(() => SondaAPI.cruzamento(c.id), [c.id, c.execucoes]);
  const det = detEnv?.dados;
  const r = det?.receita;
  const [receitaAberta, setReceitaAberta] = useState(false);
  const [painel, setPainel] = useState(null); // null | "executar" | "bifurcar"
  const [exec, setExec] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [falha, setFalha] = useState(null);
  const ref = useRef(null);
  useEffect(() => { if (destacado) ref.current?.scrollIntoView?.({ block: "center" }); }, [destacado]);

  const faltante = r ? !r.direita : /faltante/i.test(c.nome);
  const ultima = det?.serie?.[det.serie.length - 1];
  const pai = c.derivado_de && nomes.find((x) => x.id === c.derivado_de);
  const idc = `cz-${c.id}`;

  const abrir = (qual) => { setPainel((p) => (p === qual ? null : qual)); setFalha(null); };
  const executar = async () => {
    setOcupado(true); setFalha(null);
    try {
      const out = (await SondaAPI.executar(c.id)).dados;
      setExec(out); setPainel(null);
      await aoMudar?.();
      recDet();
    } catch (e) { setFalha(`Não foi possível ${faltante ? "descrever a base" : "executar o cruzamento"}: ${mensagem(e)}`); }
    finally { setOcupado(false); }
  };

  return (
    <li ref={ref} style={{ padding: "28px 0", borderBottom: `1px solid ${S.linha}`, outline: destacado ? `4px solid ${S.sonar}` : "none", outlineOffset: 8, display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={{ fontFamily: FONTE_NUM, fontSize: 12.5, fontWeight: 600, letterSpacing: ".1em", color: faltante ? S.sinalTxt : S.mudo }}>
          {faltante ? "Falta uma base" : "Cruzamento"}{c.derivado_de ? " · variante" : ""}
        </span>
        <h3 style={{ margin: 0, fontWeight: 800, fontStretch: "68%", textTransform: "uppercase", fontSize: 32, lineHeight: 1.05 }}>{c.nome}</h3>
        <span style={{ fontFamily: FONTE_NUM, fontSize: 13, color: S.mudo }}>
          {String(c.id).slice(0, 8)} · regra {c.versao_regra} · assinado por <span style={{ color: S.tinta }}>{c.autor}</span>
          {c.derivado_de && <> · derivado de {pai ? pai.nome : String(c.derivado_de).slice(0, 8)}</>}
          {" · "}{plural(c.execucoes, "execução", "execuções")}
          {ultima && <> · última em {fmtQuando(ultima.data)}</>}
        </span>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        <Btn aria-expanded={receitaAberta} aria-controls={`${idc}-receita`} onClick={() => setReceitaAberta((v) => !v)}>
          {receitaAberta ? "Ocultar configuração" : "Ver configuração"}
        </Btn>
        <Btn forte aria-expanded={painel === "executar"} onClick={() => abrir("executar")} ocupado={!det && !erroDet}>
          {faltante ? "Descrever a base que falta" : c.execucoes ? "Executar de novo" : "Executar"}
        </Btn>
        <Btn aria-expanded={painel === "bifurcar"} onClick={() => abrir("bifurcar")} ocupado={!det && !erroDet}>Criar variante</Btn>
      </div>
      {erroDet && <Falha erro={`Não foi possível abrir a configuração: ${erroDet}`} />}

      {receitaAberta && r && (
        <dl id={`${idc}-receita`} style={{ margin: 0, display: "grid", gridTemplateColumns: "minmax(110px, 160px) 1fr", gap: "8px 20px", alignItems: "baseline", background: S.painel, padding: "16px 18px" }}>
          {[
            ["Eixo", r.eixo],
            ["Regra", REGRAS[r.regra] || r.regra],
            ["Versão da regra", det.versao_regra],
            ["Fontes (versões)", r.versoes_fonte?.length ? r.versoes_fonte.join(" · ") : "não declaradas"],
            ["Lado esquerdo", `${r.esquerda.snapshot_id} · campo ${r.esquerda.campo_chave}`],
            ["Lado direito", r.direita ? `${r.direita.snapshot_id} · campo ${r.direita.campo_chave}` : "ausente (base faltante)"],
            r.justificativa && ["Justificativa", r.justificativa],
            r.base_faltante && ["Pergunta de pesquisa", r.base_faltante.pergunta],
          ].filter(Boolean).map(([k, v]) => (
            <React.Fragment key={k}>
              <dt style={{ color: S.mudo, fontSize: 14.5 }}>{k}</dt>
              <dd style={{ margin: 0, fontFamily: /Eixo|Fontes|Lado|Versão/.test(k) ? FONTE_NUM : FONTE_UI, fontSize: 14.5, wordBreak: "break-word" }}>{v}</dd>
            </React.Fragment>
          ))}
        </dl>
      )}

      {painel === "executar" && det && (
        <Confirmacao id={`${idc}-conf`} titulo={faltante ? "Descrever a base que falta?" : "Executar este cruzamento?"}
          rotuloConfirmar={faltante ? "Confirmar e gerar" : "Confirmar e executar"} ocupado={ocupado}
          aoConfirmar={executar} aoCancelar={() => setPainel(null)}>
          <span>A execução fica <strong>registrada no histórico</strong> e não pode ser apagada.</span>
          <span style={{ color: S.mudo }}>
            {ultima
              ? `Última execução: ${fmtQuando(ultima.data)}, com ${fmtNum(ultima.ligados, 0)} ligados e ${fmtNum(ultima.orfaos, 0)} sem par. Se as fontes não mudaram, o resultado será o mesmo.`
              : "Este cruzamento ainda não foi executado."}
          </span>
        </Confirmacao>
      )}

      {painel === "bifurcar" && det && (
        <FormBifurcacao c={c} det={det} aoCancelar={() => setPainel(null)} aoCriar={(novo) => { setPainel(null); aoCriar(novo); }} />
      )}
      <Falha erro={falha} />

      {exec && <ResultadoExecucao exec={exec} />}
    </li>
  );
}

function ResultadoExecucao({ exec }) {
  const orfaos = exec.orfaos_esquerda + exec.orfaos_direita;
  const m = exec.mudanca;
  const itens = [
    ...(exec.achados?.amostra_orfaos_esquerda || []).slice(0, 8).map((o) => ({ ...o, lado: "esquerda" })),
    ...(exec.achados?.amostra_orfaos_direita || []).slice(0, 8).map((o) => ({ ...o, lado: "direita" })),
  ];
  return (
    <div role="status" style={{ borderLeft: `4px solid ${exec.executavel ? S.sonar : S.sinalTxt}`, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 10 }}>
      <span style={{ fontFamily: FONTE_NUM, fontSize: 13, color: S.mudo }}>Execução registrada em {fmtQuando(exec.data)}</span>
      {exec.executavel ? (
        <>
          <p style={{ margin: 0, fontSize: 15.5, lineHeight: 1.55 }}>
            <strong style={{ fontFamily: FONTE_NUM, fontSize: 26 }}>{fmtNum(exec.ligados, 0)}</strong> ligados ·{" "}
            <strong style={{ fontFamily: FONTE_NUM, fontSize: 26, color: S.sinalTxt }}>{fmtNum(orfaos, 0)}</strong> sem par
          </p>
          {m && (m.d_ligados === 0 && m.d_orfaos === 0
            ? <span style={{ fontSize: 14.5, color: S.mudo }}>Resultado idêntico ao da execução anterior: as fontes não mudaram.</span>
            : <span style={{ fontSize: 14.5, color: S.mudo }}>Em relação à execução anterior: {m.d_ligados > 0 ? "+" : ""}{fmtNum(m.d_ligados, 0)} ligados, {m.d_orfaos > 0 ? "+" : ""}{fmtNum(m.d_orfaos, 0)} sem par.</span>)}
          <AmostraOrfaos itens={itens} total={orfaos} />
        </>
      ) : (
        <>
          <span style={{ fontSize: 15 }}>Não há base do outro lado. Esta é a descrição da base que falta:</span>
          <Contrato contrato={exec.achados?.contrato} />
        </>
      )}
    </div>
  );
}

function FormBifurcacao({ c, det, aoCancelar, aoCriar }) {
  const r = det.receita;
  const outra = r.regra === "igualdade_estrita" ? "igualdade_normalizada" : "igualdade_estrita";
  const [nome, setNome] = useState(`${c.nome} (${outra === "igualdade_estrita" ? "regra estrita" : "regra normalizada"})`);
  const [regra, setRegra] = useState(outra);
  const [just, setJust] = useState("");
  const [autor, setAutor] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [falha, setFalha] = useState(null);
  const id = `bif-${c.id}`;
  const valido = nome.trim() && just.trim() && autor.trim() && regra !== r.regra;
  const campo = { minHeight: 44, width: "100%", padding: "8px 10px", border: `2px solid ${S.tinta}`, background: S.papel, color: S.tinta, fontFamily: FONTE_UI, fontSize: 15 };
  const rotulo = { display: "flex", flexDirection: "column", gap: 4, fontSize: 14.5, fontWeight: 600 };

  const enviar = async (ev) => {
    ev.preventDefault();
    if (!valido) return;
    setOcupado(true); setFalha(null);
    try {
      const novo = (await SondaAPI.bifurcar(c.id, {
        nome: nome.trim(), autor: autor.trim(), eixo: r.eixo, esquerda: r.esquerda, direita: r.direita || null,
        regra, limiar: r.limiar ?? null, versoes_fonte: r.versoes_fonte || [], base_faltante: r.base_faltante || null,
        versao_regra: proximaVersao(det.versao_regra), justificativa: just.trim(),
      })).dados;
      aoCriar(novo.id);
    } catch (e) { setFalha(`Não foi possível criar a variante: ${mensagem(e)}`); setOcupado(false); }
  };

  return (
    <form onSubmit={enviar} aria-labelledby={`${id}-t`} style={{ border: `2px solid ${S.tinta}`, background: S.painel, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
      <strong id={`${id}-t`} style={{ fontSize: 16 }}>Criar variante com outra regra</strong>
      <span style={{ fontSize: 15, lineHeight: 1.55 }}>
        Cria um novo cruzamento a partir deste. O original não muda.
      </span>
      <label style={rotulo}>Nome do novo cruzamento
        <input value={nome} onChange={(e) => setNome(e.target.value)} required style={campo} />
      </label>
      <label style={rotulo}>Regra de ligação
        <select value={regra} onChange={(e) => setRegra(e.target.value)} style={campo}>
          {Object.entries(REGRAS).map(([k, v]) => <option key={k} value={k}>{v}{k === r.regra ? " (a atual)" : ""}</option>)}
        </select>
      </label>
      {regra === r.regra && <span role="alert" style={{ fontSize: 14, color: S.sinalTxt }}>Escolha uma regra diferente da atual.</span>}
      <label style={rotulo}>Justificativa (por que a regra deve mudar)
        <textarea value={just} onChange={(e) => setJust(e.target.value)} required rows={3} maxLength={1000} style={{ ...campo, resize: "vertical" }} />
      </label>
      <label style={rotulo}>Assinado por
        <input value={autor} onChange={(e) => setAutor(e.target.value)} required style={campo} />
      </label>
      <Falha erro={falha} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        <button type="submit" disabled={!valido || ocupado} style={{ ...BTN, background: S.tinta, color: S.papel, opacity: !valido || ocupado ? 0.55 : 1, cursor: ocupado ? "wait" : valido ? "pointer" : "not-allowed" }}>
          {ocupado ? "Registrando…" : "Criar variante"}
        </button>
        <Btn ocupado={ocupado} onClick={aoCancelar}>Cancelar</Btn>
      </div>
    </form>
  );
}

// ——— helpers ———
function Botao({ cor, onClick, ocupado, children }) {
  return (
    <button onClick={onClick} disabled={ocupado}
      style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 12, fontWeight: 600, padding: "9px 14px", borderRadius: 4, border: `1px solid ${cor}`, background: "transparent", color: cor, cursor: ocupado ? "wait" : "pointer", opacity: ocupado ? 0.5 : 1 }}>
      {children}
    </button>
  );
}
function Mono({ cor, children }) {
  return <div style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 12, color: cor, padding: "8px 0" }}>{children}</div>;
}
// Navegação: três áreas nomeadas pelo que se faz nelas; cada uma com as suas telas.
const AREAS = [
  { id: "inicio", rotulo: "Início", oculta: true, telas: [{ id: "sonda", rotulo: "Início", comp: Inicio }] },
  { id: "explorar", rotulo: "Explorar", telas: [{ id: "mesa", rotulo: "Mesa de recorte", comp: Explorar }] },
  { id: "analises", rotulo: "Análises", padrao: "obras", telas: [
    { id: "correlacoes", rotulo: "Correlações do retorno ao FSA", comp: CorrelacoesRetorno },
    { id: "investimento", rotulo: "Investimento × público", comp: Investimento },
    { id: "retorno", rotulo: "Retorno ao FSA por obra", comp: RetornoPorFilme },
    { id: "obras", rotulo: "Desempenho das obras", comp: PorFilme },
    { id: "fundo", rotulo: "Receitas do FSA", comp: Fundo },
    { id: "territorio", rotulo: "Distribuição territorial", comp: Territorio },
    { id: "telas", rotulo: "Do contrato à exibição", comp: Ligacoes },
  ] },
  { id: "cruzar", rotulo: "Cruzar bases", grupo: "dados", padrao: "series", telas: [
    { id: "series", rotulo: "Séries cruzadas", comp: SeriesCruzadas },
    { id: "chaves", rotulo: "Chaves entre bases", comp: Chaves },
  ] },
  { id: "bases", rotulo: "Catálogo de bases", grupo: "dados", telas: [{ id: "catalogo", rotulo: "Catálogo de bases", comp: Catalogo }] },
  { id: "pedidos", rotulo: "Pedidos de base", grupo: "dados", telas: [{ id: "fila", rotulo: "Fila", comp: Pedidos }] },
  { id: "marcos", rotulo: "Marcos legais", telas: [
    { id: "cronologia", rotulo: "Linha do tempo", comp: MarcosLegais },
    { id: "relacoes", rotulo: "Relações entre as normas", comp: RelacoesNormas },
  ] },
  { id: "sobre", rotulo: "Sobre", telas: [{ id: "agregadora", rotulo: "Sobre", comp: Sobre }] },
];
// menu principal, na ordem definida pela coordenação (não alfabética): Explorar, Análises,
// Base de Dados (só abre o submenu; os itens dele seguem a ordem alfabética), Marcos legais e Sobre.
const MENU = [
  { id: "explorar" },
  { id: "analises" },
  { grupo: "dados", rotulo: "Base de Dados" },
  { id: "marcos" },
  { id: "sobre" },
];
// endereços antigos (#/painel…) continuam valendo.
const ALIAS = {
  retorno: "analises/retorno", "explorar/retorno": "analises/retorno",
  painel: "analises/investimento", territorio: "analises/territorio", ligacoes: "analises/telas",
  catalogo: "bases/catalogo", percurso: "cruzar/series", trajetoria: "cruzar/series", cruzamentos: "cruzar/series",
  "cruzar/cruzamentos": "cruzar/series", "cruzar/encadear": "cruzar/series", "cruzar/historico": "cruzar/series",
};
const ROTA_PADRAO = "inicio/sonda";

// resolve "area", "area/tela" ou um endereço antigo; desconhecido cai na tela inicial.
// A query (?r=…, ?pedido=…) não faz parte da rota: a tela a lê do hash.
function resolverRota(bruto) {
  const semQuery = bruto.split("?")[0];
  const novo = semQuery.replace(/^(indicadores|leituras|pesquisas)(\/|$)/, "analises$2");
  const r = ALIAS[novo] || novo;
  const [a, tl] = r.split("/");
  const area = AREAS.find((x) => x.id === a);
  if (!area) return ROTA_PADRAO;
  const tela = area.telas.find((x) => x.id === tl) || area.telas.find((x) => x.id === area.padrao) || area.telas[0];
  return `${area.id}/${tela.id}`;
}
const rotaDoHash = () => resolverRota((typeof window !== "undefined" ? window.location.hash : "").replace(/^#\/?/, ""));

const estiloNav = (ativo) => ({ minHeight: 48, padding: "0 18px", border: "none", borderBottom: `4px solid ${ativo ? S.sinal : "transparent"}`, background: "transparent",
  color: ativo ? "#FFFFFF" : "#B9BEC6", fontFamily: "'Archivo Variable','Archivo',sans-serif", fontWeight: 600, fontSize: 16, cursor: "pointer" });

// item do menu que só abre um submenu (não navega); os itens do submenu navegam.
function MenuGrupo({ rotulo, itens, aid, ir }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);
  const ativo = itens.some((x) => x.id === aid);
  useEffect(() => {
    if (!aberto) return undefined;
    const fora = (e) => { if (ref.current && !ref.current.contains(e.target)) setAberto(false); };
    const esc = (e) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  return (
    <div ref={ref} style={{ position: "relative", display: "flex" }} onMouseLeave={() => setAberto(false)}>
      <button type="button" className="nav-btn" aria-haspopup="true" aria-expanded={aberto} onClick={() => setAberto(!aberto)}
        onMouseEnter={() => setAberto(true)} aria-current={ativo && !aberto ? "page" : undefined} style={estiloNav(ativo)}>
        {rotulo} <span aria-hidden="true" style={{ fontSize: 12 }}>▾</span>
      </button>
      {aberto && (
        <ul role="menu" aria-label={rotulo} style={{ position: "absolute", top: "100%", left: 0, zIndex: 20, margin: 0, padding: "6px 0", listStyle: "none", minWidth: 230, background: S.tinta, boxShadow: "0 8px 24px rgba(0,0,0,.25)" }}>
          {itens.map((x) => (
            <li key={x.id} role="none">
              <button type="button" role="menuitem" aria-current={aid === x.id ? "page" : undefined} onClick={() => { setAberto(false); ir(x.id); }}
                style={{ width: "100%", textAlign: "left", minHeight: 44, padding: "0 18px", border: "none", borderLeft: `4px solid ${aid === x.id ? S.sinal : "transparent"}`, background: "transparent", color: aid === x.id ? "#FFFFFF" : "#D5D9DF", fontFamily: "'Archivo Variable','Archivo',sans-serif", fontWeight: 600, fontSize: 15.5, cursor: "pointer" }}>
                {x.rotulo}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SondaApp() {
  // a tela ativa vive no hash da URL (#/cruzar/historico): link compartilhável e botão voltar funcional.
  const [rota, setRota] = useState(rotaDoHash);
  const [query, setQuery] = useState(() => (window.location.hash.split("?")[1] || ""));
  useEffect(() => {
    const aoMudar = () => { setRota(rotaDoHash()); setQuery(window.location.hash.split("?")[1] || ""); };
    window.addEventListener("hashchange", aoMudar);
    return () => window.removeEventListener("hashchange", aoMudar);
  }, []);
  const [aid, tid] = rota.split("/");
  const area = AREAS.find((x) => x.id === aid);
  const Atual = area.telas.find((x) => x.id === tid).comp;
  const ir = (destino) => {
    const q = destino.includes("?") ? destino.slice(destino.indexOf("?")) : "";
    window.location.hash = `/${resolverRota(destino)}${q}`; // dispara hashchange, que atualiza a rota
    window.scrollTo?.(0, 0);
  };
  return (
    <div style={{ minHeight: "100vh", background: S.papel, color: S.tinta, fontFamily: "'Archivo Variable','Archivo',sans-serif" }}>
      <style>{`
        * { box-sizing: border-box; }
        button:focus-visible, input:focus-visible, a:focus-visible, select:focus-visible, textarea:focus-visible, summary:focus-visible { outline: 3px solid ${S.sinal}; outline-offset: 2px; }
        .nav-btn:hover { color: #FFFFFF; }
        .sub-btn:hover { color: ${S.tinta}; }
        summary::-webkit-details-marker { color: ${S.sonar}; }
        ${CSS_MESA}
        @media (prefers-reduced-motion: no-preference) {
          @keyframes fade { from {opacity:0;} to {opacity:1;} }
          .view { animation: fade .2s ease; }
        }
      `}</style>

      <header style={{ background: S.tinta }}>
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "0 clamp(16px, 4vw, 40px)", display: "flex", flexWrap: "wrap", alignItems: "stretch", gap: "0 40px", minHeight: 60 }}>
          <a href="#/inicio" onClick={(e) => { e.preventDefault(); ir("inicio"); }} aria-label="Sonda: página inicial" aria-current={aid === "inicio" ? "page" : undefined} style={{ display: "flex", alignItems: "center", textDecoration: "none" }}><Wordmark /></a>
          <nav aria-label="Principal" style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch" }}>
            {MENU.map((m) => {
              if (m.grupo) return <MenuGrupo key={m.grupo} rotulo={m.rotulo} itens={AREAS.filter((x) => x.grupo === m.grupo).sort(porRotulo)} aid={aid} ir={ir} />;
              const x = AREAS.find((a) => a.id === m.id);
              return (
                <button key={x.id} type="button" className="nav-btn" onClick={() => ir(x.id)} aria-current={aid === x.id ? "page" : undefined} style={estiloNav(aid === x.id)}>
                  {x.rotulo}
                </button>
              );
            })}
          </nav>
          <BuscaGlobal />
        </div>
      </header>

      {area.telas.length > 1 && (
        <nav aria-label={area.rotulo} style={{ borderBottom: `1px solid ${S.linha}` }}>
          <div style={{ maxWidth: 1280, margin: "0 auto", padding: "0 clamp(16px, 4vw, 40px)", display: "flex", flexWrap: "wrap" }}>
            {[...area.telas].sort(porRotulo).map((x) => (
              <button key={x.id} type="button" className="sub-btn" onClick={() => ir(`${area.id}/${x.id}`)} aria-current={tid === x.id ? "page" : undefined}
                style={{ minHeight: 48, padding: "0 16px 0 0", marginRight: 16, border: "none", borderBottom: `3px solid ${tid === x.id ? S.tinta : "transparent"}`, background: "transparent", color: tid === x.id ? S.tinta : S.mudo, fontFamily: "'Archivo Variable','Archivo',sans-serif", fontWeight: tid === x.id ? 700 : 500, fontSize: 15.5, cursor: "pointer" }}>
                {x.rotulo}
              </button>
            ))}
          </div>
        </nav>
      )}

      <main style={aid === "inicio" ? { margin: 0, padding: 0 } : { maxWidth: 1280, margin: "0 auto", padding: "28px clamp(16px, 4vw, 40px) 64px" }}>
        <div className="view" key={`${rota}?${query}`}><LimiteDeErro><Atual ir={ir} /></LimiteDeErro></div>
      </main>
      <LimiteDeErro><Gaveta ir={ir} /></LimiteDeErro>

      {/* rodapé de todas as páginas: a barra de logos das instituições é o último elemento */}
      <BarraDeLogos />
    </div>
  );
}

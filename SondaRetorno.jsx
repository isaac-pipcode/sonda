import React, { useEffect, useMemo, useState } from "react";
import { SondaAPI } from "./sonda_api_client";
import { abrirFicha } from "./SondaMesa.jsx";

/*
  SONDA — Retorno ao FSA por obra (Análises › Retorno ao FSA por obra)
  =================================================================
  Fonte: resposta da ANCINE ao pedido de LAI 01481.000708/2026-13 (retorno de
  2016 a 2025 por contrato de investimento), ligada à obra pelo CPB e cruzada com
  o FSA liberado (conj. 22) e a bilheteria (conj. 28). Toda a conta é da API
  (/api/retorno); a tela só lê.

  Quatro blocos, nesta ordem:
   1. A pergunta: a taxa de retorno varia com o FSA liberado e com o público?
      Quadrantes (mediana do FSA liberado × mediana de público) e a matriz de quartis,
      com a escolha do universo (principal e as três variantes de sensibilidade).
   2. Dispersão FSA liberado × taxa de retorno, com o público no tamanho do ponto.
   3. Busca rápida e comparação lado a lado (até 6 filmes; o link guarda a seleção).
   4. Tabela completa, ordenável, com CSV.
*/

export const S = {
  tinta: "#0B0D10", papel: "#FFFFFF", painel: "#F2F3F5", linha: "#D9DCE0", mudo: "#5B6068",
  sinal: "#FF3D2E", sinalTxt: "#C42A1E", sonar: "#00796B", hachura: "#8A909A",
};
export const FONTE_UI = "'Archivo Variable','Archivo',sans-serif";
export const FONTE_NUM = "'IBM Plex Mono',monospace";
const MAX_COMPARAR = 6;
const POR_PAGINA = 25;

// ——— formatos ———
export const nf = (v, d = 0) => (v == null || Number.isNaN(Number(v)) ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
export const reais = (v) => {
  if (v == null) return "—";
  const a = Math.abs(v);
  if (a >= 1e6) return `R$ ${nf(v / 1e6, a >= 1e8 ? 0 : 2)} mi`;
  if (a >= 1e3) return `R$ ${nf(v / 1e3, 0)} mil`;
  return `R$ ${nf(v, 0)}`;
};
export const pct = (v, d = 1) => (v == null ? "—" : `${nf(v * 100, d)}%`);
export const curto = (v) => (v >= 1e6 ? `${nf(v / 1e6, v >= 1e7 ? 0 : 1)} mi` : v >= 1e3 ? `${nf(v / 1e3, 0)} mil` : nf(v, v < 1 ? 2 : 0));
// regra da Sonda: listas, menus e seletores em ordem alfabética (rankings dizem o critério)
export const alfa = (a, b) => String(a).localeCompare(String(b), "pt-BR", { sensitivity: "base", numeric: true });
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// medidas da comparação e da tabela: [chave, rótulo, formato]
const MEDIDAS = [
  ["fsa_liberado", "FSA liberado", reais],
  ["retorno_fsa", "Retorno ao FSA (2016–2025)", reais],
  ["taxa_retorno", "Taxa de retorno (retorno ÷ liberado)", (v) => pct(v, 1)],
  ["publico", "Público em salas", (v) => nf(v)],
  ["renda", "Renda bruta em salas", reais],
  ["retorno_por_espectador", "Retorno por espectador", (v) => (v == null ? "—" : `R$ ${nf(v, 2)}`)],
  ["retorno_sobre_renda", "Retorno ÷ renda em salas", (v) => pct(v, 1)],
  ["n_contratos_retorno", "Contratos com retorno (LAI)", (v) => nf(v)],
  ["n_contratos_fsa", "Contratos FSA ligados à obra", (v) => nf(v)],
];

// definição de cada medida, mostrada no (i) ao lado do rótulo
const DEFINICOES = {
  fsa_liberado: "Soma do valor liberado pelo FSA nos contratos ligados à obra (produção, comercialização e suporte automático). Fonte: ANCINE, contratos do FSA (dados abertos, conjunto 22). R$ correntes.",
  retorno_fsa: "Valor devolvido ao FSA pela obra de 01/01/2016 a 31/12/2025, somado entre os seus contratos. Fonte: ANCINE, resposta ao pedido de LAI 01481.000708/2026-13. A planilha só traz retornos positivos.",
  taxa_retorno: "Retorno ao FSA dividido pelo FSA liberado na obra. 10% significa que voltaram ao fundo R$ 0,10 por real liberado.",
  publico: "Total de ingressos vendidos em salas de exibição. Fonte: ANCINE, listagem de filmes lançados (OCA, 1995–2025); na falta dela, arquivo por distribuidora (dados abertos, conjunto 28).",
  renda: "Renda bruta de bilheteria em salas, antes das partes do exibidor e da distribuidora. Fonte: ANCINE, listagem de filmes lançados (OCA, 1995–2025); na falta dela, conjunto 28. R$ correntes.",
  retorno_por_espectador: "Retorno ao FSA dividido pelo público em salas.",
  retorno_sobre_renda: "Retorno ao FSA dividido pela renda bruta em salas. Acima de 100%, a obra devolveu mais do que arrecadou em salas: parte do retorno vem de outras janelas (TV, VoD, licenciamento).",
  n_contratos_retorno: "Número de contratos da obra que aparecem na planilha da LAI com retorno positivo.",
  n_contratos_fsa: "Número de contratos do FSA ligados à obra na série de contratos.",
};

// (i): definição sob demanda, por clique ou toque (o title cobre o cursor)
function Info({ texto }) {
  const [aberto, setAberto] = useState(false);
  return (
    <span style={{ position: "relative", display: "inline-block", marginLeft: 6, verticalAlign: "middle" }}>
      <button type="button" aria-label="O que é isto?" aria-expanded={aberto} title={texto} onClick={() => setAberto(!aberto)}
        style={{ width: 22, height: 22, borderRadius: "50%", border: `1px solid ${S.mudo}`, background: S.papel, color: S.mudo, fontFamily: FONTE_UI, fontSize: 12.5, fontWeight: 700, lineHeight: "20px", padding: 0, cursor: "pointer" }}>i</button>
      {aberto && (
        <span role="note" style={{ position: "absolute", zIndex: 5, top: 28, left: 0, width: 280, padding: "10px 12px", background: S.tinta, color: S.papel, fontSize: 13.5, fontWeight: 400, lineHeight: 1.45, boxShadow: "0 6px 18px rgba(0,0,0,.2)" }}>{texto}</span>
      )}
    </span>
  );
}

// "Como ler esta tela": critérios da leitura principal, em ordem alfabética do termo
function ComoLer({ h }) {
  const a = h?.principal, u = h?.universo;
  const itens = [
    ["Grupos", a ? `as obras são separadas pela mediana do FSA liberado (${reais(a.mediana_fsa_liberado)}) e pela mediana do público (${nf(a.mediana_publico)} espectadores), o que forma quatro grupos de tamanho parecido. A mediana divide as obras em duas metades sem fixar um limite arbitrário; a tabela de quartis detalha a mesma divisão em quatro faixas. O FSA liberado é o investimento do fundo na obra, não o orçamento total do filme, que a base não registra.` : null],
    ["Leitura principal", u ? `${nf(u.obras_no_teste)} obras que (1) foram lançadas em sala entre ${u.ano_de} e ${u.ano_ate}, porque o retorno informado cobre só 2016–2025: obras anteriores já teriam devolvido parte do valor fora da janela, e obras de 2024–2025 ainda não tiveram tempo de retornar; (2) têm FSA liberado e bilheteria conhecidos; (3) têm ligação contrato→obra com confiança de pelo menos ${nf(u.confianca_min, 2)}; (4) têm o investimento completo na base (saem ${nf(u.obras_com_investimento_incompleto)}).` : null],
    ["Taxa agregada e taxa mediana", "a taxa agregada é a soma dos retornos do grupo dividida pela soma do FSA liberado no grupo, e por isso pesa mais as obras com mais investimento; a taxa mediana é a da obra típica do grupo. As duas aparecem lado a lado."],
    ["Variantes", u ? `os botões acima dos grupos refazem a leitura com só os vínculos confirmados, com as obras de investimento possivelmente incompleto, ou contando como retorno zero as ${nf(u.obras_fsa_sem_retorno_informado)} obras com FSA que não constam da planilha da LAI. Se o resultado se mantém nas variantes, ele não depende dessas escolhas.` : null],
  ].filter(([, t]) => t).sort((x, y) => alfa(x[0], y[0]));
  return (
    <details style={{ border: `1px solid ${S.linha}`, padding: "12px 16px", maxWidth: 980 }}>
      <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 16, minHeight: 28 }}>Como ler esta tela</summary>
      <dl style={{ margin: "12px 0 0", display: "flex", flexDirection: "column", gap: 10, fontSize: 15, lineHeight: 1.55 }}>
        {itens.map(([t, d]) => <div key={t}><dt style={{ display: "inline", fontWeight: 700 }}>{t}: </dt><dd style={{ display: "inline", margin: 0 }}>{d}</dd></div>)}
      </dl>
    </details>
  );
}

const UNIVERSOS = [
  ["principal", "Leitura principal"],
  ["so_vinculo_confirmado", "Só vínculo confirmado"],
  ["com_investimento_incompleto", "Com investimento possivelmente incompleto"],
  ["sensibilidade_ausentes_zero", "Obras sem retorno informado = zero"],
];
// grupos da leitura: rótulos literais, com os cortes da mediana em números
const QUADRANTES = [
  ["liberado_acima_publico_acima", true, true],
  ["liberado_acima_publico_ate", true, false],
  ["liberado_ate_publico_acima", false, true],
  ["liberado_ate_publico_ate", false, false],
];
const rotQuadrante = (inv, pub, a) => `FSA liberado ${inv ? "acima de" : "até"} ${reais(a?.mediana_fsa_liberado)} · público ${pub ? "acima de" : "até"} ${nf(a?.mediana_publico)}`;

// seleção da comparação no hash (#/analises/retorno?c=CPB1,CPB2): link compartilhável
function lerSelecao() {
  const h = typeof window !== "undefined" ? window.location.hash : "";
  const i = h.indexOf("?");
  const c = i < 0 ? null : new URLSearchParams(h.slice(i + 1)).get("c");
  return c ? c.split(",").filter(Boolean).slice(0, MAX_COMPARAR) : [];
}
function gravarSelecao(cpbs) {
  const base = window.location.hash.split("?")[0] || "#/analises/retorno";
  const q = cpbs.length ? `?c=${cpbs.join(",")}` : "";
  // replaceState não dispara hashchange: a tela não é remontada a cada clique
  window.history?.replaceState?.(null, "", `${base}${q}`);
}

const quadranteDe = (o, a) => (a?.mediana_fsa_liberado == null || o.fsa_liberado == null || o.publico == null ? null
  : rotQuadrante(o.fsa_liberado > a.mediana_fsa_liberado, o.publico > a.mediana_publico, a));

// ——— blocos ———
const caixa = { border: `1px solid ${S.linha}`, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 6, minWidth: 0 };
const btn = { minHeight: 44, padding: "0 14px", border: `1px solid ${S.tinta}`, background: S.papel, color: S.tinta, fontFamily: FONTE_UI, fontWeight: 600, fontSize: 14.5, cursor: "pointer" };
const campo = { minHeight: 44, border: `1px solid ${S.tinta}`, background: S.papel, padding: "0 10px", fontFamily: FONTE_UI, fontSize: 15, color: S.tinta };

function Barra({ v, max, cor = S.sonar }) {
  const w = v == null || !max ? 0 : Math.max(2, (v / max) * 100);
  return (
    <span aria-hidden="true" style={{ display: "block", height: 8, background: S.painel, borderRadius: 4 }}>
      <span style={{ display: "block", height: 8, width: `${Math.min(100, w)}%`, background: cor, borderRadius: 4 }} />
    </span>
  );
}

// 1. A pergunta: quadrantes + matriz de quartis
function Hipotese({ h, universo, setUniverso }) {
  const a = h?.[universo];
  if (!a || !a.quadrantes) return <p style={{ margin: 0, color: S.mudo }}>Obras insuficientes para esta leitura.</p>;
  const q = a.quadrantes;
  const maxTaxa = Math.max(...QUADRANTES.map(([k]) => q[k]?.taxa_agregada || 0));
  const cg = q.liberado_acima_publico_acima, bp = q.liberado_ate_publico_ate, bg = q.liberado_ate_publico_acima;
  const vezes = cg?.taxa_agregada && bp?.taxa_agregada ? cg.taxa_agregada / bp.taxa_agregada : null;
  const matriz = a.matriz_investimento_x_publico || [];
  const maxCel = Math.max(0.0001, ...matriz.flat().map((c) => c.taxa_mediana || 0));
  const cortes = (cs, f) => ["até " + f(cs[0]), `${f(cs[0])}–${f(cs[1])}`, `${f(cs[1])}–${f(cs[2])}`, "acima de " + f(cs[2])];
  const rotInv = a.cortes_fsa_liberado ? cortes(a.cortes_fsa_liberado, (v) => `R$ ${curto(v)}`) : [];
  const rotPub = a.cortes_publico ? cortes(a.cortes_publico, curto) : [];
  const rho = (v) => (v == null ? "—" : nf(v, 2));
  return (
    <section aria-labelledby="h-hip" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <h2 id="h-hip" style={{ margin: 0, fontSize: 22, fontWeight: 700, lineHeight: 1.3, maxWidth: 900 }}>
        {vezes != null && <>Nas obras com FSA liberado e público acima das medianas, a taxa de retorno agregada é <span style={{ color: S.sinalTxt }}>{nf(vezes, 1)} vezes</span> a das obras com ambos até as medianas. </>}
        {(a.spearman_taxa_x_publico ?? 0) - (a.spearman_taxa_x_investimento ?? 0) > 0.15
          ? <>A taxa se associa mais ao público do que ao FSA liberado{bg && cg ? <>: entre as obras com público acima da mediana, ela é de {pct(bg.taxa_agregada)} com FSA até a mediana e de {pct(cg.taxa_agregada)} com FSA acima</> : null}.</>
          : <>Neste universo, o FSA liberado e o público se associam à taxa em grau parecido.</>}
      </h2>
      <div role="radiogroup" aria-label="Universo da leitura" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {UNIVERSOS.filter(([k]) => h[k]).sort((a, b) => alfa(a[1], b[1])).map(([k, r]) => (
          <button key={k} type="button" role="radio" aria-checked={universo === k} onClick={() => setUniverso(k)}
            style={{ ...btn, background: universo === k ? S.tinta : S.papel, color: universo === k ? S.papel : S.tinta }}>{r} ({nf(h[k].n)})</button>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
        {QUADRANTES.map(([k, inv, pub]) => {
          const g = q[k], r = rotQuadrante(inv, pub, a);
          return (
            <div key={k} style={caixa}>
              <span style={{ fontSize: 14.5, fontWeight: 700 }}>{r}</span>
              <span style={{ fontFamily: FONTE_NUM, fontSize: 30, fontWeight: 600, lineHeight: 1.05 }}>{pct(g?.taxa_agregada)}</span>
              <Barra v={g?.taxa_agregada} max={maxTaxa} />
              <span style={{ fontSize: 13.5, color: S.mudo, lineHeight: 1.45 }}>
                devolvido do FSA liberado no grupo · obra típica (mediana): {pct(g?.taxa_mediana)} · {nf(g?.n)} obras · {reais(g?.retorno_fsa)} de {reais(g?.fsa_liberado)}
              </span>
            </div>
          );
        })}
      </div>
      <p style={{ margin: 0, fontSize: 14.5, color: S.mudo, lineHeight: 1.5, maxWidth: 900 }}>
        Os cortes são as medianas do FSA liberado ({reais(a.mediana_fsa_liberado)}) e do público ({nf(a.mediana_publico)} espectadores) nas obras desta leitura.
        Correlação de postos com a taxa: FSA liberado <strong style={{ color: S.tinta }}>{rho(a.spearman_taxa_x_investimento)}</strong>, público <strong style={{ color: S.tinta }}>{rho(a.spearman_taxa_x_publico)}</strong>,
        público por real investido <strong style={{ color: S.tinta }}>{rho(a.spearman_taxa_x_publico_por_real)}</strong>. Descreve associação, não causa.
      </p>

      {matriz.length === 4 && (
        <figure style={{ margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          <figcaption style={{ fontSize: 16, fontWeight: 700 }}>Taxa da obra típica (mediana), por faixa de FSA liberado e de público</figcaption>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "separate", borderSpacing: 2, fontSize: 14, minWidth: 620 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ textAlign: "left", padding: "4px 8px", fontWeight: 600, color: S.mudo }}>FSA liberado ↓ · público →</th>
                  {rotPub.map((r) => <th key={r} scope="col" style={{ padding: "4px 8px", fontWeight: 600, fontFamily: FONTE_NUM, fontSize: 12.5 }}>{r}</th>)}
                </tr>
              </thead>
              <tbody>
                {matriz.map((linha, i) => (
                  <tr key={i}>
                    <th scope="row" style={{ textAlign: "left", padding: "4px 8px", fontWeight: 600, fontFamily: FONTE_NUM, fontSize: 12.5 }}>{rotInv[i]}</th>
                    {linha.map((c, j) => {
                      const f = c.taxa_mediana == null ? 0 : c.taxa_mediana / maxCel;
                      return (
                        <td key={j} title={`${c.n} obras · agregada ${pct(c.taxa_agregada)}`}
                          style={{ padding: "10px 8px", textAlign: "center", fontFamily: FONTE_NUM, background: c.n ? `rgba(0,121,107,${0.08 + 0.72 * f})` : S.painel, color: f > 0.55 ? S.papel : S.tinta, minWidth: 110 }}>
                          {c.n ? pct(c.taxa_mediana) : "—"}<br /><span style={{ fontSize: 11.5, opacity: 0.85 }}>{nf(c.n)} obras</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ margin: 0, fontSize: 14, color: S.mudo, lineHeight: 1.5, maxWidth: 900 }}>
            Como ler: cada coluna fixa uma faixa de público, e de cima para baixo o FSA liberado aumenta; cada linha fixa uma faixa de FSA liberado, e da esquerda para a direita o público aumenta.
            Faixas em quartis (um quarto das obras cada). Células com menos obras oscilam mais; passe o cursor para ver a taxa agregada.
          </p>
        </figure>
      )}
    </section>
  );
}

// 2. Dispersão: FSA liberado (log) × taxa de retorno (log); raio = público
function Dispersao({ obras, sel, aoAlternar, soTeste }) {
  const W = 820, H = 440, E = 64, B = 46, T = 14, D = 44;
  const [sob, setSob] = useState(null);
  const pts = obras.filter((o) => o.fsa_liberado > 0 && o.taxa_retorno > 0 && (!soTeste || o.no_teste));
  if (pts.length < 3) return <p style={{ margin: 0, color: S.mudo }}>Poucas obras com FSA liberado e retorno para o gráfico.</p>;
  const lx = pts.map((o) => Math.log10(o.fsa_liberado)), ly = pts.map((o) => Math.log10(o.taxa_retorno));
  const x0 = Math.floor(Math.min(...lx)), x1 = Math.ceil(Math.max(...lx)), y0 = Math.floor(Math.min(...ly)), y1 = Math.ceil(Math.max(...ly));
  const px = (v) => E + ((Math.log10(v) - x0) / (x1 - x0)) * (W - E - D);
  const py = (v) => H - B - ((Math.log10(v) - y0) / (y1 - y0)) * (H - B - T);
  const maxPub = Math.max(1, ...pts.map((o) => o.publico || 0));
  const r = (o) => (o.publico ? 3 + 13 * Math.sqrt(o.publico / maxPub) : 3);
  const marcas = pts.map((o) => ({ o, cx: px(o.fsa_liberado), cy: py(o.taxa_retorno), r: r(o) })).sort((a, b) => b.r - a.r);
  const aoMover = (e) => {
    const rc = e.currentTarget.getBoundingClientRect(), k = W / rc.width;
    const mx = (e.clientX - rc.left) * k, my = (e.clientY - rc.top) * k;
    let melhor = null, dist = 600;
    marcas.forEach((m) => { const d = (m.cx - mx) ** 2 + (m.cy - my) ** 2; if (d < dist) { dist = d; melhor = m; } });
    setSob(melhor);
  };
  const decadas = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const selecionadas = marcas.filter((m) => sel.includes(m.o.cpb));
  const rotY = (e) => `${nf(10 ** e * 100, Math.max(0, -e - 2))}%`;
  return (
    <figure style={{ margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`Dispersão de ${pts.length} obras: FSA liberado no eixo horizontal, taxa de retorno no vertical, ambos em escala logarítmica; o tamanho do ponto é o público.`}
        style={{ width: "100%", height: "auto", display: "block", cursor: "crosshair" }}
        onMouseMove={aoMover} onMouseLeave={() => setSob(null)} onClick={() => sob && aoAlternar(sob.o.cpb)}>
        {decadas(x0, x1).map((e) => (
          <g key={`x${e}`}>
            <line x1={px(10 ** e)} x2={px(10 ** e)} y1={T} y2={H - B} stroke={S.linha} />
            <text x={px(10 ** e)} y={H - B + 18} textAnchor="middle" fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>R$ {curto(10 ** e)}</text>
          </g>
        ))}
        {decadas(y0, y1).map((e) => (
          <g key={`y${e}`}>
            <line x1={E} x2={W - D} y1={py(10 ** e)} y2={py(10 ** e)} stroke={10 ** e === 1 ? S.tinta : S.linha} strokeDasharray={10 ** e === 1 ? "4 3" : undefined} />
            <text x={E - 8} y={py(10 ** e) + 4} textAnchor="end" fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>{rotY(e)}</text>
          </g>
        ))}
        {y1 >= 0 && y0 <= 0 && <text x={E + 6} y={py(1) - 6} fontFamily={FONTE_UI} fontSize="12.5" fill={S.tinta} stroke={S.papel} strokeWidth="4" paintOrder="stroke">100%: devolveu todo o FSA liberado</text>}
        <text x={(E + W - D) / 2} y={H - 6} textAnchor="middle" fontFamily={FONTE_UI} fontSize="13" fill={S.tinta}>FSA liberado na obra (escala log)</text>
        <text transform={`translate(14 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle" fontFamily={FONTE_UI} fontSize="13" fill={S.tinta}>taxa de retorno (escala log)</text>
        {marcas.map((m) => (
          <circle key={m.o.cpb} cx={m.cx} cy={m.cy} r={m.r} fill={m.o.no_teste ? S.sonar : "none"} fillOpacity={m.o.no_teste ? 0.35 : 0}
            stroke={m.o.no_teste ? S.papel : S.hachura} strokeWidth={m.o.no_teste ? 1 : 1.2} />
        ))}
        {selecionadas.map((m) => (
          <g key={`s${m.o.cpb}`} pointerEvents="none">
            <circle cx={m.cx} cy={m.cy} r={m.r + 3} fill="none" stroke={S.sinal} strokeWidth="2.5" />
            <text x={m.cx + (m.cx > W * 0.7 ? -m.r - 6 : m.r + 6)} y={m.cy + 4} textAnchor={m.cx > W * 0.7 ? "end" : "start"} fontFamily={FONTE_UI} fontSize="12.5" fontWeight="700"
              fill={S.tinta} stroke={S.papel} strokeWidth="4" paintOrder="stroke">{m.o.obra}</text>
          </g>
        ))}
        {sob && (
          <g pointerEvents="none">
            <circle cx={sob.cx} cy={sob.cy} r={sob.r + 3} fill="none" stroke={S.tinta} strokeWidth="2" />
            <text x={sob.cx + (sob.cx > W * 0.6 ? -12 : 12)} y={sob.cy - 12} textAnchor={sob.cx > W * 0.6 ? "end" : "start"} fontFamily={FONTE_UI} fontSize="13"
              fill={S.tinta} stroke={S.papel} strokeWidth="4" paintOrder="stroke">
              <tspan fontWeight="700">{sob.o.obra}</tspan> · {reais(sob.o.fsa_liberado)} · {pct(sob.o.taxa_retorno)} · {nf(sob.o.publico)} esp.
            </text>
          </g>
        )}
      </svg>
      <figcaption style={{ fontSize: 14, color: S.mudo, lineHeight: 1.5 }}>
        Cada círculo é uma obra; a área cresce com o público em salas. <span style={{ color: S.sonar, fontWeight: 600 }}>Cheio</span>: entra na leitura principal.
        Vazado: fica fora (lançada fora de 2016–2023, sem bilheteria, vínculo incerto ou investimento possivelmente incompleto).
        Passe o cursor para ler a obra; clique para pôr ou tirar da comparação.
      </figcaption>
    </figure>
  );
}

// 3. Busca rápida
function Busca({ obras, sel, aoAlternar }) {
  const [q, setQ] = useState("");
  const termo = semAcento(q.trim());
  const achados = termo.length < 2 ? [] : obras.filter((o) => semAcento(`${o.obra} ${o.proponente || ""} ${o.distribuidora || ""} ${o.cpb}`).includes(termo)).sort((a, b) => alfa(a.obra, b.obra)).slice(0, 8);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: "1 1 360px", minWidth: 0 }}>
      <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 14, color: S.mudo }}>Buscar filme, produtora, distribuidora ou CPB
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ex.: Bacurau, Paris Filmes, B19…" style={campo} />
      </label>
      {termo.length >= 2 && (
        <ul aria-label="Resultados da busca" style={{ listStyle: "none", margin: 0, padding: 0, border: `1px solid ${S.linha}` }}>
          {achados.length === 0 && <li style={{ padding: "10px 12px", color: S.mudo }}>Nenhuma obra com retorno informado corresponde à busca.</li>}
          {achados.map((o) => {
            const ja = sel.includes(o.cpb);
            return (
              <li key={o.cpb} style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", padding: "4px 4px 4px 12px", borderBottom: `1px solid ${S.linha}` }}>
                <span style={{ minWidth: 0 }}>
                  <strong>{o.obra}</strong> <span style={{ color: S.mudo, fontSize: 13.5 }}>{[o.ano_lancamento, reais(o.fsa_liberado), `taxa ${pct(o.taxa_retorno)}`].filter(Boolean).join(" · ")}</span>
                </span>
                <button type="button" onClick={() => aoAlternar(o.cpb)} disabled={!ja && sel.length >= MAX_COMPARAR} style={{ ...btn, minHeight: 40, flex: "none" }}>
                  {ja ? "Tirar" : "Comparar"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// 3b. Comparação lado a lado
function Comparacao({ obras, sel, aoAlternar, analise }) {
  const lista = sel.map((c) => obras.find((o) => o.cpb === c)).filter(Boolean);
  if (!lista.length) return <p style={{ margin: 0, fontSize: 15, color: S.mudo }}>Busque um filme ou clique num ponto do gráfico para compará-lo (até {MAX_COMPARAR}).</p>;
  const maxDe = (k) => Math.max(...lista.map((o) => o[k] || 0));
  const comBarra = new Set(["taxa_retorno", "fsa_liberado", "retorno_fsa", "publico"]);
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "collapse", fontSize: 14.5, minWidth: 200 + 180 * lista.length }}>
        <caption style={{ position: "absolute", left: -9999 }}>Comparação entre os filmes selecionados</caption>
        <thead>
          <tr style={{ borderBottom: `2px solid ${S.tinta}` }}>
            <th scope="col" style={{ textAlign: "left", padding: 8 }}>Medida</th>
            {lista.map((o) => (
              <th key={o.cpb} scope="col" style={{ textAlign: "left", padding: 8, verticalAlign: "bottom", width: 180 }}>
                <button type="button" className="lk" onClick={() => abrirFicha("obras", o.cpb)} style={{ border: "none", background: "none", padding: 0, font: "inherit", fontWeight: 700, color: S.sonar, textAlign: "left", cursor: "pointer" }}>{o.obra}</button>
                <div style={{ fontWeight: 400, fontSize: 13, color: S.mudo }}>{[o.ano_lancamento, o.uf_proponente, o.distribuidora].filter(Boolean).join(" · ")}</div>
                <button type="button" onClick={() => aoAlternar(o.cpb)} aria-label={`Tirar ${o.obra} da comparação`} style={{ ...btn, minHeight: 32, padding: "0 10px", fontSize: 13, marginTop: 4 }}>Tirar</button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...MEDIDAS].sort((a, b) => alfa(a[1], b[1])).map(([k, rot, f]) => (
            <tr key={k} style={{ borderBottom: `1px solid ${S.linha}` }}>
              <th scope="row" style={{ textAlign: "left", fontWeight: 600, padding: 8 }}>{rot}{DEFINICOES[k] && <Info texto={DEFINICOES[k]} />}</th>
              {lista.map((o) => (
                <td key={o.cpb} style={{ padding: 8, fontFamily: FONTE_NUM, color: o[k] == null ? S.hachura : S.tinta }}>
                  {f(o[k])}{comBarra.has(k) && <Barra v={o[k]} max={maxDe(k)} cor={k === "taxa_retorno" ? S.sinal : S.sonar} />}
                </td>
              ))}
            </tr>
          ))}
          <tr style={{ borderBottom: `1px solid ${S.linha}` }}>
            <th scope="row" style={{ textAlign: "left", fontWeight: 600, padding: 8 }}>Grupo na leitura principal</th>
            {lista.map((o) => <td key={o.cpb} style={{ padding: 8 }}>{o.no_teste ? quadranteDe(o, analise) : <span style={{ color: S.mudo }}>fora do teste</span>}</td>)}
          </tr>
          <tr>
            <th scope="row" style={{ textAlign: "left", fontWeight: 600, padding: 8 }}>Atenção</th>
            {lista.map((o) => (
              <td key={o.cpb} style={{ padding: 8, fontSize: 13.5, color: S.sinalTxt, lineHeight: 1.4 }}>
                {[o.investimento_incompleto ? "investimento possivelmente incompleto (taxa inflada)" : null,
                  (o.confianca_min ?? 1) < 1 ? "vínculo contrato→obra só pelo CPB da planilha" : null,
                  o.fsa_liberado == null ? "sem investimento ligado na série do FSA" : null,
                  o.publico == null ? "sem bilheteria" : null,
                  o.retorno_sobre_renda > 1 ? "retorno maior que a renda em salas: há receita fora das salas" : null].filter(Boolean).join("; ") || <span style={{ color: S.mudo }}>—</span>}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// 4. Tabela completa
function Tabela({ obras, sel, aoAlternar }) {
  const [ordem, setOrdem] = useState(["retorno_fsa", -1]);
  const [pagina, setPagina] = useState(0);
  const [col, dir] = ordem;
  const ordenadas = useMemo(() => [...obras].sort((a, b) => {
    const va = a[col], vb = b[col];
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    return (typeof va === "string" ? va.localeCompare(vb) : va - vb) * dir;
  }), [obras, col, dir]);
  const paginas = Math.max(1, Math.ceil(ordenadas.length / POR_PAGINA));
  const pg = Math.min(pagina, paginas - 1);
  const cols = [["obra", "Obra"], ["ano_lancamento", "Lançamento"], ...MEDIDAS.slice(0, 7).map(([k, r]) => [k, r])];
  const fmt = Object.fromEntries(MEDIDAS.map(([k, , f]) => [k, f]));
  return (
    <section aria-label="Todas as obras com retorno informado" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <p role="status" style={{ margin: 0, fontSize: 14, color: S.mudo }}>
        Ordem: {(cols.find(([id]) => id === col) || [, col])[1].toLowerCase()}, {col === "obra" ? (dir > 0 ? "de A a Z" : "de Z a A") : dir > 0 ? "do menor para o maior" : "do maior para o menor"}. Clique no cabeçalho de uma coluna para mudar o critério.
      </p>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 1180, fontSize: 14 }}>
          <caption style={{ position: "absolute", left: -9999 }}>Obras com retorno ao FSA informado</caption>
          <thead>
            <tr style={{ borderBottom: `2px solid ${S.tinta}` }}>
              <th scope="col" style={{ width: 44 }}><span style={{ position: "absolute", left: -9999 }}>Comparar</span></th>
              {cols.map(([id, r]) => (
                <th key={id} scope="col" aria-sort={col === id ? (dir > 0 ? "ascending" : "descending") : "none"} style={{ textAlign: id === "obra" ? "left" : "right", padding: 0 }}>
                  <button type="button" onClick={() => { setOrdem([id, col === id ? -dir : id === "obra" ? 1 : -1]); setPagina(0); }}
                    style={{ minHeight: 44, width: "100%", padding: "6px 8px", border: "none", background: "transparent", fontFamily: FONTE_UI, fontWeight: 700, fontSize: 13.5, textAlign: "inherit", cursor: "pointer", color: S.tinta }}>
                    {r}{col === id ? (dir > 0 ? " ▲" : " ▼") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ordenadas.slice(pg * POR_PAGINA, (pg + 1) * POR_PAGINA).map((o) => (
              <tr key={o.cpb} style={{ borderBottom: `1px solid ${S.linha}`, background: sel.includes(o.cpb) ? S.painel : "transparent" }}>
                <td style={{ textAlign: "center" }}>
                  <input type="checkbox" checked={sel.includes(o.cpb)} disabled={!sel.includes(o.cpb) && sel.length >= MAX_COMPARAR}
                    onChange={() => aoAlternar(o.cpb)} aria-label={`Comparar ${o.obra}`} style={{ width: 20, height: 20 }} />
                </td>
                <th scope="row" style={{ textAlign: "left", fontWeight: 600, padding: 8 }}>
                  {o.obra}{o.investimento_incompleto ? <span title="Investimento possivelmente incompleto" aria-label="investimento possivelmente incompleto" style={{ color: S.sinalTxt, marginLeft: 6 }}>⚠</span> : null}
                </th>
                <td style={{ padding: 8, textAlign: "right", fontFamily: FONTE_NUM }}>{o.ano_lancamento ?? "—"}</td>
                {MEDIDAS.slice(0, 7).map(([k]) => <td key={k} style={{ padding: 8, textAlign: "right", whiteSpace: "nowrap", fontFamily: FONTE_NUM, color: o[k] == null ? S.hachura : S.tinta }}>{fmt[k](o[k])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", gap: 12, alignItems: "center", fontSize: 14.5 }}>
        <button type="button" disabled={pg === 0} onClick={() => setPagina(pg - 1)} style={{ ...btn, opacity: pg === 0 ? 0.4 : 1 }}>← Anteriores</button>
        <span>Página {pg + 1} de {paginas}</span>
        <button type="button" disabled={pg >= paginas - 1} onClick={() => setPagina(pg + 1)} style={{ ...btn, opacity: pg >= paginas - 1 ? 0.4 : 1 }}>Seguintes →</button>
      </div>
    </section>
  );
}

function baixarCSV(obras) {
  const cab = ["cpb", "obra", "ano_lancamento", "tipo_obra", "uf_proponente", "proponente", "distribuidora", "fsa_contratado", "fsa_liberado",
    "retorno_fsa_2016_2025", "taxa_retorno", "publico", "renda", "retorno_por_espectador", "retorno_sobre_renda", "n_contratos_retorno",
    "n_contratos_fsa", "confianca_vinculo", "investimento_incompleto", "na_leitura_principal"];
  const ks = ["cpb", "obra", "ano_lancamento", "tipo_obra", "uf_proponente", "proponente", "distribuidora", "fsa_contratado", "fsa_liberado",
    "retorno_fsa", "taxa_retorno", "publico", "renda", "retorno_por_espectador", "retorno_sobre_renda", "n_contratos_retorno",
    "n_contratos_fsa", "confianca_min", "investimento_incompleto", "no_teste"];
  const cel = (v) => (v == null ? "" : typeof v === "boolean" ? (v ? "sim" : "") : /[",;\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const texto = [cab, ...obras.map((o) => ks.map((k) => o[k]))].map((l) => l.map(cel).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + texto], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = "sonda_retorno_fsa_por_obra.csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function RetornoPorFilme() {
  const [env, setEnv] = useState(null);
  const [erro, setErro] = useState(null);
  const [universo, setUniverso] = useState("principal");
  const [sel, setSel] = useState(lerSelecao);
  const [soTeste, setSoTeste] = useState(false);
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => SondaAPI.retorno()).then((e) => vivo && setEnv(e)).catch((e) => vivo && setErro(String(e?.message || e)));
    return () => { vivo = false; };
  }, []);
  const obras = env?.dados?.obras || [];
  const h = env?.dados?.hipotese;
  const alternar = (cpb) => setSel((s) => {
    const novo = s.includes(cpb) ? s.filter((c) => c !== cpb) : s.length >= MAX_COMPARAR ? s : [...s, cpb];
    gravarSelecao(novo);
    return novo;
  });
  const u = h?.universo;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 28, fontFamily: FONTE_UI }}>
      <header style={{ display: "flex", flexWrap: "wrap", gap: "16px 40px", alignItems: "flex-end", justifyContent: "space-between" }}>
        <div style={{ flex: "1 1 420px", minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          <h1 style={{ margin: 0, fontWeight: 800, fontStretch: "68%", fontSize: "clamp(30px, 4.4vw, 46px)", lineHeight: 1.05 }}>Retorno ao FSA por obra</h1>
          <p style={{ margin: 0, maxWidth: 780, fontSize: 16, lineHeight: 1.5, color: S.mudo }}>
            Valores devolvidos ao Fundo Setorial do Audiovisual por longa-metragem entre 2016 e 2025, informados pela ANCINE em resposta a pedido de
            acesso à informação (LAI 01481.000708/2026-13), relacionados ao FSA liberado em cada obra e ao seu desempenho em salas. A página examina
            se a taxa de retorno ao fundo varia com o FSA liberado na obra e com o público em salas.
            {u && <> {nf(u.obras_com_retorno_informado)} obras com retorno informado; {nf(u.obras_no_teste)} entram na leitura principal.</>}
          </p>
        </div>
        {obras.length > 0 && <button type="button" onClick={() => baixarCSV(obras)} style={btn}>Baixar CSV ({nf(obras.length)} obras)</button>}
      </header>

      {erro && <div role="alert" style={{ fontFamily: FONTE_NUM, color: S.sinalTxt }}>Não foi possível obter os dados: {erro}</div>}
      {!erro && !env && <div role="status" style={{ fontFamily: FONTE_NUM, color: S.mudo }}>Consultando a API…</div>}
      {env && !h && <p style={{ margin: 0, color: S.mudo }}>A base em uso ainda não traz o retorno por obra.</p>}

      {h && (
        <>
          <ComoLer h={h} />
          <Hipotese h={h} universo={universo} setUniverso={setUniverso} />

          <section aria-labelledby="h-comp" style={{ display: "flex", flexDirection: "column", gap: 14, borderTop: `1px solid ${S.linha}`, paddingTop: 20 }}>
            <h2 id="h-comp" style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>Comparar filmes</h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
              <Busca obras={obras} sel={sel} aoAlternar={alternar} />
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-end", paddingTop: 22 }}>
                {sel.length > 0 && <button type="button" onClick={() => { setSel([]); gravarSelecao([]); }} style={btn}>Limpar comparação</button>}
                <span role="status" style={{ fontSize: 14, color: S.mudo }}>{sel.length} de {MAX_COMPARAR} na comparação{sel.length ? " · o endereço da página guarda a seleção" : ""}</span>
              </div>
            </div>
            <Comparacao obras={obras} sel={sel} aoAlternar={alternar} analise={h.principal} />
          </section>

          <section aria-labelledby="h-disp" style={{ display: "flex", flexDirection: "column", gap: 12, borderTop: `1px solid ${S.linha}`, paddingTop: 20 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center", justifyContent: "space-between" }}>
              <h2 id="h-disp" style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>FSA liberado e taxa de retorno, obra a obra</h2>
              <label style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, fontSize: 14.5 }}>
                <input type="checkbox" checked={soTeste} onChange={(e) => setSoTeste(e.target.checked)} style={{ width: 20, height: 20 }} /> Só obras da leitura principal
              </label>
            </div>
            <Dispersao obras={obras} sel={sel} aoAlternar={alternar} soTeste={soTeste} />
          </section>

          {h.por_ano?.length > 0 && (
            <section aria-labelledby="h-ano" style={{ display: "flex", flexDirection: "column", gap: 10, borderTop: `1px solid ${S.linha}`, paddingTop: 20 }}>
              <h2 id="h-ano" style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>Por ano de lançamento</h2>
              <p style={{ margin: 0, fontSize: 14.5, color: S.mudo, maxWidth: 860 }}>Anos em ordem cronológica. Filmes recentes tiveram menos tempo para retornar dentro da janela 2016–2025: a taxa cai nos últimos anos por isso, não só por desempenho.</p>
              <div style={{ overflowX: "auto" }}>
                <table style={{ borderCollapse: "collapse", fontSize: 14, minWidth: 640 }}>
                  <thead><tr style={{ borderBottom: `2px solid ${S.tinta}` }}>
                    {["Ano", "Obras", "FSA liberado", "Retorno", "Taxa agregada", "Taxa mediana", "Postos: taxa × FSA liberado", "Postos: taxa × público"].map((c) => <th key={c} scope="col" style={{ padding: 8, textAlign: c === "Ano" ? "left" : "right" }}>{c}</th>)}
                  </tr></thead>
                  <tbody>
                    {h.por_ano.map((a) => (
                      <tr key={a.ano} style={{ borderBottom: `1px solid ${S.linha}`, fontFamily: FONTE_NUM }}>
                        <th scope="row" style={{ padding: 8, textAlign: "left" }}>{a.ano}</th>
                        <td style={{ padding: 8, textAlign: "right" }}>{nf(a.n)}</td>
                        <td style={{ padding: 8, textAlign: "right" }}>{reais(a.fsa_liberado)}</td>
                        <td style={{ padding: 8, textAlign: "right" }}>{reais(a.retorno_fsa)}</td>
                        <td style={{ padding: 8, textAlign: "right" }}>{pct(a.taxa_agregada)}</td>
                        <td style={{ padding: 8, textAlign: "right" }}>{pct(a.taxa_mediana)}</td>
                        <td style={{ padding: 8, textAlign: "right" }}>{a.spearman_taxa_x_investimento == null ? "—" : nf(a.spearman_taxa_x_investimento, 2)}</td>
                        <td style={{ padding: 8, textAlign: "right" }}>{a.spearman_taxa_x_publico == null ? "—" : nf(a.spearman_taxa_x_publico, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section aria-labelledby="h-tab" style={{ display: "flex", flexDirection: "column", gap: 10, borderTop: `1px solid ${S.linha}`, paddingTop: 20 }}>
            <h2 id="h-tab" style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>Todas as obras com retorno informado</h2>
            <Tabela obras={obras} sel={sel} aoAlternar={alternar} />
          </section>

          <details open style={{ fontSize: 14.5, lineHeight: 1.5, borderTop: `1px solid ${S.linha}`, paddingTop: 12 }}>
            <summary style={{ cursor: "pointer", minHeight: 44, display: "inline-flex", alignItems: "center", color: S.sonar, fontWeight: 600 }}>Ressalvas ({h.ressalvas.length})</summary>
            <ul style={{ margin: "4px 0 8px", paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6 }}>
              {[...h.ressalvas].sort(alfa).map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          </details>
        </>
      )}
    </div>
  );
}

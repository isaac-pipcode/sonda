import React, { useEffect, useMemo, useRef, useState } from "react";
import { SondaAPI } from "./sonda_api_client";
import { abrirFicha } from "./SondaMesa.jsx";
import { S, FONTE_UI, FONTE_NUM, nf, reais, pct, curto, alfa } from "./SondaRetorno.jsx";

/*
  SONDA — Correlações do retorno ao FSA (Análises › Correlações do retorno ao FSA)
  =============================================================================
  Toda a conta é da API (/api/retorno/correlacoes, sonda/correlacoes.py); a tela só lê.

  Ordem: matriz de correlações ligada à dispersão do par escolhido; coeficiente simples
  e coeficiente com a outra medida constante; o mesmo por ano; variantes do universo;
  o caso de 2018 (Arábia × Os Farofeiros) e a contagem de pares; método e ressalvas.
*/

const ARABIA = "B1700085300000", FAROFEIROS = "B1700611000000";
const COR_CASO = { [ARABIA]: S.sinal, [FAROFEIROS]: S.tinta };
const POSITIVA = "#00796B", NEGATIVA = "#C42A1E";

const ROTULO = {
  fsa_liberado: "FSA liberado", max_salas: "Máximo de salas", publico: "Público em salas",
  renda: "Renda bruta em salas", retorno_fsa: "Retorno ao FSA", taxa_retorno: "Taxa de retorno",
};
const FORMATO = { fsa_liberado: reais, max_salas: (v) => nf(v), publico: (v) => nf(v), renda: reais, retorno_fsa: reais, taxa_retorno: (v) => pct(v, Math.abs(v) < 0.001 ? 3 : 1) };
const EIXO = {
  fsa_liberado: (v) => `R$ ${curto(v)}`, max_salas: curto, publico: curto, renda: (v) => `R$ ${curto(v)}`, retorno_fsa: (v) => `R$ ${curto(v)}`,
  taxa_retorno: (v) => `${nf(v * 100, Math.max(0, -Math.floor(Math.log10(v)) - 2))}%`,
};
const MEDIDAS = Object.keys(ROTULO).sort((a, b) => alfa(ROTULO[a], ROTULO[b]));

// coeficiente com sinal tipográfico; −0,00 vira 0,00
const coef = (v) => (v == null ? "—" : nf(Math.abs(v) < 0.005 ? 0 : v, 2).replace("-", "−"));
const faixa = (c) => (c?.de == null ? "—" : `${coef(c.de)} a ${coef(c.ate)}`);
const incluiZero = (c) => c?.de != null && c.de <= 0 && c.ate >= 0;

// largura real do contêiner: os gráficos são desenhados em pixels, e o texto não encolhe no celular
function useLargura(padrao = 820) {
  const ref = useRef(null);
  const [w, setW] = useState(padrao);
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === "undefined") return undefined;
    const obs = new ResizeObserver(([e]) => { if (e.contentRect.width > 0) setW(Math.round(e.contentRect.width)); });
    obs.observe(ref.current);
    return () => obs.disconnect();
  }, []);
  return [ref, w];
}

const eixoTxt = { fontFamily: FONTE_NUM, fontSize: 12, fill: S.mudo };
const rotTxt = { fontFamily: FONTE_UI, fontSize: 13, fill: S.tinta };
const halo = { stroke: S.papel, strokeWidth: 4, paintOrder: "stroke" };
const nota = { margin: 0, fontSize: 14.5, color: S.mudo, lineHeight: 1.55, maxWidth: 860 };
const prosa = { margin: 0, fontSize: 16.5, lineHeight: 1.6, maxWidth: 820 };

function Secao({ id, titulo, children }) {
  return (
    <section aria-labelledby={id} style={{ display: "flex", flexDirection: "column", gap: 16, borderTop: `1px solid ${S.linha}`, paddingTop: 24 }}>
      <h2 id={id} style={{ margin: 0, fontSize: 23, fontWeight: 700, lineHeight: 1.3, maxWidth: 860 }}>{titulo}</h2>
      {children}
    </section>
  );
}

// ——— 1. matriz + dispersão ———
const fundoCelula = (r) => {
  const [cr, cg, cb] = r >= 0 ? [0, 121, 107] : [196, 42, 30];
  const f = Math.min(1, Math.abs(r)) * 0.9;
  const m = (c, base) => Math.round(base + (c - base) * f);
  return `rgb(${m(cr, 242)},${m(cg, 243)},${m(cb, 245)})`;
};

function Matriz({ matriz, par, setPar }) {
  const por = useMemo(() => Object.fromEntries(matriz.flatMap((c) => [[`${c.x}|${c.y}`, c], [`${c.y}|${c.x}`, c]])), [matriz]);
  const linhas = MEDIDAS.slice(1), colunas = MEDIDAS.slice(0, -1);
  const ativo = (a, b) => (par[0] === a && par[1] === b) || (par[0] === b && par[1] === a);
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "separate", borderSpacing: 2, fontSize: 13.5 }}>
        <caption style={{ position: "absolute", left: -9999 }}>Correlação de postos entre as medidas</caption>
        <thead><tr><td />{colunas.map((c) => <th key={c} scope="col" style={{ width: 74, padding: "4px 0", fontWeight: 600, verticalAlign: "bottom", lineHeight: 1.2, fontSize: "clamp(11px, 3vw, 12.5px)" }}>{ROTULO[c]}</th>)}</tr></thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={l}>
              <th scope="row" style={{ textAlign: "left", padding: "0 8px 0 0", fontWeight: 600, lineHeight: 1.2, minWidth: 70 }}>{ROTULO[l]}</th>
              {colunas.map((c, j) => {
                const v = j <= i ? por[`${l}|${c}`] : null;
                if (!v) return <td key={c} />;
                const sel = ativo(l, c);
                return (
                  <td key={c} style={{ padding: 0 }}>
                    <button type="button" aria-pressed={sel} onClick={() => setPar([c, l])}
                      aria-label={`${ROTULO[l]} e ${ROTULO[c]}: ${coef(v.r)}. Ver a dispersão.`}
                      title={`${ROTULO[l]} × ${ROTULO[c]}: ${coef(v.r)} (IC 95%: ${faixa(v)}; ${nf(v.n)} obras)`}
                      style={{ width: "100%", minWidth: 46, padding: 0, height: 50, border: "none", boxShadow: sel ? `inset 0 0 0 3px ${S.tinta}` : "none", background: fundoCelula(v.r ?? 0),
                        color: Math.abs(v.r ?? 0) > 0.6 ? S.papel : S.tinta, fontFamily: FONTE_NUM, fontSize: 15, fontWeight: sel ? 700 : 500, cursor: "pointer" }}>
                      {coef(v.r)}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


function ticksLog(a, b, largura) {
  const todos = Array.from({ length: 15 }, (_, i) => 10 ** (i - 6)).filter((v) => v >= a * 0.999 && v <= b * 1.001);
  const passo = Math.ceil(todos.length / Math.max(2, Math.floor(largura / 74)));
  return todos.filter((_, i) => i % passo === 0);
}

function Dispersao({ obras, par, corr }) {
  const [ref, W] = useLargura(620);
  const [sob, setSob] = useState(null);
  const [mx, my] = par;
  const H = Math.max(320, Math.min(440, W * 0.72)), E = 66, D = 14, T = 12, B = 50;
  useEffect(() => setSob(null), [mx, my]);
  const pts = obras.filter((o) => o[mx] > 0 && o[my] > 0);
  const lim = (k) => { const v = pts.map((o) => Math.log10(o[k])); const a = Math.min(...v), b = Math.max(...v), f = (b - a) * 0.04 || 0.5; return [a - f, b + f]; };
  if (pts.length < 3) return <p style={nota}>Poucas obras com as duas medidas.</p>;
  const [x0, x1] = lim(mx), [y0, y1] = lim(my);
  const px = (v) => E + ((Math.log10(v) - x0) / (x1 - x0)) * (W - E - D);
  const py = (v) => H - B - ((Math.log10(v) - y0) / (y1 - y0)) * (H - B - T);
  const marcas = pts.map((o) => ({ o, cx: px(o[mx]), cy: py(o[my]) }));
  const mover = (e) => {
    const rc = e.currentTarget.getBoundingClientRect(), x = e.clientX - rc.left, y = e.clientY - rc.top;
    let m = null, d = 500;
    marcas.forEach((p) => { const q = (p.cx - x) ** 2 + (p.cy - y) ** 2; if (q < d) { d = q; m = p; } });
    setSob(m);
  };
  const caso = marcas.filter((m) => COR_CASO[m.o.cpb]);
  const lado = (cx) => (cx > W * 0.6 ? ["end", -10] : ["start", 10]);
  return (
    <figure ref={ref} style={{ margin: 0, minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      <figcaption style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.35 }}>
        {ROTULO[my]} × {ROTULO[mx].toLowerCase().replace("fsa", "FSA")}: {coef(corr?.r)} <span style={{ fontWeight: 400, color: S.mudo, fontSize: 14 }}>(IC 95%: {faixa(corr)}; {nf(corr?.n)} obras)</span>
      </figcaption>
      <svg width={W} height={H} role="img" aria-label={`Dispersão de ${pts.length} obras: ${ROTULO[mx]} no eixo horizontal e ${ROTULO[my]} no vertical, em escala logarítmica.`}
        style={{ display: "block", maxWidth: "100%", cursor: "crosshair", touchAction: "pan-y" }} onMouseMove={mover} onClick={mover} onMouseLeave={() => setSob(null)}>
        {ticksLog(10 ** x0, 10 ** x1, W - E - D).map((v) => (
          <g key={`x${v}`}><line x1={px(v)} x2={px(v)} y1={T} y2={H - B} stroke={S.linha} /><text {...eixoTxt} x={px(v)} y={H - B + 18} textAnchor="middle">{EIXO[mx](v)}</text></g>
        ))}
        {ticksLog(10 ** y0, 10 ** y1, (H - B - T) * 1.8).map((v) => (
          <g key={`y${v}`}><line x1={E} x2={W - D} y1={py(v)} y2={py(v)} stroke={S.linha} /><text {...eixoTxt} x={E - 8} y={py(v) + 4} textAnchor="end">{EIXO[my](v).replace("R$ ", "")}</text></g>
        ))}
        <text {...rotTxt} x={(E + W - D) / 2} y={H - 8} textAnchor="middle">{ROTULO[mx]} (escala logarítmica)</text>
        <text {...rotTxt} transform={`translate(13 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle">{ROTULO[my]}{["fsa_liberado", "renda", "retorno_fsa"].includes(my) ? " (R$)" : ""}</text>
        {marcas.map((m) => <circle key={m.o.cpb} cx={m.cx} cy={m.cy} r="4" fill={S.sonar} fillOpacity="0.4" stroke={S.papel} strokeWidth="0.75" />)}
        {caso.map((m) => {
          const [ancora, dx] = lado(m.cx);
          return (
            <g key={m.o.cpb} pointerEvents="none">
              <circle cx={m.cx} cy={m.cy} r="6.5" fill={COR_CASO[m.o.cpb]} stroke={S.papel} strokeWidth="2" />
              <text {...rotTxt} {...halo} x={m.cx + dx} y={m.cy + 4} textAnchor={ancora} fontWeight="700">{nomeCaso(m.o)}</text>
            </g>
          );
        })}
        {sob && <circle cx={sob.cx} cy={sob.cy} r="8" fill="none" stroke={S.tinta} strokeWidth="2" pointerEvents="none" />}
      </svg>
      <p role="status" style={{ ...nota, minHeight: 44 }}>
        {sob ? <><button type="button" onClick={() => abrirFicha("obras", sob.o.cpb)} style={{ border: "none", background: "none", padding: 0, font: "inherit", fontWeight: 700, color: S.sonar, cursor: "pointer", textDecoration: "underline" }}>{sob.o.obra}</button> ({sob.o.ano_lancamento}): {ROTULO[mx].toLowerCase().replace("fsa", "FSA")}, {FORMATO[mx](sob.o[mx])}; {ROTULO[my].toLowerCase().replace("fsa", "FSA")}, {FORMATO[my](sob.o[my])}.</>
          : "Cada ponto é uma obra. Passe o cursor ou toque em um ponto para identificá-la."}
      </p>
    </figure>
  );
}
const nomeCaso = (o) => (o.cpb === ARABIA ? "Arábia" : o.cpb === FAROFEIROS ? "Os Farofeiros" : o.obra);

function MatrizEDispersao({ d }) {
  const [par, setPar] = useState(["publico", "taxa_retorno"]);
  const corr = d.matriz.find((c) => (c.x === par[0] && c.y === par[1]) || (c.x === par[1] && c.y === par[0]));
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 440px), 1fr))", gap: "24px 40px", alignItems: "start" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Correlação de postos entre pares de medidas</h3>
        <Matriz matriz={d.matriz} par={par} setPar={setPar} />
        <Legenda itens={[["−1", NEGATIVA], ["0", "#F2F3F5"], ["+1", POSITIVA]]} />
        <p style={nota}>Selecione uma célula para ver a dispersão correspondente. Medidas em ordem alfabética.</p>
      </div>
      <Dispersao obras={d.obras} par={par} corr={corr} />
    </div>
  );
}
function Legenda({ itens }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: FONTE_NUM, fontSize: 12.5, color: S.mudo }}>
      <span>{itens[0][0]}</span>
      <span aria-hidden="true" style={{ width: 160, height: 10, background: `linear-gradient(90deg, ${itens.map((i) => i[1]).join(",")})` }} />
      <span>{itens[2][0]}</span><span style={{ fontFamily: FONTE_UI }}>sinal e valor do coeficiente</span>
    </div>
  );
}

// ——— 2. simples × outra medida constante ———
function SimplesEParcial({ v }) {
  const [ref, W] = useLargura(820);
  const estreito = W < 560;
  const linhas = [
    ["Taxa × FSA liberado", v.taxa_fsa, v.taxa_fsa_mantido_publico, "público constante"],
    ["Taxa × público em salas", v.taxa_publico, v.taxa_publico_mantido_fsa, "FSA liberado constante"],
  ];
  const E = estreito ? 12 : 260, D = 16, T = 24, ALT = estreito ? 116 : 84, H = T + ALT * 2 + 30;
  const lo = -0.6, hi = 0.8, px = (r) => E + ((r - lo) / (hi - lo)) * (W - E - D);
  return (
    <figure ref={ref} style={{ margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      <ChaveMarcas itens={[["Coeficiente simples", false], ["Com a outra medida constante", true]]} />
      <svg width={W} height={H} role="img" aria-label={linhas.map(([r, a, b, k]) => `${r}: simples ${coef(a.r)}; com ${k}, ${coef(b.r)}`).join(". ")} style={{ display: "block", maxWidth: "100%" }}>
        {[-0.5, 0, 0.5].map((t) => (
          <g key={t}><line x1={px(t)} x2={px(t)} y1={T - 8} y2={H - 24} stroke={t === 0 ? S.tinta : S.linha} /><text {...eixoTxt} x={px(t)} y={H - 6} textAnchor="middle">{t === 0 ? "0" : coef(t)}</text></g>
        ))}
        {linhas.map(([r, a, b, k], i) => {
          const y = T + i * ALT + (estreito ? 34 : 0);
          return (
            <g key={r}>
              <text {...rotTxt} {...halo} fontWeight="700" fontSize="14" x={estreito ? 0 : 0} y={estreito ? y - 22 : y + 24}>{r}</text>
              {!estreito && <text {...eixoTxt} fontFamily={FONTE_UI} x="0" y={y + 42}>ponto cheio: {k}</text>}
              {[[a, false, y + 10], [b, true, y + 42]].map(([c, cheio, cy]) => c?.r != null && (
                <g key={String(cheio)}>
                  <title>{`${cheio ? k : "simples"}: ${coef(c.r)} (IC 95%: ${faixa(c)})`}</title>
                  <line x1={px(c.de)} x2={px(c.ate)} y1={cy} y2={cy} stroke={S.sonar} strokeWidth="2" />
                  <circle cx={px(c.r)} cy={cy} r="6" fill={cheio ? S.sonar : S.papel} stroke={S.sonar} strokeWidth="2" />
                  <text {...rotTxt} {...halo} fontFamily={FONTE_NUM} x={px(c.r)} y={cy - 11} textAnchor="middle" fontWeight="600">{coef(c.r)}</text>
                </g>
              ))}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
function ChaveMarcas({ itens }) {
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: "4px 20px", fontSize: 14 }}>
      {itens.map(([t, cheio]) => (
        <li key={t} style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: "50%", border: `2px solid ${S.sonar}`, background: cheio ? S.sonar : S.papel }} />{t}
        </li>
      ))}
      <li style={{ display: "flex", alignItems: "center", gap: 7 }}><span aria-hidden="true" style={{ width: 22, height: 2, background: S.sonar }} />Intervalo de 95%</li>
    </ul>
  );
}

// ——— 3. por ano ———
function PorAno({ anos, chave, titulo }) {
  const [ref, W] = useLargura(480);
  const E = 44, D = 8, T = 10, B = 44, H = 270, lo = -1, hi = 1;
  const px = (i) => E + ((i + 0.5) / anos.length) * (W - E - D), py = (r) => T + ((hi - r) / (hi - lo)) * (H - T - B);
  return (
    <figure ref={ref} style={{ margin: 0, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
      <figcaption style={{ fontSize: 16, fontWeight: 700 }}>{titulo}</figcaption>
      <svg width={W} height={H} role="img" aria-label={`${titulo}. ${anos.map((a) => `${a.ano}: ${coef(a[chave].r)}`).join("; ")}`} style={{ display: "block", maxWidth: "100%" }}>
        {[-1, -0.5, 0, 0.5, 1].map((t) => <g key={t}><line x1={E} x2={W - D} y1={py(t)} y2={py(t)} stroke={t === 0 ? S.tinta : S.linha} /><text {...eixoTxt} x={E - 8} y={py(t) + 4} textAnchor="end">{coef(t).replace(",00", "")}</text></g>)}
        {anos.map((a, i) => {
          const c = a[chave];
          return (
            <g key={a.ano}>
              <text {...eixoTxt} fill={S.tinta} x={px(i)} y={H - B + 18} textAnchor="middle">{a.ano}</text>
              <text {...eixoTxt} fontSize="11" x={px(i)} y={H - B + 34} textAnchor="middle">{nf(a.n)}</text>
              {c.r != null && (
                <g>
                  <title>{`${a.ano}: ${coef(c.r)} (IC 95%: ${faixa(c)}; ${a.n} obras)`}</title>
                  <rect x={px(i) - 18} y={T} width="36" height={H - T - B} fill="transparent" />
                  <line x1={px(i)} x2={px(i)} y1={py(c.de)} y2={py(c.ate)} stroke={S.sonar} strokeWidth="2" />
                  <circle cx={px(i)} cy={py(c.r)} r="5.5" fill={incluiZero(c) ? S.papel : S.sonar} stroke={S.sonar} strokeWidth="2" />
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

// ——— 4. variantes ———
const VARIANTES = {
  ausentes_zero: "Obras sem retorno informado contadas como zero",
  lancadas_2016_2019: "Lançadas de 2016 a 2019",
  lancadas_2020_2023: "Lançadas de 2020 a 2023",
  principal: "Leitura principal",
  publico_distribuidora: "Público do arquivo da ANCINE por distribuidora",
  so_vinculo_confirmado: "Só vínculo contrato–obra confirmado",
};
function Variantes({ variantes }) {
  const cols = [
    ["taxa_fsa", "Simples"], ["taxa_fsa_mantido_publico", "Público constante"], ["taxa_fsa_mantidos_publico_ano", "Público e ano constantes"],
    ["taxa_publico", "Simples"], ["taxa_publico_mantido_fsa", "FSA constante"], ["taxa_publico_mantidos_fsa_ano", "FSA e ano constantes"],
  ];
  const borda = (i) => (i === 3 ? `1px solid ${S.hachura}` : undefined);
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "collapse", fontSize: 14, minWidth: 900 }}>
        <caption style={{ position: "absolute", left: -9999 }}>Coeficientes em cada variante do universo</caption>
        <thead>
          <tr><th rowSpan={2} scope="col" style={{ textAlign: "left", padding: 8, verticalAlign: "bottom" }}>Variante</th><th rowSpan={2} scope="col" style={{ textAlign: "right", padding: 8, verticalAlign: "bottom" }}>Obras</th>
            <th colSpan={3} scope="colgroup" style={{ padding: 8 }}>Taxa × FSA liberado</th><th colSpan={3} scope="colgroup" style={{ padding: 8, borderLeft: borda(3) }}>Taxa × público em salas</th></tr>
          <tr style={{ borderBottom: `2px solid ${S.tinta}` }}>{cols.map(([k, r], i) => <th key={k} scope="col" style={{ padding: 8, textAlign: "right", fontWeight: 600, borderLeft: borda(i) }}>{r}</th>)}</tr>
        </thead>
        <tbody>
          {Object.keys(VARIANTES).filter((k) => variantes[k]).sort((a, b) => alfa(VARIANTES[a], VARIANTES[b])).map((k) => (
            <tr key={k} style={{ borderBottom: `1px solid ${S.linha}`, background: k === "principal" ? S.painel : undefined }}>
              <th scope="row" style={{ textAlign: "left", padding: 8, fontWeight: 600, maxWidth: 240 }}>{VARIANTES[k]}</th>
              <td style={{ textAlign: "right", padding: 8, fontFamily: FONTE_NUM }}>{nf(variantes[k].n)}</td>
              {cols.map(([c], i) => {
                const v = variantes[k][c];
                return (
                  <td key={c} style={{ textAlign: "right", padding: 8, fontFamily: FONTE_NUM, whiteSpace: "nowrap", borderLeft: borda(i) }}>
                    <span style={{ fontWeight: incluiZero(v) ? 400 : 700, color: incluiZero(v) ? S.mudo : S.tinta }}>{coef(v?.r)}</span>
                    <br /><span style={{ fontSize: 12, color: S.mudo }}>{faixa(v)}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ——— 5. o caso de 2018 ———
function Posicoes({ caso, obras }) {
  const [ref, W] = useLargura(820);
  const estreito = W < 560;
  const ms = ["fsa_liberado", "publico", "renda", "retorno_fsa", "taxa_retorno"].sort((a, b) => alfa(ROTULO[a], ROTULO[b]));
  const E = estreito ? 8 : 180, D = 24, T = 26, ALT = estreito ? 92 : 58, H = T + ALT * ms.length + 26;
  const px = (p) => E + ((caso.n - p) / Math.max(1, caso.n - 1)) * (W - E - D);
  const por = Object.fromEntries(obras.map((o) => [o.cpb, o]));
  return (
    <figure ref={ref} style={{ margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      <figcaption style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.35 }}>Posição de cada filme entre as {nf(caso.n)} obras de {caso.ano} (1ª = maior valor)</figcaption>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", gap: 20, fontSize: 14 }}>
        {caso.obras.map((o) => <li key={o.cpb} style={{ display: "flex", alignItems: "center", gap: 7 }}><span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: "50%", background: COR_CASO[o.cpb] }} />{nomeCaso(o)}</li>)}
      </ul>
      <svg width={W} height={H} role="img" style={{ display: "block", maxWidth: "100%" }}
        aria-label={ms.map((m) => `${ROTULO[m]}: ${caso.obras.map((o) => `${nomeCaso(o)} ${o.posicoes[m]}ª`).join(", ")}`).join(". ")}>
        {ms.map((m, i) => {
          const y = T + i * ALT + (estreito ? 34 : 18);
          return (
            <g key={m}>
              <text {...rotTxt} fontWeight="700" x="0" y={estreito ? y - 30 : y + 4}>{ROTULO[m]}</text>
              {Array.from({ length: caso.n }, (_, k) => <line key={k} x1={px(k + 1)} x2={px(k + 1)} y1={y - 5} y2={y + 5} stroke="#B9BEC6" strokeWidth="1" />)}
              {caso.obras.map((o, k) => {
                const p = o.posicoes[m];
                return (
                  <g key={o.cpb}>
                    <title>{`${nomeCaso(o)}: ${p}ª em ${ROTULO[m]} (${FORMATO[m](por[o.cpb]?.[m])})`}</title>
                    <circle cx={px(p)} cy={y} r="7" fill={COR_CASO[o.cpb]} stroke={S.papel} strokeWidth="2" />
                    <text {...rotTxt} {...halo} fontFamily={FONTE_NUM} fontSize="12.5" x={px(p)} y={estreito && k === 1 ? y + 22 : y - 12} textAnchor={px(p) > W - 60 ? "end" : px(p) < E + 40 ? "start" : "middle"}>{p}ª · {FORMATO[m](por[o.cpb]?.[m])}</text>
                  </g>
                );
              })}
            </g>
          );
        })}
        <text {...eixoTxt} x={E} y={H - 6}>← {caso.n}ª</text><text {...eixoTxt} x={W - D} y={H - 6} textAnchor="end">1ª →</text>
      </svg>
    </figure>
  );
}

function Pares({ anos }) {
  const [ref, W] = useLargura(820);
  const E = 48, D = 12, T = 28, ALT = 34, H = T + ALT * anos.length + 26;
  const px = (v) => E + v * (W - E - D);
  return (
    <figure ref={ref} style={{ margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      <figcaption style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.35 }}>Pares em que a obra com menos FSA e menos público teve a taxa maior, por ano de lançamento</figcaption>
      <svg width={W} height={H} role="img" aria-label={anos.map((a) => `${a.ano}: ${pct(a.parte)} de ${a.pares} pares`).join("; ")} style={{ display: "block", maxWidth: "100%" }}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={px(t)} x2={px(t)} y1={T - 6} y2={H - 22} stroke={S.linha} /><text {...eixoTxt} x={px(t)} y={H - 6} textAnchor={t === 1 ? "end" : "middle"}>{pct(t, 0)}</text></g>)}
        {anos.map((a, i) => {
          const y = T + i * ALT, w = Math.max(4, px(a.parte || 0) - E);
          return (
            <g key={a.ano}>
              <title>{`${a.ano}: ${nf(a.taxa_maior)} de ${nf(a.pares)} pares`}</title>
              <text {...eixoTxt} fill={S.tinta} x={E - 8} y={y + 14} textAnchor="end">{a.ano}</text>
              <path d={`M${E},${y} h${w - 4} q4,0 4,4 v12 q0,4 -4,4 h${-(w - 4)} z`} fill={S.sonar} />
              <text {...rotTxt} fontFamily={FONTE_NUM} fontSize="12.5" x={E + 8} y={y + 14} fill={S.papel}>{pct(a.parte)}</text>
            </g>
          );
        })}
        <line x1={px(0.5)} x2={px(0.5)} y1={T - 6} y2={H - 22} stroke={S.tinta} strokeWidth="1.5" strokeDasharray="4 3" />
        <text {...rotTxt} x={px(0.5)} y={T - 12} textAnchor="middle" fontSize="12.5">metade dos pares</text>
      </svg>
    </figure>
  );
}

// ——— método ———
function ComoLer({ d }) {
  const u = d.universo;
  const itens = [
    ["Coeficiente com outra medida constante", "correlação parcial de postos. Estima a associação entre duas medidas depois de descontar a parte que ambas têm em comum com uma terceira. Aproxima a comparação entre obras de público equivalente, ou de FSA liberado equivalente."],
    ["Correlação de postos", "coeficiente de Spearman, de −1 a +1. As obras são ordenadas em cada medida e comparam-se as posições. Perto de +1, as posições sobem juntas; perto de −1, uma sobe enquanto a outra desce; perto de 0, a posição em uma medida não informa a posição na outra. O uso de posições evita que as poucas obras com os maiores valores determinem o resultado."],
    ["Intervalo de 95%", "faixa de valores compatíveis com os dados, dada a quantidade de obras (transformação de Fisher, com o erro-padrão de Bonett e Wright, 2000). Quando inclui o zero, os dados não permitem afirmar o sinal da associação."],
    ["Taxa de retorno", "retorno ao FSA de 2016 a 2025 dividido pelo FSA liberado na obra."],
    ["Universo", `${nf(u.n)} obras lançadas em salas de ${u.ano_de} a ${u.ano_ate}, com retorno informado, FSA liberado e bilheteria conhecidos. É o mesmo da leitura principal de “Retorno ao FSA por obra”.`],
  ].sort((a, b) => alfa(a[0], b[0]));
  return (
    <details style={{ border: `1px solid ${S.linha}`, padding: "12px 16px", maxWidth: 980 }}>
      <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 16, minHeight: 28 }}>Como ler esta tela</summary>
      <dl style={{ margin: "12px 0 0", display: "flex", flexDirection: "column", gap: 10, fontSize: 15, lineHeight: 1.55 }}>
        {itens.map(([t, x]) => <div key={t}><dt style={{ display: "inline", fontWeight: 700 }}>{t}: </dt><dd style={{ display: "inline", margin: 0 }}>{x}</dd></div>)}
      </dl>
    </details>
  );
}

export function CorrelacoesRetorno() {
  const [env, setEnv] = useState(null);
  const [erro, setErro] = useState(null);
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => SondaAPI.correlacoes()).then((e) => vivo && setEnv(e)).catch((e) => vivo && setErro(String(e?.message || e)));
    return () => { vivo = false; };
  }, []);
  const d = env?.dados?.matriz ? env.dados : null;
  const p = d?.variantes.principal, z = d?.variantes.ausentes_zero, a1 = d?.variantes.lancadas_2016_2019, a2 = d?.variantes.lancadas_2020_2023;
  const doAno = d?.por_ano.find((a) => a.ano === d.caso.ano);
  const obraDe = (c) => d?.obras.find((o) => o.cpb === c);
  const ar = obraDe(ARABIA), fa = obraDe(FAROFEIROS);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 32, fontFamily: FONTE_UI }}>
      <header style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h1 style={{ margin: 0, fontWeight: 800, fontStretch: "68%", fontSize: "clamp(30px, 4.4vw, 46px)", lineHeight: 1.05 }}>Correlações do retorno ao FSA</h1>
        <p style={{ ...prosa, color: S.mudo }}>
          Esta análise examina como a taxa de retorno ao Fundo Setorial do Audiovisual varia com o FSA liberado em cada obra e com o seu público em salas.
          Cruza os contratos do FSA, a bilheteria e a listagem de lançamentos da ANCINE com o retorno por contrato informado em resposta a pedido de acesso à informação (LAI 01481.000708/2026-13).
        </p>
        {d && (
          <p style={prosa}>
            Nas {nf(d.universo.n)} obras examinadas, a taxa de retorno aumenta com o público ({coef(p.taxa_publico.r)}), e essa associação se mantém positiva em todas as variantes do universo.
            A associação com o FSA liberado é negativa quando se comparam obras de público equivalente ({coef(p.taxa_fsa_mantido_publico.r)}). Esse valor é um indício, não um achado: depende do período e do tratamento das obras sem retorno informado, e o FSA liberado é também o denominador da taxa.
            Os dados não sustentam a regra geral de que obras com menos FSA e menos público retornam, em proporção, mais ao fundo: isso ocorre em {pct(d.pares_mesmo_ano.parte)} dos pares de obras do mesmo ano.
          </p>
        )}
      </header>

      {erro && <div role="alert" style={{ fontFamily: FONTE_NUM, color: S.sinalTxt }}>Não foi possível obter os dados: {erro}</div>}
      {!erro && !env && <div role="status" style={{ fontFamily: FONTE_NUM, color: S.mudo }}>Consultando a API…</div>}
      {env && !d && <p style={{ margin: 0, color: S.mudo }}>A base em uso ainda não traz as tabelas desta análise.</p>}

      {d && (
        <>
          <ComoLer d={d} />

          <Secao id="c-matriz" titulo="Associação entre FSA liberado, público, renda e retorno">
            <MatrizEDispersao d={d} />
            <p style={prosa}>
              O retorno em reais acompanha tanto o público quanto o FSA liberado. A taxa, que divide o retorno pelo investimento, acompanha o público, e sua associação simples com o FSA liberado é de {coef(p.taxa_fsa.r)}.
              Público e renda ocupam quase as mesmas posições, de modo que usar uma ou outra medida não altera a leitura.
            </p>
          </Secao>

          <Secao id="c-parcial" titulo={`Entre obras de público equivalente, a correlação entre taxa e FSA liberado passa de ${coef(p.taxa_fsa.r)} para ${coef(p.taxa_fsa_mantido_publico.r)}`}>
            <SimplesEParcial v={p} />
            <p style={prosa}>
              FSA liberado e público crescem juntos ({coef(d.matriz.find((c) => [c.x, c.y].includes("fsa_liberado") && [c.x, c.y].includes("publico"))?.r)}), e por isso o coeficiente simples mistura os dois efeitos.
              Com o público constante, obras com mais FSA liberado devolvem mais em reais ({coef(d.retorno_absoluto.fsa_mantido_publico.r)}), porém menos por real investido: o retorno cresce em proporção menor que o investimento.
            </p>
            <p style={prosa}>
              <strong>Ressalva.</strong> O FSA liberado é o denominador da taxa de retorno, o que por si só tende a produzir correlação negativa entre os dois. O coeficiente de {coef(p.taxa_fsa_mantido_publico.r)} deve ser lido como indício, não como achado.
            </p>
          </Secao>

          <Secao id="c-ano" titulo="A associação com o FSA liberado muda conforme o ano de lançamento">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 400px), 1fr))", gap: "24px 40px" }}>
              <PorAno anos={d.por_ano} chave="taxa_fsa_mantido_publico" titulo="Taxa × FSA liberado, público constante" />
              <PorAno anos={d.por_ano} chave="taxa_publico_mantido_fsa" titulo="Taxa × público, FSA liberado constante" />
            </div>
            <p style={nota}>Sob cada ano, o número de obras. Traço vertical: intervalo de 95%. Ponto cheio: o intervalo não inclui o zero. Ponto vazado: inclui.</p>
            <p style={prosa}>
              Nas obras lançadas de 2016 a 2019, o coeficiente com o FSA liberado é de {coef(a1.taxa_fsa_mantido_publico.r)}; nas de 2020 a 2023, é de {coef(a2.taxa_fsa_mantido_publico.r)}, com intervalo que inclui o zero.
              Os dados não identificam o motivo. Duas hipóteses a examinar são o tempo menor de retorno das obras recentes e a interrupção da exibição em salas durante a pandemia.
            </p>
          </Secao>

          <Secao id="c-var" titulo="O resultado do público se mantém nas variantes; o do FSA liberado, não">
            <Variantes variantes={d.variantes} />
            <p style={nota}>Abaixo de cada coeficiente, o intervalo de 95%. Em cinza e sem negrito, os coeficientes cujo intervalo inclui o zero. Variantes em ordem alfabética.</p>
            <p style={prosa}>
              A planilha da LAI só lista contratos com retorno positivo. Quando as {nf(d.universo.ausentes)} obras com FSA que não constam dela entram com retorno zero, o coeficiente do FSA liberado, com público constante, vai de {coef(p.taxa_fsa_mantido_publico.r)} para {coef(z.taxa_fsa_mantido_publico.r)}; mantido também o ano, vai a {coef(z.taxa_fsa_mantidos_publico_ano.r)}.
              Parte da associação negativa pode, portanto, resultar da seleção das obras que a planilha informa.
            </p>
          </Secao>

          {d.caso.obras.length === 2 && ar && fa && (
            <Secao id="c-caso" titulo={`Arábia e Os Farofeiros: taxas de ${pct(ar.taxa_retorno)} e ${pct(fa.taxa_retorno)} entre as obras de ${d.caso.ano}`}>
              <Posicoes caso={d.caso} obras={d.obras} />
              <p style={prosa}>
                <em>Arábia</em> recebeu {reais(ar.fsa_liberado)} do FSA, teve {nf(ar.publico)} espectadores e devolveu {reais(ar.retorno_fsa)}. <em>Os Farofeiros</em> recebeu {reais(fa.fsa_liberado)}, teve {nf(fa.publico)} espectadores e devolveu {reais(fa.retorno_fsa)}.
                Neste par, a obra com menos FSA e menos público teve retorno maior em reais e em proporção.
              </p>
              <Pares anos={d.por_ano} />
              <p style={prosa}>
                Para verificar se o par é representativo, comparam-se todos os pares de obras do mesmo ano em que uma teve menos FSA liberado e menos público que a outra. Em {d.caso.ano}, a obra com menos FSA e menos público teve a taxa maior em {pct(doAno.parte)} dos {nf(doAno.pares)} pares.
                No conjunto dos anos, isso ocorre em {pct(d.pares_mesmo_ano.parte)} de {nf(d.pares_mesmo_ano.pares)}. O sentido do resultado de <em>Arábia</em> e <em>Os Farofeiros</em> coincide com o da maioria dos pares de {d.caso.ano}, mas não se estende ao período.
              </p>
            </Secao>
          )}

          <details open style={{ fontSize: 14.5, lineHeight: 1.5, borderTop: `1px solid ${S.linha}`, paddingTop: 12 }}>
            <summary style={{ cursor: "pointer", minHeight: 44, display: "inline-flex", alignItems: "center", color: S.sonar, fontWeight: 600 }}>Ressalvas ({d.ressalvas.length})</summary>
            <ul style={{ margin: "4px 0 8px", paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6, maxWidth: 900 }}>
              {[...d.ressalvas].sort(alfa).map((r) => <li key={r}>{r}</li>)}
            </ul>
            <p style={nota}>Referência do intervalo: BONETT, Douglas G.; WRIGHT, Thomas A. Sample size requirements for estimating Pearson, Kendall and Spearman correlations. <em>Psychometrika</em>, v. 65, n. 1, p. 23–28, 2000.</p>
          </details>
        </>
      )}
    </div>
  );
}

import React, { useEffect, useState } from "react";
import { SondaAPI } from "./sonda_api_client";

/*
  SONDA — Cruzar bases › Séries cruzadas
  ======================================
  Variáveis anuais de bases diferentes (receitas do FSA, contratos, retorno ao FSA,
  público e renda das obras) alinhadas pelo ano. Cada variável tem o seu gráfico,
  na sua unidade e escala (nunca dois eixos no mesmo gráfico); passar o cursor
  sobre um ano destaca esse ano em todos. A razão entre duas variáveis é
  calculada ano a ano. Toda a conta vem de /api/cruzar/series.
*/

const S = {
  tinta: "#0B0D10", papel: "#FFFFFF", painel: "#F2F3F5", linha: "#D9DCE0", mudo: "#5B6068",
  sinal: "#FF3D2E", sinalTxt: "#C42A1E", sonar: "#00796B", hachura: "#8A909A",
};
const FONTE_UI = "'Archivo Variable','Archivo',sans-serif";
const FONTE_NUM = "'IBM Plex Mono',monospace";
const MAX_SEL = 4;
const PADRAO = ["receita_total", "retorno_obras", "fsa_liberado", "publico_fsa"];
const nf = (v, d = 0) => (v == null || Number.isNaN(Number(v)) ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
// regra da Sonda: listas, menus e seletores em ordem alfabética
const alfa = (a, b) => String(a).localeCompare(String(b), "pt-BR", { sensitivity: "base" });
const casas = (u) => (u === "contratos" || u === "obras" ? 0 : 1);
const fmtU = (v, u) => (v == null ? "—" : u === "R$ mi" ? `R$ ${nf(v, v < 10 ? 2 : 1)} mi` : u === "milhões" ? `${nf(v, 2)} mi` : nf(v, casas(u)));
const btn = { minHeight: 44, padding: "0 14px", border: `1px solid ${S.tinta}`, background: S.papel, color: S.tinta, fontFamily: FONTE_UI, fontWeight: 600, fontSize: 14.5, cursor: "pointer" };
const campo = { minHeight: 44, border: `1px solid ${S.tinta}`, background: S.papel, padding: "0 10px", fontFamily: FONTE_UI, fontSize: 15, color: S.tinta, maxWidth: "100%" };

// barras de um ano por coluna; ano sem dado fica com uma marca hachurada na base
function Barras({ anos, valores, unidade, ano, aoAno, fmt = (v) => fmtU(v, unidade), cor = S.sonar }) {
  const W = 760, H = 170, E = 8, D = 8, T = 22, B = 24;
  const vs = valores.filter((v) => v != null);
  const max = vs.length ? Math.max(...vs, 0) : 1;
  const min = vs.length ? Math.min(...vs, 0) : 0;
  const passo = (W - E - D) / anos.length, larg = Math.max(4, passo * 0.62);
  const y = (v) => T + (H - T - B) * (1 - (v - min) / ((max - min) || 1));
  const i0 = anos.indexOf(ano);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block", cursor: "crosshair" }}
      onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const i = Math.floor((((e.clientX - r.left) * W) / r.width - E) / passo); if (i >= 0 && i < anos.length) aoAno(anos[i]); }}
      role="img" aria-label={`Valores por ano, de ${anos[0]} a ${anos[anos.length - 1]}`}>
      <line x1={E} x2={W - D} y1={y(0)} y2={y(0)} stroke={S.tinta} />
      {anos.map((a, i) => {
        const v = valores[i], x = E + i * passo + (passo - larg) / 2;
        return (
          <g key={a}>
            {i === i0 && <rect x={E + i * passo} y={T - 4} width={passo} height={H - T - B + 4} fill={S.painel} />}
            {v == null
              ? <rect x={x} y={y(0) - 6} width={larg} height={6} fill="url(#hachura)" />
              : <rect x={x} y={Math.min(y(v), y(0))} width={larg} height={Math.max(1, Math.abs(y(0) - y(v)))} rx="2" fill={cor} fillOpacity={i === i0 ? 1 : 0.75} />}
            {(i % 2 === 0 || anos.length < 12) && <text x={E + i * passo + passo / 2} y={H - 6} textAnchor="middle" fontFamily={FONTE_NUM} fontSize="11.5" fill={S.mudo}>{a}</text>}
          </g>
        );
      })}
      {i0 >= 0 && (
        <text x={Math.min(W - D - 4, Math.max(E + 4, E + i0 * passo + passo / 2))} y={14} textAnchor={i0 > anos.length * 0.7 ? "end" : i0 < anos.length * 0.2 ? "start" : "middle"}
          fontFamily={FONTE_NUM} fontSize="13" fontWeight="600" fill={S.tinta}>{ano}: {fmt(valores[i0])}</text>
      )}
      <defs>
        <pattern id="hachura" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke={S.hachura} strokeWidth="1.5" />
        </pattern>
      </defs>
    </svg>
  );
}

function baixarCSV(linhas, vars) {
  const cab = ["ano", ...vars.map((v) => `${v.id} (${v.unidade})`)];
  const txt = [cab, ...linhas.map((l) => [l.ano, ...vars.map((v) => (l[v.id] == null ? "" : l[v.id]))])].map((r) => r.join(",")).join("\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + txt], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = "sonda_series_cruzadas.csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SeriesCruzadas() {
  const [env, setEnv] = useState(null);
  const [erro, setErro] = useState(null);
  const [sel, setSel] = useState(PADRAO);
  const [ano, setAno] = useState(null);
  const [num, setNum] = useState("retorno_obras");
  const [den, setDen] = useState("receita_total");
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => SondaAPI.cruzarSeries()).then((e) => vivo && setEnv(e)).catch((e) => vivo && setErro(String(e?.message || e)));
    return () => { vivo = false; };
  }, []);
  const d = env?.dados?.variaveis ? env.dados : null;
  const vars = d?.variaveis || [];
  const porId = Object.fromEntries(vars.map((v) => [v.id, v]));
  const escolhidas = sel.filter((k) => porId[k]).map((k) => porId[k]);
  const anos = d?.anos || [];
  const linhas = d?.linhas || [];
  // ano lido sem cursor: o último em que todas as séries exibidas têm dado (ou o último com alguma)
  const comTodas = linhas.filter((l) => escolhidas.length && escolhidas.every((v) => l[v.id] != null));
  const comAlguma = linhas.filter((l) => escolhidas.some((v) => l[v.id] != null));
  const anoLido = ano ?? (comTodas.at(-1) || comAlguma.at(-1) || {}).ano;
  const alternar = (k) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : s.length >= MAX_SEL ? s : [...s, k]));
  const razao = linhas.map((l) => (l[num] != null && l[den] ? l[num] / l[den] : null));
  const vNum = porId[num], vDen = porId[den];
  const mesmaUnidade = vNum && vDen && vNum.unidade === vDen.unidade;
  const fmtRazao = (v) => (v == null ? "—" : mesmaUnidade ? `${nf(v * 100, 1)}%` : nf(v, 3));
  const sugerida = (d?.razoes || []).find((r) => r.num === num && r.den === den);
  const grupos = vars.reduce((g, v) => ({ ...g, [v.base]: [...(g[v.base] || []), v] }), {});

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 26, fontFamily: FONTE_UI }}>
      <header style={{ display: "flex", flexWrap: "wrap", gap: "16px 40px", alignItems: "flex-end", justifyContent: "space-between" }}>
        <div style={{ flex: "1 1 460px", minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          <h1 style={{ margin: 0, fontWeight: 800, fontStretch: "68%", fontSize: "clamp(30px, 4.4vw, 46px)", lineHeight: 1.05 }}>Séries cruzadas</h1>
          <p style={{ margin: 0, maxWidth: 820, fontSize: 16, lineHeight: 1.55, color: S.mudo }}>
            Variáveis anuais provenientes de bases distintas (receitas do Fundo Setorial do Audiovisual, contratos do FSA, retorno ao fundo informado
            pela ANCINE e público e renda das obras brasileiras em salas) alinhadas pelo ano. Cada série mantém a sua unidade e a sua escala;
            ao percorrer um ano com o cursor, os valores correspondentes são destacados em todos os gráficos. A razão entre duas séries é calculada ano a ano.
          </p>
        </div>
        {d && <button type="button" style={btn} onClick={() => baixarCSV(linhas, vars)}>Baixar CSV (todas as séries)</button>}
      </header>

      {erro && <div role="alert" style={{ fontFamily: FONTE_NUM, color: S.sinalTxt }}>Não foi possível obter os dados: {erro}</div>}
      {!erro && !env && <div role="status" style={{ fontFamily: FONTE_NUM, color: S.mudo }}>Consultando a API…</div>}
      {env && !d && <p style={{ margin: 0, color: S.mudo }}>Nenhuma série disponível no momento.</p>}

      {d && (
        <>
          <fieldset style={{ border: `1px solid ${S.linha}`, padding: "12px 16px", margin: 0, display: "flex", flexWrap: "wrap", gap: "12px 32px" }}>
            <legend style={{ fontWeight: 700, padding: "0 6px" }}>Séries exibidas (até {MAX_SEL})</legend>
            {Object.entries(grupos).sort((a, b) => alfa(a[0], b[0])).map(([base, vs]) => (
              <div key={base} style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 220 }}>
                <span style={{ fontSize: 13, color: S.mudo }}>{base}</span>
                {[...vs].sort((a, b) => alfa(a.rotulo, b.rotulo)).map((v) => (
                  <label key={v.id} style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 36, fontSize: 14.5 }}>
                    <input type="checkbox" checked={sel.includes(v.id)} disabled={!sel.includes(v.id) && sel.length >= MAX_SEL} onChange={() => alternar(v.id)} style={{ width: 18, height: 18 }} />
                    {v.rotulo}
                  </label>
                ))}
              </div>
            ))}
          </fieldset>

          <section aria-label="Gráficos das séries" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(440px, 1fr))", gap: "22px 32px" }} onMouseLeave={() => setAno(null)}>
            {escolhidas.map((v) => (
              <figure key={v.id} style={{ margin: 0, display: "flex", flexDirection: "column", gap: 4, borderTop: `3px solid ${S.tinta}`, paddingTop: 8 }}>
                <figcaption style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <strong style={{ fontSize: 16 }}>{v.rotulo} <span style={{ fontWeight: 400, color: S.mudo }}>({v.unidade})</span></strong>
                  <span style={{ fontSize: 13, color: S.mudo }}>{v.base} · por {v.ano}{v.cobertura ? ` · ${v.cobertura[0]}–${v.cobertura[1]}` : ""}</span>
                </figcaption>
                <Barras anos={anos} valores={linhas.map((l) => l[v.id])} unidade={v.unidade} ano={anoLido} aoAno={setAno} />
                {v.nota && <span style={{ fontSize: 13, color: S.mudo, lineHeight: 1.4 }}>{v.nota}</span>}
              </figure>
            ))}
          </section>

          <section aria-labelledby="h-razao" style={{ display: "flex", flexDirection: "column", gap: 12, borderTop: `1px solid ${S.linha}`, paddingTop: 20 }}>
            <h2 id="h-razao" style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>Razão entre duas séries</h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {[...(d.razoes || [])].sort((a, b) => alfa(`${porId[a.num]?.rotulo} ${porId[a.den]?.rotulo}`, `${porId[b.num]?.rotulo} ${porId[b.den]?.rotulo}`)).map((r) => (
                <button key={`${r.num}/${r.den}`} type="button" onClick={() => { setNum(r.num); setDen(r.den); }}
                  style={{ ...btn, minHeight: 36, fontSize: 13.5, background: r.num === num && r.den === den ? S.tinta : S.papel, color: r.num === num && r.den === den ? S.papel : S.tinta }}>
                  {porId[r.num]?.rotulo} ÷ {porId[r.den]?.rotulo}
                </button>
              ))}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 16px", alignItems: "flex-end" }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 14, color: S.mudo }}>Numerador
                <select value={num} onChange={(e) => setNum(e.target.value)} style={campo}>{[...vars].sort((a, b) => alfa(a.rotulo, b.rotulo)).map((v) => <option key={v.id} value={v.id}>{v.rotulo}</option>)}</select>
              </label>
              <span style={{ fontSize: 22, paddingBottom: 8 }}>÷</span>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 14, color: S.mudo }}>Denominador
                <select value={den} onChange={(e) => setDen(e.target.value)} style={campo}>{[...vars].sort((a, b) => alfa(a.rotulo, b.rotulo)).map((v) => <option key={v.id} value={v.id}>{v.rotulo}</option>)}</select>
              </label>
            </div>
            <div onMouseLeave={() => setAno(null)} style={{ maxWidth: 900 }}>
              <Barras anos={anos} valores={razao} unidade="" ano={anoLido} aoAno={setAno} fmt={fmtRazao} cor={S.sinal} />
            </div>
            <p style={{ margin: 0, fontSize: 14.5, color: S.mudo, lineHeight: 1.5, maxWidth: 900 }}>
              {sugerida ? sugerida.leitura + " " : ""}
              {vNum && vDen && vNum.ano !== vDen.ano && <strong style={{ color: S.sinalTxt }}>Atenção: o numerador é contado por {vNum.ano} e o denominador por {vDen.ano}. </strong>}
              Os anos em que uma das séries não tem dado ficam sem barra (marca hachurada).
            </p>
          </section>

          <section aria-labelledby="h-tab" style={{ display: "flex", flexDirection: "column", gap: 10, borderTop: `1px solid ${S.linha}`, paddingTop: 20 }}>
            <h2 id="h-tab" style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>Tabela das séries exibidas</h2>
            <p style={{ margin: 0, fontSize: 14, color: S.mudo }}>Anos em ordem cronológica.</p>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", fontSize: 14, minWidth: 520 }}>
                <thead><tr style={{ borderBottom: `2px solid ${S.tinta}` }}>
                  <th scope="col" style={{ padding: 8, textAlign: "left" }}>Ano</th>
                  {escolhidas.map((v) => <th key={v.id} scope="col" style={{ padding: 8, textAlign: "right", maxWidth: 180 }}>{v.rotulo} ({v.unidade})</th>)}
                  {vNum && vDen && <th scope="col" style={{ padding: 8, textAlign: "right" }}>{vNum.rotulo} ÷ {vDen.rotulo}</th>}
                </tr></thead>
                <tbody>
                  {linhas.map((l, i) => (
                    <tr key={l.ano} style={{ borderBottom: `1px solid ${S.linha}`, background: l.ano === anoLido ? S.painel : "transparent", fontFamily: FONTE_NUM }}>
                      <th scope="row" style={{ padding: 8, textAlign: "left" }}>{l.ano}</th>
                      {escolhidas.map((v) => <td key={v.id} style={{ padding: 8, textAlign: "right", color: l[v.id] == null ? S.hachura : S.tinta }}>{fmtU(l[v.id], v.unidade)}</td>)}
                      {vNum && vDen && <td style={{ padding: 8, textAlign: "right" }}>{fmtRazao(razao[i])}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <details style={{ fontSize: 14.5, lineHeight: 1.5 }}>
            <summary style={{ cursor: "pointer", minHeight: 44, display: "inline-flex", alignItems: "center", color: S.sonar, fontWeight: 600 }}>Ressalvas ({(d.ressalvas || []).length})</summary>
            <ul style={{ margin: "4px 0 8px", paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6 }}>{[...(d.ressalvas || [])].sort(alfa).map((r, i) => <li key={i}>{r}</li>)}</ul>
          </details>
        </>
      )}
    </div>
  );
}

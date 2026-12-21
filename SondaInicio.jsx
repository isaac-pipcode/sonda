import React, { useEffect, useMemo, useState } from "react";

/*
  SONDA — página inicial (protótipo com três variações, para escolha do Isaac)
  ============================================================================
  Cada variação abre por uma imagem feita com os próprios dados da Sonda, com pouco
  texto ao lado. A variação vem de ?v= no hash: sonar (padrão), titulos, sismo.
    · sonar   — cada obra brasileira lançada em sala é um ponto num radar; a distância
                do centro é o ano de lançamento, o tamanho é o público, as obras com
                contrato do FSA em vermelho;
    · titulos — os títulos de todas as obras lançadas em sala formam a imagem; as que
                têm contrato do FSA aparecem em tinta forte;
    · sismo   — cada contrato do FSA é um traço para cima (valor liberado, na data do
                DOU) e cada retorno informado à LAI um traço para baixo, na mesma escala.
  Os dados vêm de inicio_dados.json, gerado por gerar_dados_inicio.py a partir da fsa.db
  e carregado sob demanda (fora do pacote principal).
*/

const S = { tinta: "#0B0D10", papel: "#FFFFFF", linha: "#D9DCE0", mudo: "#5B6068", sinal: "#FF3D2E", sinalTxt: "#C42A1E", sonar: "#00796B", noite: "#0B0D10", nevoa: "#AEB4BC" };
const FONTE_UI = "'Archivo Variable','Archivo',sans-serif";
const FONTE_NUM = "'IBM Plex Mono',monospace";
const nf = (v) => Number(v).toLocaleString("pt-BR");
const PAD = "clamp(16px, 4vw, 40px)";

function variacao() {
  const v = new URLSearchParams(window.location.hash.split("?")[1] || "").get("v");
  return ["sonar", "titulos", "sismo"].includes(v) ? v : "sonar";
}

function useDados() {
  const [d, setD] = useState(null);
  useEffect(() => {
    let vivo = true;
    import("./inicio_dados.json").then((m) => vivo && setD(m.default || m)).catch(() => {});
    return () => { vivo = false; };
  }, []);
  return d;
}

function Botao({ ir, escuro }) {
  return (
    <button type="button" onClick={() => ir("explorar/mesa")}
      style={{ minHeight: 50, padding: "0 24px", border: escuro ? `1px solid ${S.papel}` : "none", background: escuro ? S.papel : S.tinta, color: escuro ? S.tinta : S.papel, fontFamily: FONTE_UI, fontWeight: 700, fontSize: 17, cursor: "pointer", alignSelf: "flex-start" }}>
      Comece a explorar →
    </button>
  );
}

/* ——— 1. Sonar ——— */
function Sonar({ d, ir }) {
  const pontos = useMemo(() => {
    if (!d) return [];
    const [a0, a1] = [2009, 2025];
    return d.obras.map(([ano, lp, f, ang]) => {
      const r = 40 + ((ano - a0) / (a1 - a0)) * 440 + ((ang * 7) % 13) - 6; // anel do ano, com leve dispersão
      const t = (ang / 360) * Math.PI * 2;
      return { x: 500 + r * Math.cos(t), y: 500 + r * Math.sin(t), r: 0.8 + Math.max(lp - 2, 0) * 1.25, f };
    }).sort((a, b) => a.f - b.f); // obras com FSA por cima
  }, [d]);
  const nFsa = d ? d.obras.filter((o) => o[2]).length : null;
  const anos = [2010, 2015, 2020, 2025];
  return (
    <section style={{ background: S.noite, color: S.papel }}>
      <style>{`
        @media (prefers-reduced-motion: no-preference) { @keyframes varre { to { transform: rotate(360deg); } } .varredura { animation: varre 14s linear infinite; transform-origin: 500px 500px; } }
        .sonar-grade { display: grid; grid-template-columns: minmax(280px, 5fr) 7fr; align-items: center; gap: 24px; }
        @media (max-width: 860px) { .sonar-grade { grid-template-columns: 1fr; } .sonar-grade > svg { order: -1; } }
      `}</style>
      <div className="sonar-grade" style={{ maxWidth: 1280, margin: "0 auto", padding: `32px ${PAD} 40px` }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <h1 style={{ margin: 0, fontWeight: 750, fontSize: "clamp(30px, 3.4vw, 44px)", lineHeight: 1.1 }}>
            Um instrumento para ler o audiovisual brasileiro pelos seus dados públicos
          </h1>
          <p style={{ margin: 0, fontSize: 17.5, lineHeight: 1.6, color: "#D5D9DF", maxWidth: 460 }}>
            A Sonda liga, obra a obra, os contratos do Fundo Setorial do Audiovisual, a bilheteria, o retorno ao fundo e o parque
            exibidor, para que pesquisadores formulem e testem perguntas sobre a política audiovisual.
          </p>
          <Botao ir={ir} escuro />
          <p style={{ margin: "12px 0 0", fontSize: 13.5, lineHeight: 1.55, color: S.nevoa, maxWidth: 460 }}>
            Na imagem, cada ponto é uma obra brasileira lançada em sala entre 2009 e 2025{d ? ` (${nf(d.obras.length)} obras)` : ""}. A distância
            do centro indica o ano de lançamento e o tamanho, o público. Em vermelho, as {nFsa ? nf(nFsa) : "…"} que têm contrato com o FSA.
            Fontes: ANCINE, dados abertos (conjuntos 22 e 28).
          </p>
        </div>
        <svg viewBox="0 0 1000 1000" role="img" aria-label="Radar das obras brasileiras lançadas em sala, por ano e público" style={{ width: "100%", maxHeight: "82vh" }}>
          <defs>
            <radialGradient id="fundo" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#14322F" /><stop offset="1" stopColor={S.noite} /></radialGradient>
            <linearGradient id="feixe" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#00B39F" stopOpacity="0" /><stop offset="1" stopColor="#00B39F" stopOpacity=".28" /></linearGradient>
          </defs>
          <circle cx="500" cy="500" r="490" fill="url(#fundo)" />
          {anos.map((a) => {
            const r = 40 + ((a - 2009) / 16) * 440;
            return (
              <g key={a}>
                <circle cx="500" cy="500" r={r} fill="none" stroke="#2A4743" strokeWidth="1" />
                <text x={500 + 6} y={500 - r - 6} fill="#6F8F8A" fontSize="18" fontFamily={FONTE_NUM}>{a}</text>
              </g>
            );
          })}
          <line x1="10" y1="500" x2="990" y2="500" stroke="#1F3A37" /><line x1="500" y1="10" x2="500" y2="990" stroke="#1F3A37" />
          <path className="varredura" d="M500 500 L990 500 A490 490 0 0 0 846.5 153.5 Z" fill="url(#feixe)" />
          {pontos.map((p, i) => (
            <circle key={i} cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r={p.r.toFixed(2)} fill={p.f ? S.sinal : "#8FA6A2"} fillOpacity={p.f ? 0.95 : 0.45} />
          ))}
        </svg>
      </div>
    </section>
  );
}

/* ——— 2. Títulos ——— */
function Titulos({ d, ir }) {
  const nFsa = d ? d.titulos.filter((t) => t[1]).length : null;
  return (
    <section>
      <style>{`
        .muro span { transition: color .15s; }
        .muro span:hover { color: ${S.sinalTxt}; }
      `}</style>
      <div aria-hidden="true" className="muro" style={{ position: "relative", height: "min(66vh, 620px)", overflow: "hidden", padding: `20px ${PAD} 0`, fontFamily: FONTE_UI, fontSize: 14, lineHeight: 1.5, textAlign: "justify", hyphens: "auto" }}>
        {d && d.titulos.map(([t, f], i) => (
          <span key={i} style={{ color: f ? S.tinta : "#B4B9C0", fontWeight: f ? 600 : 400 }}>{t}<span style={{ color: "#D0D4D9" }}> · </span></span>
        ))}
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 160, background: "linear-gradient(rgba(255,255,255,0), #FFFFFF)", pointerEvents: "none" }} />
      </div>
      <div style={{ maxWidth: 1280, margin: "0 auto", padding: `8px ${PAD} 48px`, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "20px 64px", alignItems: "end" }}>
        <h1 style={{ margin: 0, fontWeight: 750, fontSize: "clamp(28px, 3.2vw, 42px)", lineHeight: 1.12 }}>
          {d ? nf(d.titulos.length) : "Todas as"} obras brasileiras lançadas em sala. {nFsa ? nf(nFsa) : "Parte delas"} com contrato do Fundo Setorial do Audiovisual.
        </h1>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <p style={{ margin: 0, fontSize: 17.5, lineHeight: 1.6 }}>
            A Sonda liga cada uma dessas obras ao seu financiamento, ao seu público e ao que devolveu ao fundo, a partir de bases
            públicas da ANCINE documentadas com fonte e versão.
          </p>
          <Botao ir={ir} />
          <p style={{ margin: 0, fontSize: 13.5, color: S.mudo, lineHeight: 1.5 }}>
            Títulos em ordem alfabética; em negrito, as obras com contrato do FSA. Fontes: ANCINE, dados abertos (conjuntos 22 e 28), lançamentos de 2009 a 2025.
          </p>
        </div>
      </div>
    </section>
  );
}

/* ——— 3. Sismo ——— */
function Sismo({ d, ir }) {
  const W = 1600, H = 560, eixo = 330, a0 = 2009, a1 = 2026, esc = 290 / 7500; // R$ mil → px (maior contrato: R$ 7,5 mi)
  const x = (t) => 40 + ((t - a0) / (a1 - a0)) * (W - 80);
  const tot = useMemo(() => d && {
    inv: d.investido.reduce((s, [, v]) => s + v, 0) / 1e6, nInv: d.investido.length,
    ret: d.retorno.reduce((s, [, v]) => s + v, 0) / 1e3, nRet: d.retorno.length,
  }, [d]);
  const anos = [];
  for (let a = 2010; a <= 2025; a += 5) anos.push(a);
  return (
    <section>
      <div style={{ padding: `8px 0 0` }}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Contratos do FSA (para cima) e retornos ao fundo (para baixo), na mesma escala, 2009 a 2025" style={{ width: "100%", display: "block" }}>
          {d && d.investido.map(([t, v], i) => <line key={`i${i}`} x1={x(t).toFixed(1)} x2={x(t).toFixed(1)} y1={eixo} y2={(eixo - v * esc).toFixed(1)} stroke={S.tinta} strokeOpacity=".42" strokeWidth="1" />)}
          {d && d.retorno.map(([t, v], i) => <line key={`r${i}`} x1={x(t).toFixed(1)} x2={x(t).toFixed(1)} y1={eixo} y2={(eixo + Math.max(v * esc, 1.5)).toFixed(1)} stroke={S.sinal} strokeWidth="1.4" />)}
          <line x1="40" x2={W - 40} y1={eixo} y2={eixo} stroke={S.tinta} strokeWidth="1.5" />
          {anos.map((a) => (
            <g key={a}>
              <line x1={x(a)} x2={x(a)} y1={eixo} y2={eixo + 8} stroke={S.tinta} />
              <text x={x(a)} y={eixo + 30} textAnchor="middle" fontFamily={FONTE_NUM} fontSize="17" fill={S.mudo}>{a}</text>
            </g>
          ))}
          {tot && (
            <>
              <text x="56" y="48" fontFamily={FONTE_UI} fontSize="22" fontWeight="700" fill={S.tinta}>R$ {tot.inv.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} bilhões liberados</text>
              <text x="56" y="74" fontFamily={FONTE_UI} fontSize="17" fill={S.mudo}>{nf(tot.nInv)} contratos do FSA, um traço por contrato, na data de publicação no DOU</text>
              <text x="56" y={eixo + 84} fontFamily={FONTE_UI} fontSize="22" fontWeight="700" fill={S.sinalTxt}>R$ {tot.ret.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} milhões devolvidos ao fundo</text>
              <text x="56" y={eixo + 110} fontFamily={FONTE_UI} fontSize="17" fill={S.mudo}>{nf(tot.nRet)} contratos com retorno informado pela ANCINE, 2016–2025,</text>
              <text x="56" y={eixo + 134} fontFamily={FONTE_UI} fontSize="17" fill={S.mudo}>um traço por contrato, na mesma escala</text>
            </>
          )}
        </svg>
      </div>
      <div style={{ maxWidth: 1280, margin: "0 auto", padding: `12px ${PAD} 48px`, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "20px 64px", alignItems: "start" }}>
        <h1 style={{ margin: 0, fontWeight: 750, fontSize: "clamp(28px, 3.2vw, 40px)", lineHeight: 1.12 }}>
          O que o Fundo Setorial do Audiovisual investe nas obras, e o que volta
        </h1>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <p style={{ margin: 0, fontSize: 17.5, lineHeight: 1.6 }}>
            A Sonda reúne contratos, bilheteria, retorno ao fundo e parque exibidor em bases ligadas obra a obra, com fonte,
            versão e ressalvas, para que essa e outras perguntas sobre a política audiovisual possam ser verificadas.
          </p>
          <Botao ir={ir} />
          <p style={{ margin: 0, fontSize: 13.5, color: S.mudo, lineHeight: 1.5 }}>
            Fontes: ANCINE, contratos do FSA (dados abertos, conjunto 22) e retorno por contrato obtido por Lei de Acesso à
            Informação (protocolo 01481.000708/2026-13), posicionado na data de exibição informada. O retorno só cobre
            2016–2025 e parte dos contratos; a comparação direta exige os recortes descritos em Análises › Retorno ao FSA por obra.
          </p>
        </div>
      </div>
    </section>
  );
}

export function Inicio({ ir }) {
  const d = useDados();
  const v = variacao();
  const C = { sonar: Sonar, titulos: Titulos, sismo: Sismo }[v];
  return <div style={{ fontFamily: FONTE_UI, color: S.tinta }}><C d={d} ir={ir} /></div>;
}

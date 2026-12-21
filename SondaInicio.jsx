import React, { useMemo } from "react";

/*
  SONDA — página inicial
  ======================
  Apresenta a Sonda como agregadora de dados do Observatório de Dados e Políticas do
  Audiovisual (UFF) e encaminha para a mesa de recorte ("Comece a explorar").
  A imagem é abstrata, de propósito: colunas sem nome (as bases) atravessadas por fios
  (as ligações entre registros). Não representa dados reais; é gerada por um sorteio
  com semente fixa, para sair sempre igual. Os dados reais ficam nas telas de trabalho.
*/

const S = { tinta: "#0B0D10", papel: "#FFFFFF", sonar: "#00796B", sinal: "#FF3D2E" };
const FONTE_UI = "'Archivo Variable','Archivo',sans-serif";
const PAD = "clamp(16px, 4vw, 40px)";

// gerador pseudoaleatório com semente (mulberry32): a imagem é estável entre visitas
function sorteio(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// posição vertical sorteada em torno de alguns núcleos, para formar feixes
function feixe(r, nucleos) {
  const c = nucleos[Math.floor(r() * nucleos.length)];
  const g = (r() + r() + r() - 1.5) * 0.16; // aproximação de uma normal
  return Math.min(1, Math.max(0, c + g));
}

const W = 1600, H = 560, TOPO = 40, ALT = 480, COLUNAS = 6, FIOS = 340;

function Fios() {
  const caminhos = useMemo(() => {
    const r = sorteio(2026);
    const nucleos = Array.from({ length: COLUNAS }, () => Array.from({ length: 3 + Math.floor(r() * 3) }, () => r()));
    const x = (i) => 60 + i * ((W - 120) / (COLUNAS - 1));
    const out = [];
    for (let k = 0; k < COLUNAS - 1; k++) {
      for (let i = 0; i < FIOS; i++) {
        const y1 = TOPO + (r() < 0.25 ? r() : feixe(r, nucleos[k])) * ALT;
        const y2 = TOPO + (r() < 0.25 ? r() : feixe(r, nucleos[k + 1])) * ALT;
        const x1 = x(k) + 4, x2 = x(k + 1) - 4, m = (x1 + x2) / 2;
        out.push({ d: `M${x1} ${y1.toFixed(1)} C${m} ${y1.toFixed(1)} ${m} ${y2.toFixed(1)} ${x2} ${y2.toFixed(1)}`, realce: r() < 0.012 });
      }
    }
    return { out, xs: Array.from({ length: COLUNAS }, (_, i) => x(i)) };
  }, []);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid slice"
      style={{ width: "100%", height: "clamp(320px, 52vw, 620px)", display: "block" }}>
      {caminhos.out.map((c, i) => (
        <path key={i} d={c.d} fill="none" stroke={c.realce ? S.sinal : S.sonar} strokeOpacity={c.realce ? 0.85 : 0.16} strokeWidth={c.realce ? 1.4 : 0.9} />
      ))}
      {caminhos.xs.map((x) => <rect key={x} x={x - 4} y={TOPO} width="8" height={ALT} fill={S.tinta} />)}
    </svg>
  );
}

export function Inicio({ ir }) {
  return (
    <div style={{ fontFamily: FONTE_UI, color: S.tinta }}>
      <section style={{ maxWidth: 1280, margin: "0 auto", padding: `40px ${PAD} 12px`, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "18px 64px", alignItems: "end" }}>
        <h1 style={{ margin: 0, fontWeight: 750, fontSize: "clamp(28px, 3.2vw, 42px)", lineHeight: 1.12 }}>
          Sonda: agregadora de dados sobre o audiovisual brasileiro
        </h1>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <p style={{ margin: 0, fontSize: 17, lineHeight: 1.6 }}>
            Infraestrutura pública do Observatório de Dados e Políticas do Audiovisual da Universidade Federal Fluminense.
            A Sonda reúne bases produzidas por instituições diferentes, documenta a origem de cada uma e as relaciona por chaves
            comuns, para que produção, financiamento, distribuição, exibição e público possam ser estudados em conjunto.
          </p>
          <button type="button" onClick={() => ir("explorar/mesa")}
            style={{ minHeight: 50, padding: "0 24px", border: "none", background: S.tinta, color: S.papel, fontFamily: FONTE_UI, fontWeight: 700, fontSize: 17, cursor: "pointer", alignSelf: "flex-start" }}>
            Comece a explorar →
          </button>
        </div>
      </section>
      <div style={{ padding: "16px 0 48px" }}><Fios /></div>
    </div>
  );
}

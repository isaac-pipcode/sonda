import React, { useMemo } from "react";

/*
  SONDA — página inicial
  ======================
  Apresenta a Sonda como agregadora de dados do Observatório de Dados e Políticas do
  Audiovisual (UFF) e encaminha para a mesa de recorte ("Comece a explorar").
  A imagem é abstrata, de propósito, e retoma o isótipo da Sonda: prumos tracejados
  (as bases) atravessados por fios de pontos (as ligações entre registros). Não representa dados reais; é gerada por um sorteio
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

const W = 1600, H = 560, TOPO = 40, ALT = 480, COLUNAS = 6, FIOS = 150;
const C = { fio: "#8A909A", sonda: "#00C2A8" }; // as cores do isótipo: linhas cinza, prumo verde, sinal vermelho

// Os fios são desenhados como fileiras de pontos (traço de comprimento zero com ponta
// redonda), como as linhas do isótipo; as colunas são prumos tracejados, como o eixo
// vertical da marca; alguns fios em vermelho terminam num ponto maior, o "sinal".
function Fios() {
  const g = useMemo(() => {
    const r = sorteio(2026);
    const nucleos = Array.from({ length: COLUNAS }, () => Array.from({ length: 3 + Math.floor(r() * 3) }, () => r()));
    const x = (i) => 60 + i * ((W - 120) / (COLUNAS - 1));
    const fios = [], sinais = [];
    for (let k = 0; k < COLUNAS - 1; k++) {
      for (let i = 0; i < FIOS; i++) {
        const y1 = TOPO + (r() < 0.25 ? r() : feixe(r, nucleos[k])) * ALT;
        const y2 = TOPO + (r() < 0.25 ? r() : feixe(r, nucleos[k + 1])) * ALT;
        const x1 = x(k), x2 = x(k + 1), m = (x1 + x2) / 2;
        const realce = r() < 0.014;
        fios.push({ d: `M${x1} ${y1.toFixed(1)} C${m} ${y1.toFixed(1)} ${m} ${y2.toFixed(1)} ${x2} ${y2.toFixed(1)}`, realce, fase: (r() * 11).toFixed(1) });
        if (realce) sinais.push({ x: x2, y: y2 });
      }
    }
    return { fios, sinais, xs: Array.from({ length: COLUNAS }, (_, i) => x(i)) };
  }, []);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid slice"
      style={{ width: "100%", height: "clamp(320px, 52vw, 620px)", display: "block" }}>
      {g.fios.filter((f) => !f.realce).map((f, i) => (
        <path key={i} d={f.d} fill="none" stroke={C.fio} strokeOpacity=".42" strokeWidth="3.2" strokeLinecap="round" strokeDasharray="0 11" strokeDashoffset={f.fase} />
      ))}
      {g.xs.map((x) => <line key={x} x1={x} x2={x} y1={TOPO - 24} y2={TOPO + ALT + 24} stroke={C.sonda} strokeWidth="2.4" strokeDasharray="6 8" />)}
      {g.fios.filter((f) => f.realce).map((f, i) => (
        <path key={`s${i}`} d={f.d} fill="none" stroke={S.sinal} strokeWidth="4.2" strokeLinecap="round" strokeDasharray="0 10" />
      ))}
      {g.sinais.map((p, i) => <circle key={i} cx={p.x} cy={p.y.toFixed(1)} r="9" fill={S.sinal} />)}
    </svg>
  );
}

// Barra de logos das instituições, em ordem alfabética. Logo sem arquivo ainda aparece
// como espaço reservado com o nome; basta pôr o arquivo em web/public/logos/ e o caminho aqui.
const INSTITUICOES = [
  { nome: "Departamento de Cinema e Vídeo (UFF)", logo: null },
  { nome: "Instituto de Arte e Comunicação Social (IACS/UFF)", logo: null },
  { nome: "Programa de Pós-Graduação em Cinema e Audiovisual (PPGCINE/UFF)", logo: "/logos/ppgcine.png", altura: 34 },
  { nome: "Universidade Federal Fluminense", logo: null },
];

function BarraDeLogos() {
  return (
    <section aria-label="Instituições" style={{ borderTop: "1px solid #D9DCE0" }}>
      <ul style={{ maxWidth: 1280, margin: "0 auto", padding: `28px ${PAD}`, listStyle: "none", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "20px 48px", boxSizing: "border-box" }}>
        {[...INSTITUICOES].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((i) => (
          <li key={i.nome} style={{ display: "flex", alignItems: "center", minHeight: 56 }}>
            {i.logo
              ? <img src={i.logo} alt={i.nome} style={{ height: i.altura || 40, width: "auto", maxWidth: "100%", display: "block" }} />
              : <span style={{ height: 56, minWidth: 140, padding: "0 16px", display: "flex", alignItems: "center", justifyContent: "center", border: "1px dashed #8A909A", color: "#5B6068", fontSize: 13, textAlign: "center" }}>logo: {i.nome}</span>}
          </li>
        ))}
      </ul>
    </section>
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
      <div style={{ padding: "16px 0 40px" }}><Fios /></div>
      <BarraDeLogos />
    </div>
  );
}

import React, { useEffect, useRef, useState } from "react";
import { S, FONTE_UI, FONTE_NUM } from "./SondaRetorno.jsx";
import { LINK, NORMA, Norma, dataCurta, dataExtenso, nomeNorma } from "./SondaMarcos.jsx";
import BASE from "./data/marcos_legais.json";
import RELACOES from "./data/relacoes_normas.json";

/*
  SONDA — Relações entre as normas (Marcos legais, segundo modo de visualização)
  =============================================================================
  As normas da seleção em ordem cronológica; cada arco liga uma norma posterior a
  uma anterior que ela altera, revoga, converte em lei, regulamenta ou cita. Ao
  escolher uma norma, a tela destaca os seus arcos e mostra o trecho que comprova
  cada relação. Dados: data/relacoes_normas.json, extraídos do texto das normas por
  gerar_relacoes_normas.py. A norma escolhida fica no endereço (?ver=id).
*/

const NORMAS = [...BASE.normas].sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id));
const POS = Object.fromEntries(NORMAS.map((n, i) => [n.id, i]));
const MARCO = Object.fromEntries(BASE.marcos.flatMap((m) => m.normas.map((id) => [id, m])));
const LIN = 32; // altura da linha, igual à da folha de estilo

// tipos: cor do arco e rótulo de cada lado da relação, em ordem alfabética do nome
const TIPOS = {
  altera: { nome: "Altera ou revoga", cor: S.sinalTxt, ativo: "Altera ou revoga", passivo: "Alterada ou revogada por" },
  cita: { nome: "Cita", cor: S.hachura, ativo: "Cita", passivo: "Citada por" },
  converte: { nome: "Converte em lei", cor: S.tinta, traco: "2 4", ativo: "Converte em lei", passivo: "Convertida em lei por" },
  regulamenta: { nome: "Regulamenta", cor: S.sonar, ativo: "Regulamenta", passivo: "Regulamentada por" },
};
const ORDEM = Object.keys(TIPOS);

export function relacoesDe(id, ocultos = []) {
  const rs = RELACOES.filter((r) => !ocultos.includes(r.tipo));
  return {
    ativas: rs.filter((r) => r.de === id).sort((a, b) => POS[a.para] - POS[b.para]),
    passivas: rs.filter((r) => r.para === id).sort((a, b) => POS[a.de] - POS[b.de]),
  };
}
// norma com mais relações de alteração e revogação: a que abre a tela
const INICIAL = NORMAS.map((n) => [RELACOES.filter((r) => r.tipo === "altera" && (r.de === n.id || r.para === n.id)).length, n.id]).sort((a, b) => b[0] - a[0])[0][1];
const assunto = (n) => { const t = MARCO[n.id]?.titulo || ""; return t.includes(n.numero) ? "" : t; };

// ——— arcos ———
function Arcos({ sel, ocultos }) {
  const H = NORMAS.length * LIN, W = 300;
  const y = (id) => POS[id] * LIN + LIN / 2;
  const arcos = RELACOES.filter((r) => !ocultos.includes(r.tipo)).map((r) => ({ ...r, foco: r.de === sel || r.para === sel }));
  arcos.sort((a, b) => a.foco - b.foco); // os destacados por cima
  const d = (r) => {
    const a = y(r.para), b = y(r.de), dist = (b - a) / LIN;
    const x = 14 + (W - 30) * Math.min(1, Math.sqrt(dist / 26));
    return `M 4 ${a} C ${x * 1.33} ${a}, ${x * 1.33} ${b}, 4 ${b}`;
  };
  return (
    <svg className="rel-arcos" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {arcos.map((r) => (
        <path key={`${r.de}-${r.para}`} d={d(r)} fill="none" vectorEffect="non-scaling-stroke" stroke={r.foco ? TIPOS[r.tipo].cor : S.linha}
          strokeWidth={r.foco ? 2.5 : 1.25} strokeDasharray={r.foco ? TIPOS[r.tipo].traco : undefined} />
      ))}
    </svg>
  );
}

// ——— painel da norma escolhida ———
function Grupo({ titulo, itens, outra, escolher }) {
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{titulo}</h3>
      <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 14 }}>
        {itens.map((r) => {
          const n = NORMA[r[outra]];
          return (
            <li key={n.id} style={{ borderLeft: `3px solid ${TIPOS[r.tipo].cor}`, paddingLeft: 12, display: "flex", flexDirection: "column", gap: 4 }}>
              <button type="button" onClick={() => escolher(n.id)} style={{ ...LINK, border: "none", background: "none", padding: 0, font: "inherit", fontSize: 15.5, fontWeight: 600, textAlign: "left", textDecoration: "underline", cursor: "pointer" }}>
                {nomeNorma(n)}, de {n.data.slice(0, 4)}
              </button>
              <span style={{ fontSize: 14.5, lineHeight: 1.5 }}>“{r.trecho}”</span>
              <span style={{ fontSize: 13.5, color: S.mudo }}>Trecho: texto da {r.trecho_em === r.de ? "norma posterior" : "norma anterior"}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Painel({ n, ocultos, escolher }) {
  const { ativas, passivas } = relacoesDe(n.id, ocultos);
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.scrollTop = 0; }, [n.id]);
  const total = ativas.length + passivas.length;
  return (
    <aside ref={ref} aria-label="Norma escolhida" className="rel-painel">
      <div aria-live="polite" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 23, fontWeight: 800, fontStretch: "80%", lineHeight: 1.15 }}>{nomeNorma(n)}, de {dataExtenso(n.data)}</h2>
        {n.ementa && <p className="marco-ementa-rel" title={n.ementa} style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: S.mudo }}>{n.ementa}</p>}
        <p style={{ margin: 0, fontSize: 15 }}>{total ? `${total} ${total === 1 ? "relação" : "relações"} com outras normas da seleção.` : "Sem relação exibida com outras normas da seleção."}</p>
        <p style={{ margin: 0, display: "flex", flexWrap: "wrap", gap: "4px 20px", fontSize: 15.5 }}>
          {n.texto && <a href={`#/marcos/relacoes?norma=${n.id}`} style={LINK}>Ler a norma</a>}
          {MARCO[n.id] && <a href={`#/marcos/cronologia?marco=${MARCO[n.id].id}`} style={LINK}>Ver na linha do tempo</a>}
        </p>
      </div>
      {ORDEM.flatMap((t) => [["ativo", ativas, "para"], ["passivo", passivas, "de"]].map(([lado, rs, outra]) => {
        const itens = rs.filter((r) => r.tipo === t);
        return itens.length ? <Grupo key={t + lado} titulo={TIPOS[t][lado]} itens={itens} outra={outra} escolher={escolher} /> : null;
      }))}
    </aside>
  );
}

function Diagrama({ inicial }) {
  const [sel, setSel] = useState(inicial);
  const [ocultos, setOcultos] = useState([]);
  const escolher = (id) => { setSel(id); window.history.replaceState(null, "", `#/marcos/relacoes?ver=${id}`); };
  const { ativas, passivas } = relacoesDe(sel, ocultos);
  const vizinhas = new Set([...ativas.map((r) => r.para), ...passivas.map((r) => r.de)]);
  const alternar = (t) => setOcultos(ocultos.includes(t) ? ocultos.filter((x) => x !== t) : [...ocultos, t]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, fontFamily: FONTE_UI, color: S.tinta }}>
      <header style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 940 }}>
        <h1 style={{ margin: 0, fontWeight: 800, fontStretch: "68%", fontSize: "clamp(30px, 4.4vw, 46px)", lineHeight: 1.05 }}>Relações entre as normas do audiovisual</h1>
        <p style={{ margin: 0, fontSize: 17, lineHeight: 1.6, color: S.mudo, maxWidth: 860 }}>
          Cada arco liga uma norma a outra anterior que ela altera, revoga, converte em lei, regulamenta ou cita. Escolha uma norma para ver as suas relações e o trecho que comprova cada uma.
        </p>
      </header>
      <fieldset style={{ margin: 0, padding: 0, border: "none", display: "flex", flexWrap: "wrap", gap: "0 24px" }}>
        <legend style={{ padding: 0, fontSize: 14.5, fontWeight: 600 }}>Relações exibidas</legend>
        {ORDEM.map((t) => (
          <label key={t} style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, fontSize: 15 }}>
            <input type="checkbox" checked={!ocultos.includes(t)} onChange={() => alternar(t)} style={{ width: 20, height: 20, accentColor: S.sonar }} />
            <svg width="24" height="6" aria-hidden="true"><line x1="0" x2="24" y1="3" y2="3" stroke={TIPOS[t].cor} strokeWidth="3" strokeDasharray={TIPOS[t].traco} /></svg>
            {TIPOS[t].nome} ({RELACOES.filter((r) => r.tipo === t).length})
          </label>
        ))}
      </fieldset>
      <div className="rel-grade">
        <div className="rel-diagrama">
          <ol aria-label="Normas, em ordem cronológica" style={{ margin: 0, padding: 0, listStyle: "none", minWidth: 0 }}>
            {NORMAS.map((n, i) => {
              const ativo = n.id === sel, liga = vizinhas.has(n.id), ano = n.data.slice(0, 4);
              return (
                <li key={n.id}>
                  <button type="button" className="rel-norma" aria-pressed={ativo} onClick={() => escolher(n.id)}
                    style={{ background: ativo ? S.tinta : "transparent", color: ativo ? S.papel : liga ? S.tinta : S.mudo, fontWeight: ativo || liga ? 700 : 400 }}>
                    <span style={{ fontFamily: FONTE_NUM, fontSize: 13, fontWeight: 500 }}>{i && NORMAS[i - 1].data.slice(0, 4) === ano ? <span style={{ opacity: 0.7 }}>{ano}</span> : ano}</span>
                    <span style={{ whiteSpace: "nowrap" }}>{nomeNorma(n).replace("Medida Provisória", "MP").replace("Lei Complementar", "LC")}</span>
                    <span className="rel-assunto">{assunto(n)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <Arcos sel={sel} ocultos={ocultos} />
        </div>
        <Painel n={NORMA[sel]} ocultos={ocultos} escolher={escolher} />
      </div>
      <p style={{ margin: 0, maxWidth: 820, fontSize: 14.5, lineHeight: 1.6, color: S.mudo, borderTop: `1px solid ${S.linha}`, paddingTop: 16 }}>
        As relações foram extraídas automaticamente do texto das {NORMAS.length} normas nas páginas do Planalto e da Câmara dos Deputados, em {dataCurta(BASE.situacao_em)}, e abrangem somente as normas desta seleção.
        A alteração e a revogação podem ser parciais. Quando há mais de um tipo de relação entre duas normas, a tela mostra um só, nesta ordem: converte em lei, regulamenta, altera ou revoga, cita.
      </p>
    </div>
  );
}

const CSS_RELACOES = `
  .rel-grade { display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, 400px); gap: 24px 48px; align-items: start; }
  .rel-diagrama { display: grid; grid-template-columns: minmax(0, 1fr) minmax(90px, 36%); }
  .rel-arcos { width: 100%; height: ${NORMAS.length * LIN}px; display: block; }
  .rel-norma { width: 100%; height: ${LIN}px; display: flex; align-items: center; gap: 12px; padding: 0 8px; border: none; font-family: ${FONTE_UI}; font-size: 15px; text-align: left; cursor: pointer; overflow: hidden; }
  .rel-norma[aria-pressed=false]:hover { background: ${S.painel} !important; }
  .rel-assunto { font-weight: 400; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .rel-painel { position: sticky; top: 16px; max-height: calc(100vh - 32px); overflow-y: auto; display: flex; flex-direction: column; gap: 22px; border-top: 4px solid ${S.tinta}; padding: 16px 8px 16px 0; }
  .marco-ementa-rel { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden; }
  @media (max-width: 900px) {
    .rel-grade { grid-template-columns: minmax(0, 1fr); }
    .rel-assunto, .rel-painel .marco-ementa-rel { display: none; }
    .rel-painel { position: sticky; top: auto; bottom: 0; max-height: 36vh; background: ${S.papel}; padding: 14px 4px; box-shadow: 0 -10px 18px -12px rgba(11,13,16,.4); }
  }
`;

export function RelacoesNormas() {
  const p = new URLSearchParams((typeof window !== "undefined" ? window.location.hash : "").split("?")[1] || "");
  const lida = NORMA[p.get("norma")];
  return (
    <>
      <style>{CSS_RELACOES}</style>
      {lida?.texto ? <Norma n={lida} voltar={`/marcos/relacoes?ver=${lida.id}`} rotuloVoltar="Voltar às relações" />
        : <Diagrama inicial={NORMA[p.get("ver")] ? p.get("ver") : INICIAL} />}
    </>
  );
}

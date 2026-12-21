import React, { useEffect, useMemo, useState } from "react";

/*
  SONDA — página inicial (protótipo com três variações, para escolha do Isaac)
  ============================================================================
  A Sonda é uma agregadora de dados de um observatório de universidade pública: a
  página inicial mostra as bases e o que as liga, sem pôr uma base no centro. Cada
  variação abre por uma imagem feita com os dados das próprias bases e traz pouco texto.
  A variação vem de ?v= no hash: rede (padrão), fios, camadas.
    · rede    — as bases como nós, as chaves que as ligam como arestas, com as contagens;
    · fios    — ligações reais entre registros de bases vizinhas, como fios entre colunas;
    · camadas — a cobertura no tempo de cada base, registro a registro, no mesmo eixo.
  Os números vêm de inicio_dados.json (gerar_dados_inicio.py, a partir da fsa.db),
  carregado sob demanda, fora do pacote principal.
*/

const S = { tinta: "#0B0D10", papel: "#FFFFFF", linha: "#D9DCE0", mudo: "#5B6068", sinal: "#FF3D2E", sonar: "#00796B", noite: "#0B0D10", nevoa: "#AEB4BC", agua: "#3FC1AE" };
const FONTE_UI = "'Archivo Variable','Archivo',sans-serif";
const FONTE_NUM = "'IBM Plex Mono',monospace";
const nf = (v) => Number(v).toLocaleString("pt-BR");
const PAD = "clamp(16px, 4vw, 40px)";
const alfa = (a, b) => String(a).localeCompare(String(b), "pt-BR", { sensitivity: "base" });

const TITULO = "Sonda: agregadora de dados sobre o audiovisual brasileiro";
const TEXTO = "Infraestrutura pública do Observatório de Dados e Políticas do Audiovisual da Universidade Federal Fluminense. "
  + "A Sonda reúne bases produzidas por instituições diferentes, documenta a origem de cada uma e as relaciona por chaves comuns, "
  + "para que produção, financiamento, distribuição, exibição e público possam ser estudados em conjunto.";

function variacao() {
  const v = new URLSearchParams(window.location.hash.split("?")[1] || "").get("v");
  return ["rede", "fios", "camadas"].includes(v) ? v : "rede";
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
      style={{ minHeight: 50, padding: "0 24px", border: "none", background: escuro ? S.papel : S.tinta, color: escuro ? S.tinta : S.papel, fontFamily: FONTE_UI, fontWeight: 700, fontSize: 17, cursor: "pointer", alignSelf: "flex-start" }}>
      Comece a explorar →
    </button>
  );
}

// imagem larga: no celular, rola na horizontal em vez de encolher até ficar ilegível
function Rolavel({ min, children }) {
  return <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}><div style={{ minWidth: min }}>{children}</div></div>;
}

/* ——— 1. Rede de bases ——— */
function Rede({ d, ir }) {
  const b = d?.rede.bases, l = d?.rede.ligacoes;
  const raio = (n) => 12 + Math.sqrt(n) * 0.42;
  const N = b ? {
    receitas: { x: 105, y: 215, r: raio(b.receitas), nome: "Receitas do FSA", sub: "Relatórios de Gestão, 2019–2024" },
    contratos: { x: 300, y: 190, r: raio(b.contratos), nome: "Contratos do FSA", sub: `${nf(b.contratos)} contratos · ANCINE` },
    incentivo: { x: 770, y: 120, r: raio(b.incentivo), nome: "Incentivo fiscal", sub: `${nf(b.incentivo)} registros · ANCINE` },
    obras: { x: 575, y: 290, r: raio(b.obras), nome: "Obras lançadas em sala", sub: `${nf(b.obras)} obras · ANCINE` },
    retorno: { x: 395, y: 385, r: raio(b.retorno), nome: "Retorno ao FSA", sub: `${nf(b.retorno)} contratos · LAI` },
    agentes: { x: 150, y: 410, r: raio(b.agentes), nome: "Agentes do setor", sub: `${nf(b.agentes)} empresas · ANCINE` },
    ridab: { x: 850, y: 330, r: 30, nome: "Séries do setor", sub: "salas, público, renúncia · RIDAB" },
    municipios: { x: 330, y: 575, r: raio(b.municipios), nome: "Salas por município", sub: `${nf(b.salas)} salas em ${nf(b.municipios)} municípios` },
    mapa: { x: 620, y: 560, r: 22, nome: "Mapa Cultural", sub: "em preparação", tracejado: true },
    sua: { x: 870, y: 540, r: 22, nome: "Sua base", sub: "pedir ou compartilhar", tracejado: true, ir: "pedidos/fila" },
  } : null;
  const A = l ? [
    ["receitas", "contratos", "ano", null, 2, false, 0.5],
    ["contratos", "obras", "CPB", `${nf(l.obras_contratos)} obras`, l.obras_contratos],
    ["contratos", "retorno", "nº do contrato", `${nf(b.retorno)}`, b.retorno, false, 0.64],
    ["retorno", "obras", "CPB", `${nf(l.obras_retorno)} obras`, l.obras_retorno, false, 0.3],
    ["obras", "incentivo", "CPB", `${nf(l.obras_incentivo)} obras`, l.obras_incentivo, false, 0.36],
    ["obras", "ridab", "ano", null, 2],
    ["contratos", "agentes", "CNPJ", `${nf(l.contratos_agentes)} contratos`, l.contratos_agentes],
    ["agentes", "municipios", "município", `${nf(l.agentes_municipios)} municípios`, l.agentes_municipios, false, 0.72],
    ["municipios", "mapa", "município", null, 2, true],
    ["agentes", "mapa", "CNPJ", null, 2, true],
    ["sua", "obras", "chave a definir", null, 2, true, 0.3],
  ] : [];
  return (
    <section style={{ background: S.noite, color: S.papel }}>
      <style>{`
        .rede-grade { display: grid; grid-template-columns: minmax(280px, 4fr) 8fr; align-items: center; gap: 24px; }
        @media (max-width: 900px) { .rede-grade { grid-template-columns: 1fr; } }
        .no-ir { cursor: pointer; } .no-ir:hover circle { stroke: ${S.papel}; }
      `}</style>
      <div className="rede-grade" style={{ maxWidth: 1360, margin: "0 auto", padding: `36px ${PAD} 40px` }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <h1 style={{ margin: 0, fontWeight: 750, fontSize: "clamp(28px, 3vw, 40px)", lineHeight: 1.12 }}>{TITULO}</h1>
          <p style={{ margin: 0, fontSize: 17, lineHeight: 1.6, color: "#D5D9DF" }}>{TEXTO}</p>
          <Botao ir={ir} escuro />
          <p style={{ margin: "10px 0 0", fontSize: 13.5, lineHeight: 1.55, color: S.nevoa }}>
            Na imagem, cada círculo é uma base, com área proporcional ao número de registros, e cada linha é uma chave que liga
            duas bases, com o número de correspondências encontradas. Em tracejado, bases em preparação ou a pedir.
          </p>
        </div>
        <Rolavel min={720}>
          <svg viewBox="0 0 1000 660" role="img" aria-label="Rede das bases da Sonda e das chaves que as ligam" style={{ width: "100%", display: "block" }}>
            {N && A.map(([a, z, chave, n, peso, tr, t = 0.5]) => {
              const p = N[a], q = N[z], mx = p.x + (q.x - p.x) * t, my = p.y + (q.y - p.y) * t;
              return (
                <g key={a + z}>
                  <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={tr ? "#5E6B6A" : S.agua} strokeOpacity={tr ? 0.9 : 0.55}
                    strokeWidth={1 + Math.log10(peso) * 1.3} strokeDasharray={tr ? "5 6" : undefined} />
                  <text x={mx} y={my - 7} textAnchor="middle" fontFamily={FONTE_NUM} fontSize="14" fill="#E6FFFA" stroke={S.noite} strokeWidth="5" paintOrder="stroke">{chave}</text>
                  {n && <text x={mx} y={my + 12} textAnchor="middle" fontFamily={FONTE_UI} fontSize="13" fill={S.nevoa} stroke={S.noite} strokeWidth="5" paintOrder="stroke">{n}</text>}
                </g>
              );
            })}
            {N && Object.entries(N).map(([k, n]) => (
              <g key={k} className={n.ir ? "no-ir" : undefined} onClick={n.ir ? () => ir(n.ir) : undefined}>
                <circle cx={n.x} cy={n.y} r={n.r} fill={n.tracejado ? "transparent" : "#0F3A35"} stroke={n.tracejado ? "#8A9A98" : S.agua} strokeWidth="2" strokeDasharray={n.tracejado ? "4 5" : undefined} />
                <text x={n.x} y={n.y + n.r + 20} textAnchor="middle" fontFamily={FONTE_UI} fontSize="16" fontWeight="700" fill={S.papel} stroke={S.noite} strokeWidth="5" paintOrder="stroke">{n.nome}</text>
                <text x={n.x} y={n.y + n.r + 38} textAnchor="middle" fontFamily={FONTE_UI} fontSize="13" fill={S.nevoa} stroke={S.noite} strokeWidth="5" paintOrder="stroke">{n.sub}</text>
              </g>
            ))}
          </svg>
        </Rolavel>
      </div>
    </section>
  );
}

/* ——— 2. Fios entre bases ——— */
function Fios({ d, ir }) {
  const W = 1600, H = 600, top = 90, alt = 430;
  const COL = ["Salas por município", "Agentes do setor", "Contratos do FSA", "Obras lançadas em sala", "Incentivo fiscal"];
  const UN = ["municípios", "empresas", "contratos", "obras", "registros"];
  const CHAVE = ["município", "CNPJ", "título da obra", "CPB"];
  const x = (i) => 120 + i * ((W - 240) / 4);
  return (
    <section>
      <div style={{ maxWidth: 1280, margin: "0 auto", padding: `36px ${PAD} 8px`, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "18px 64px", alignItems: "end" }}>
        <h1 style={{ margin: 0, fontWeight: 750, fontSize: "clamp(28px, 3.2vw, 42px)", lineHeight: 1.12 }}>{TITULO}</h1>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <p style={{ margin: 0, fontSize: 17, lineHeight: 1.6 }}>{TEXTO}</p>
          <Botao ir={ir} />
        </div>
      </div>
      <Rolavel min={860}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Ligações entre registros de cinco bases da Sonda" style={{ width: "100%", display: "block" }}>
          {d && d.fios.pares.map((ps, k) => ps.map(([a, b], i) => {
            const x1 = x(k) + 4, x2 = x(k + 1) - 4, y1 = top + a * alt, y2 = top + b * alt, m = (x1 + x2) / 2;
            return <path key={`${k}-${i}`} d={`M${x1} ${y1.toFixed(1)} C${m} ${y1.toFixed(1)} ${m} ${y2.toFixed(1)} ${x2} ${y2.toFixed(1)}`} fill="none" stroke={S.sonar} strokeOpacity=".16" strokeWidth=".9" />;
          }))}
          {COL.map((c, i) => (
            <g key={c}>
              <rect x={x(i) - 4} y={top} width="8" height={alt} fill={S.tinta} />
              <text x={x(i)} y={top - 42} textAnchor="middle" fontFamily={FONTE_UI} fontSize="19" fontWeight="700" fill={S.tinta}>{c}</text>
              <text x={x(i)} y={top - 18} textAnchor="middle" fontFamily={FONTE_UI} fontSize="15" fill={S.mudo}>{d ? `${nf(d.fios.colunas[i])} ${UN[i]}` : ""}</text>
            </g>
          ))}
          {CHAVE.map((c, i) => (
            <g key={c}>
              <text x={(x(i) + x(i + 1)) / 2} y={top + alt + 36} textAnchor="middle" fontFamily={FONTE_NUM} fontSize="16" fill={S.tinta}>{c}</text>
              <text x={(x(i) + x(i + 1)) / 2} y={top + alt + 58} textAnchor="middle" fontFamily={FONTE_UI} fontSize="14" fill={S.mudo}>{d ? `${nf(d.fios.totais[i])} ligações` : ""}</text>
            </g>
          ))}
        </svg>
      </Rolavel>
      <p style={{ maxWidth: 1280, margin: "0 auto", padding: `8px ${PAD} 44px`, fontSize: 13.5, lineHeight: 1.55, color: S.mudo, boxSizing: "border-box" }}>
        Cada coluna é uma base, com os registros na ordem própria da fonte; cada fio é uma ligação real entre um registro e outro, pela chave indicada
        abaixo (amostra de até 420 fios por par de bases). Fontes: ANCINE, dados abertos (conjuntos 10, 22 e 28, agentes econômicos registrados) e levantamento de salas por município.
      </p>
    </section>
  );
}

/* ——— 3. Camadas no tempo ——— */
function Camadas({ d, ir }) {
  const W = 1600, a0 = 2002, a1 = 2027, x0 = 330, x1 = W - 170, alt = 46, gap = 26, top = 40;
  const x = (a) => x0 + ((a - a0) / (a1 - a0)) * (x1 - x0);
  const linhas = useMemo(() => {
    if (!d) return [];
    const c = d.camadas, b = d.rede.bases;
    return [
      { nome: "Agentes do setor", sub: `${nf(b.agentes)} empresas`, retrato: true },
      { nome: "Contratos do FSA", sub: `${nf(b.contratos)} contratos`, anos: c.contratos },
      { nome: "Incentivo fiscal", sub: `${nf(b.incentivo)} registros`, anos: c.incentivo },
      { nome: "Obras lançadas em sala", sub: `${nf(c.obras.length)} obras`, anos: c.obras },
      { nome: "Receitas do FSA", sub: `${nf(b.receitas)} registros`, anos: c.receitas },
      { nome: "Retorno ao FSA", sub: `${nf(b.retorno)} contratos`, anos: c.retorno },
      { nome: "Salas por município", sub: `${nf(b.salas)} salas`, retrato: true },
    ].sort((p, q) => alfa(p.nome, q.nome));
  }, [d]);
  const H = top + Math.max(linhas.length, 7) * (alt + gap) + 40;
  const anos = []; for (let a = 2005; a <= 2025; a += 5) anos.push(a);
  return (
    <section>
      <div style={{ padding: "20px 0 0" }}>
        <Rolavel min={860}>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cobertura no tempo das bases da Sonda" style={{ width: "100%", display: "block" }}>
            {anos.map((a) => <line key={a} x1={x(a)} x2={x(a)} y1={top - 10} y2={H - 34} stroke={S.linha} />)}
            {anos.map((a) => <text key={`t${a}`} x={x(a)} y={H - 10} textAnchor="middle" fontFamily={FONTE_NUM} fontSize="16" fill={S.mudo}>{a}</text>)}
            <text x={x1 + 70} y={H - 10} textAnchor="middle" fontFamily={FONTE_NUM} fontSize="16" fill={S.mudo}>retrato</text>
            {linhas.map((l, i) => {
              const y = top + i * (alt + gap);
              return (
                <g key={l.nome}>
                  <text x="40" y={y + 20} fontFamily={FONTE_UI} fontSize="19" fontWeight="700" fill={S.tinta}>{l.nome}</text>
                  <text x="40" y={y + 42} fontFamily={FONTE_UI} fontSize="15" fill={S.mudo}>{l.sub}</text>
                  {l.retrato
                    ? <rect x={x1 + 40} y={y} width="60" height={alt} fill={S.tinta} fillOpacity=".85" />
                    : l.anos.map((a, j) => {
                        const xx = x(a + ((j * 0.6180339) % 1));
                        return <line key={j} x1={xx.toFixed(1)} x2={xx.toFixed(1)} y1={y} y2={y + alt} stroke={S.tinta} strokeOpacity={l.anos.length > 1000 ? 0.18 : 0.45} strokeWidth="1" />;
                      })}
                </g>
              );
            })}
          </svg>
        </Rolavel>
      </div>
      <div style={{ maxWidth: 1280, margin: "0 auto", padding: `20px ${PAD} 44px`, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "18px 64px", alignItems: "start" }}>
        <h1 style={{ margin: 0, fontWeight: 750, fontSize: "clamp(28px, 3.2vw, 42px)", lineHeight: 1.12 }}>{TITULO}</h1>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <p style={{ margin: 0, fontSize: 17, lineHeight: 1.6 }}>{TEXTO}</p>
          <Botao ir={ir} />
          <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: S.mudo }}>
            Na imagem, cada traço é um registro, posicionado no ano a que se refere (no incentivo fiscal, o ano de emissão do CPB da obra);
            as bases sem data aparecem como retrato do cadastro atual. Bases em ordem alfabética.
          </p>
        </div>
      </div>
    </section>
  );
}

export function Inicio({ ir }) {
  const d = useDados();
  const C = { rede: Rede, fios: Fios, camadas: Camadas }[variacao()];
  return <div style={{ fontFamily: FONTE_UI, color: S.tinta }}><C d={d} ir={ir} /></div>;
}

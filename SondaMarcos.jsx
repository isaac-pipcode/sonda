import React, { useEffect, useMemo, useRef, useState } from "react";
import { S, FONTE_UI, FONTE_NUM, alfa } from "./SondaRetorno.jsx";
import BASE from "./data/marcos_legais.json";

/*
  SONDA — Marcos legais (aba própria do menu)
  ===========================================
  Cronologia dos marcos legais e institucionais do audiovisual, com o texto das normas.
  Seleção e periodização de Lia Bahia; dados em data/marcos_legais.json.

   1. Linha do tempo em escala: os marcos por ano e o tempo de existência de cada órgão.
      A leitura vertical (o ano escolhido) informa que órgãos existiam naquele ano.
   2. Cronologia por período, com busca e filtros, e o acesso às normas de cada marco.
   3. Leitura da norma (?norma=id): texto trazido da fonte oficial por
      baixar_textos_legais.py e servido em /normas/{id}.json.

  O segundo modo da aba, as relações entre as normas, está em SondaRelacoes.jsx.
  Não consulta a API: a curadoria é versionada com o código.
*/

const { periodos, marcos, normas, orgaos } = BASE;
const ANO_INI = periodos[0].de, ANO_FIM = periodos[periodos.length - 1].ate;
export const NORMA = Object.fromEntries(normas.map((n) => [n.id, n]));
const TIPOS = [...new Set(marcos.map((m) => m.tipo))].sort(alfa);
const NOME_FONTE = { camara: "Câmara dos Deputados", planalto: "Planalto", senado: "Senado Federal" };
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export const dataExtenso = (iso) => {
  const [a, m, d] = iso.split("-").map(Number);
  return `${d === 1 ? "1º" : d} de ${MESES[m - 1]} de ${a}`;
};
export const dataCurta = (iso) => iso.split("-").reverse().join("/");
export const nomeNorma = (n) => (/^\d/.test(n.numero) ? `${n.tipo} nº ${n.numero}` : `${n.tipo} ${n.numero}`);
export const anosMarco = (m) => (m.ano_fim ? `${m.ano}–${m.ano_fim}` : String(m.ano));
const semAcento = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/(\d)\.(?=\d{3})/g, "$1").toLowerCase();
export const existia = (o, ano) => o.vigencias.some(([de, ate]) => de <= ano && ano <= (ate ?? ANO_FIM));
const fontesDe = (n) => Object.entries(n.fontes).sort((a, b) => alfa(NOME_FONTE[a[0]], NOME_FONTE[b[0]]));
const lista = (itens) => (itens.length < 2 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`);

// busca: título, descrição, tipo, número (o ponto de milhar é ignorado), data e ementa das normas
const INDICE = Object.fromEntries(marcos.map((m) => {
  const n = m.normas.map((id) => NORMA[id]);
  const partes = [anosMarco(m), m.titulo, m.texto, ...n.flatMap((x) => [nomeNorma(x), `${x.tipo} ${x.numero}`, dataExtenso(x.data), x.ementa || ""])];
  return [m.id, semAcento(partes.join(" "))];
}));
export function filtrar({ q = "", tipo = "", estruturantes = false }) {
  const termos = semAcento(q).split(/\s+/).filter(Boolean);
  return marcos.filter((m) => (!tipo || m.tipo === tipo) && (!estruturantes || m.estruturante) && termos.every((t) => INDICE[m.id].includes(t)));
}

export const LINK = { color: S.sonar, fontWeight: 600, textUnderlineOffset: 3 };
const BOTAO = { minHeight: 44, padding: "0 14px", border: `1px solid ${S.tinta}`, background: S.papel, color: S.tinta, fontFamily: FONTE_UI, fontWeight: 600, fontSize: 14.5, cursor: "pointer" };
const CAMPO = { minHeight: 44, padding: "0 12px", border: `1px solid ${S.tinta}`, background: S.papel, color: S.tinta, fontFamily: FONTE_UI, fontSize: 16 };

function rolarAte(id, suave) {
  const el = document.getElementById(`marco-${id}`);
  if (!el) return;
  const calmo = !suave || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView?.({ behavior: calmo ? "auto" : "smooth", block: "start" });
  el.focus?.({ preventScroll: true });
}

function useLargura(padrao) {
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

// ——— 1. linha do tempo em escala ———
const ORGAOS = [...orgaos].sort((a, b) => a.vigencias[0][0] - b.vigencias[0][0] || alfa(a.nome, b.nome));

function LinhaDoTempo({ ano, setAno, visiveis, aoEscolher }) {
  const [ref, W] = useLargura(1180);
  const largo = W >= 720;
  const E = largo ? 100 : 8, D = 14, Y_MARCOS = 64, LIN = largo ? 25 : 36, Y0 = Y_MARCOS + 34;
  const H = Y0 + ORGAOS.length * LIN + 30;
  const passo = (W - E - D) / (ANO_FIM - ANO_INI + 1);
  const x = (a) => E + (a - ANO_INI) * passo;           // início do ano
  const xm = (a) => x(a) + passo / 2;                    // meio do ano
  const r = largo ? 5.5 : 4;
  // marcos do mesmo ano são empilhados
  const pilha = {};
  const pontos = marcos.map((m) => { const n = (pilha[m.ano] = (pilha[m.ano] ?? -1) + 1); return { m, cx: xm(m.ano), cy: Y_MARCOS - n * (r * 2 + 5) }; });
  const visivel = new Set(visiveis.map((m) => m.id));
  const anoDoPonto = (e) => {
    const rc = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rc.left) / rc.width) * W;
    return Math.min(ANO_FIM, Math.max(ANO_INI, Math.floor(ANO_INI + (px - E) / passo)));
  };
  const decadas = Array.from({ length: 10 }, (_, i) => 1940 + i * 10).filter((a) => a <= ANO_FIM && (largo || a % 20 === 0));
  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" style={{ display: "block", maxWidth: "100%", cursor: "crosshair", touchAction: "pan-y" }}
        aria-label={`Linha do tempo de ${ANO_INI} a ${ANO_FIM}: ${marcos.length} marcos por ano e o período de existência de ${orgaos.length} órgãos e fundos. O conteúdo está na cronologia abaixo.`}
        onClick={(e) => setAno(anoDoPonto(e))}>
        {periodos.map((p, i) => (
          <g key={p.id}>
            {i % 2 === 0 && <rect x={x(p.de)} width={passo * (p.ate - p.de + 1)} y={0} height={H - 26} fill={S.painel} />}
            {passo * (p.ate - p.de + 1) > 62 && <text x={x(p.de) + 6} y={17} fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>{p.de}–{largo ? p.ate : String(p.ate).slice(2)}</text>}
          </g>
        ))}
        {decadas.map((a) => (
          <g key={a}>
            <line x1={xm(a)} x2={xm(a)} y1={H - 26} y2={H - 20} stroke={S.tinta} />
            <text x={xm(a)} y={H - 6} textAnchor="middle" fontFamily={FONTE_NUM} fontSize="12" fill={S.mudo}>{a}</text>
          </g>
        ))}
        <line x1={E} x2={W - D} y1={H - 26} y2={H - 26} stroke={S.tinta} strokeWidth="1.5" />
        {ORGAOS.map((o, i) => {
          const y = Y0 + i * LIN + (largo ? LIN / 2 : LIN - 9), vivo = existia(o, ano);
          return (
            <g key={o.sigla}>
              <text x={largo ? E - 10 : x(o.vigencias[0][0]) > W * 0.7 ? x(o.vigencias[0][0]) - 6 : x(o.vigencias[0][0])} y={largo ? y + 4.5 : x(o.vigencias[0][0]) > W * 0.7 ? y + 4 : y - 8}
                textAnchor={largo || x(o.vigencias[0][0]) > W * 0.7 ? "end" : "start"} fontFamily={FONTE_UI} fontSize="13.5" fontWeight={vivo ? 700 : 500} fill={vivo ? S.tinta : S.mudo} stroke={largo ? "none" : x(o.vigencias[0][0]) > W * 0.7 ? S.papel : "none"} strokeWidth="3" paintOrder="stroke">{o.sigla}</text>
              {o.vigencias.map(([de, ate]) => (
                <line key={de} x1={xm(de)} x2={ate == null ? W - D : Math.max(xm(ate), xm(de) + 3)} y1={y} y2={y} stroke={vivo ? S.tinta : S.hachura} strokeWidth={vivo ? 5 : 3} />
              ))}
            </g>
          );
        })}
        {/* a leitura do ano: linha vertical tracejada, como a sonda do isótipo */}
        <line x1={xm(ano)} x2={xm(ano)} y1={24} y2={H - 26} stroke={S.sonar} strokeWidth="2" strokeDasharray="5 5" />
        {pontos.map(({ m, cx, cy }) => (
          <circle key={m.id} cx={cx} cy={cy} r={r} fill={m.ano === ano ? S.sinal : m.estruturante ? S.tinta : S.papel} stroke={m.ano === ano ? S.sinal : S.tinta} strokeWidth="2"
            opacity={visivel.has(m.id) ? 1 : 0.2} style={{ cursor: "pointer" }} onClick={(e) => { e.stopPropagation(); setAno(m.ano); aoEscolher(m.id); }}>
            <title>{`${anosMarco(m)}: ${m.titulo}. Ir ao marco na cronologia.`}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}

function LeituraDoAno({ ano, setAno, aoEscolher }) {
  const vivos = orgaos.filter((o) => existia(o, ano)).map((o) => o.nome).sort(alfa);
  const doAno = marcos.filter((m) => m.ano === ano || m.ano_fim === ano);
  return (
    <div className="marcos-leitura">
      <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14.5, color: S.mudo }}>
        Ano da leitura
        <span style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <output style={{ fontWeight: 800, fontStretch: "68%", fontSize: 40, lineHeight: 1, color: S.tinta, minWidth: 74 }}>{ano}</output>
          <input type="range" min={ANO_INI} max={ANO_FIM} value={ano} onChange={(e) => setAno(Number(e.target.value))} aria-label="Ano da leitura"
            style={{ flex: 1, minWidth: 0, height: 44, accentColor: S.sonar }} />
        </span>
      </label>
      <div aria-live="polite" style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 16, lineHeight: 1.55 }}>
        <p style={{ margin: 0 }}><strong>Órgãos e fundos existentes em {ano}:</strong> {vivos.length ? `${lista(vivos)}.` : "nenhum dos relacionados nesta seleção."}</p>
        <p style={{ margin: 0 }}><strong>Marcos do ano:</strong>{" "}
          {doAno.length ? doAno.map((m, i) => (
            <React.Fragment key={m.id}>{i > 0 && "; "}
              <button type="button" onClick={() => aoEscolher(m.id)} style={{ ...LINK, border: "none", background: "none", padding: 0, font: "inherit", fontWeight: 600, textDecoration: "underline", cursor: "pointer", textAlign: "left" }}>{m.titulo}</button>
            </React.Fragment>
          )) : "nenhum nesta seleção."}
        </p>
      </div>
    </div>
  );
}

// ——— 2. cronologia ———
function AcessoNorma({ n, marco }) {
  return (
    <li style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <span style={{ fontSize: 15.5 }}>
        {n.texto
          ? <a href={`#/marcos/cronologia?norma=${n.id}&marco=${marco}`} style={LINK}>{nomeNorma(n)}, de {dataExtenso(n.data)}</a>
          : <strong>{nomeNorma(n)}, de {dataExtenso(n.data)}</strong>}
      </span>
      {n.ementa && <span className="marco-ementa" title={n.ementa} style={{ fontSize: 14.5, lineHeight: 1.5, color: S.mudo }}>{n.ementa}</span>}
      <span style={{ fontSize: 14, color: S.mudo }}>
        {n.texto ? "Na fonte oficial: " : "Texto na fonte oficial: "}
        {fontesDe(n).map(([k, u], i) => <React.Fragment key={k}>{i > 0 && ", "}<a href={u} target="_blank" rel="noreferrer" style={{ color: S.sonar }}>{NOME_FONTE[k]}</a></React.Fragment>)}
      </span>
    </li>
  );
}

function Marco({ m }) {
  return (
    <article id={`marco-${m.id}`} tabIndex={-1} className="marco">
      <span className="marco-ano">
        <span aria-hidden="true" style={{ width: 11, height: 11, borderRadius: "50%", border: `2px solid ${S.tinta}`, background: m.estruturante ? S.tinta : S.papel, flexShrink: 0 }} />
        {anosMarco(m)}
      </span>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
        <h3 style={{ margin: 0, fontSize: 20, fontWeight: 700, lineHeight: 1.25 }}>{m.titulo}</h3>
        <p style={{ margin: 0, fontSize: 16, lineHeight: 1.6 }}>{m.texto}</p>
        {m.normas.length > 0 && <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 12 }}>{m.normas.map((id) => <AcessoNorma key={id} n={NORMA[id]} marco={m.id} />)}</ul>}
        {m.sem_norma && <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.5, color: S.mudo }}>{m.sem_norma}</p>}
        {(m.fontes || []).map((f) => <a key={f.url} href={f.url} target="_blank" rel="noreferrer" style={{ ...LINK, fontSize: 15.5 }}>{f.rotulo}</a>)}
      </div>
    </article>
  );
}

function baixarCSV() {
  const cel = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const linhas = marcos.flatMap((m) => (m.normas.length ? m.normas.map((id) => NORMA[id]) : [null]).map((n) => [
    anosMarco(m), periodos.find((p) => p.id === m.periodo).nome, m.titulo, m.tipo, m.estruturante ? "sim" : "não", m.texto,
    n ? nomeNorma(n) : "", n?.data, n?.ementa, n ? fontesDe(n)[0][1] : m.fontes?.[0]?.url]));
  const texto = [["ano", "periodo", "marco", "tipo", "estruturante", "descricao", "norma", "data_norma", "ementa", "endereco"], ...linhas].map((l) => l.map(cel).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + texto], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = "sonda_marcos_legais.csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Cronologia({ marcoInicial }) {
  const [ano, setAno] = useState(() => marcos.find((m) => m.id === marcoInicial)?.ano ?? 2001);
  const [q, setQ] = useState("");
  const [tipo, setTipo] = useState("");
  const [estruturantes, setEstruturantes] = useState(false);
  const [alvo, setAlvo] = useState(marcoInicial || null);
  const visiveis = useMemo(() => filtrar({ q, tipo, estruturantes }), [q, tipo, estruturantes]);
  const limpar = () => { setQ(""); setTipo(""); setEstruturantes(false); };
  // um marco escondido pelos filtros volta a aparecer quando é escolhido na linha do tempo
  const escolher = (id) => { if (!visiveis.some((m) => m.id === id)) limpar(); setAlvo(id); };
  const abrindo = useRef(true); // ao voltar da leitura, a página já abre no marco, sem animação
  useEffect(() => { if (alvo) { rolarAte(alvo, !abrindo.current); setAlvo(null); } abrindo.current = false; }, [alvo]);
  const filtrado = q || tipo || estruturantes;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 28, fontFamily: FONTE_UI, color: S.tinta }}>
      <header style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 940 }}>
        <h1 style={{ margin: 0, fontWeight: 800, fontStretch: "68%", fontSize: "clamp(30px, 4.4vw, 46px)", lineHeight: 1.05 }}>Marcos legais e institucionais do audiovisual brasileiro</h1>
        <p style={{ margin: 0, fontSize: 17, lineHeight: 1.6, color: S.mudo }}>
          Leis, decretos, órgãos, fundos e programas federais de {ANO_INI} a {ANO_FIM}, com acesso ao texto das normas. Seleção e periodização de {BASE.selecao}.
        </p>
      </header>

      <section aria-label="Linha do tempo" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <LinhaDoTempo ano={ano} setAno={setAno} visiveis={visiveis} aoEscolher={escolher} />
        <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexWrap: "wrap", gap: "6px 24px", fontSize: 14, color: S.mudo }}>
          <li><Bola cheia /> Marco estruturante (órgão, fundo ou lei-chave)</li>
          <li><Bola /> Outra lei, programa ou mudança institucional</li>
          <li><span aria-hidden="true" style={{ display: "inline-block", width: 24, height: 5, background: S.tinta, verticalAlign: "middle", marginRight: 6 }} />Período de existência do órgão ou fundo, por ordem de criação</li>
        </ul>
        <LeituraDoAno ano={ano} setAno={setAno} aoEscolher={escolher} />
      </section>

      <section aria-label="Cronologia" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <form role="search" onSubmit={(e) => e.preventDefault()} style={{ display: "flex", flexWrap: "wrap", gap: "12px 20px", alignItems: "flex-end", borderTop: `2px solid ${S.tinta}`, paddingTop: 20 }}>
          <label style={{ flex: "1 1 280px", display: "flex", flexDirection: "column", gap: 6, fontSize: 14.5, fontWeight: 600 }}>Buscar por assunto, nome ou número da norma
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} style={{ ...CAMPO, width: "100%" }} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14.5, fontWeight: 600 }}>Tipo de marco
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} style={CAMPO}>
              <option value="">Todos</option>
              {TIPOS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, fontSize: 15 }}>
            <input type="checkbox" checked={estruturantes} onChange={(e) => setEstruturantes(e.target.checked)} style={{ width: 20, height: 20, accentColor: S.sonar }} />Somente marcos estruturantes
          </label>
          <button type="button" onClick={baixarCSV} style={BOTAO}>Baixar CSV</button>
        </form>
        <p role="status" style={{ margin: "4px 0 0", fontSize: 14.5, color: S.mudo }}>
          {visiveis.length} de {marcos.length} marcos, em ordem cronológica.{" "}
          {filtrado && <button type="button" onClick={limpar} style={{ ...LINK, border: "none", background: "none", padding: 0, font: "inherit", textDecoration: "underline", cursor: "pointer" }}>Limpar filtros</button>}
        </p>
        {periodos.map((p) => {
          const itens = visiveis.filter((m) => m.periodo === p.id);
          if (!itens.length) return null;
          return (
            <section key={p.id} aria-labelledby={`periodo-${p.id}`} className="marcos-periodo">
              <header className="marcos-periodo-nome">
                <h2 id={`periodo-${p.id}`} style={{ margin: 0, fontSize: 22, fontWeight: 800, fontStretch: "80%", lineHeight: 1.15 }}>{p.nome}</h2>
                <span style={{ fontSize: 15, color: S.mudo }}>{p.de} a {p.ate}</span>
              </header>
              <div className="marcos-trilho">{itens.map((m) => <Marco key={m.id} m={m} />)}</div>
            </section>
          );
        })}
      </section>
      <p style={{ margin: 0, maxWidth: 820, fontSize: 14.5, lineHeight: 1.6, color: S.mudo, borderTop: `1px solid ${S.linha}`, paddingTop: 16 }}>
        A seleção reúne marcos federais e não é exaustiva. Os anos são os dos atos de criação. As barras vão do ano do ato de criação ao ano do ato que extinguiu o órgão ou autorizou sua dissolução. A interrupção
        do Ministério da Cultura entre 12 e 23 de maio de 2016 não é visível nesta escala. Situação das normas e dos projetos em {dataCurta(BASE.situacao_em)}.
      </p>
    </div>
  );
}
const Bola = ({ cheia }) => <span aria-hidden="true" style={{ display: "inline-block", width: 11, height: 11, borderRadius: "50%", border: `2px solid ${S.tinta}`, background: cheia ? S.tinta : S.papel, verticalAlign: "middle", marginRight: 6, boxSizing: "border-box" }} />;

// ——— 3. leitura da norma ———
export function Norma({ n, voltar, rotuloVoltar }) {
  const [doc, setDoc] = useState(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let vivo = true;
    fetch(`/normas/${n.id}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((d) => { if (vivo) (Array.isArray(d?.paragrafos) ? setDoc(d) : setErro(true)); }).catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [n.id]);
  const riscado = doc?.paragrafos.some((p) => p.some((t) => typeof t !== "string"));
  return (
    <article style={{ maxWidth: 780, margin: "0 auto", display: "flex", flexDirection: "column", gap: 20, fontFamily: FONTE_UI, color: S.tinta }}>
      <button type="button" onClick={() => { window.location.hash = voltar; }} style={{ ...BOTAO, alignSelf: "flex-start" }}>{rotuloVoltar}</button>
      <header style={{ display: "flex", flexDirection: "column", gap: 10, borderBottom: `2px solid ${S.tinta}`, paddingBottom: 20 }}>
        <h1 style={{ margin: 0, fontWeight: 800, fontStretch: "68%", fontSize: "clamp(28px, 4vw, 42px)", lineHeight: 1.08 }}>{nomeNorma(n)}, de {dataExtenso(n.data)}</h1>
        <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.6, color: S.mudo }}>
          {doc && <>Texto obtido em {dataCurta(doc.obtido_em)} na página da norma: <a href={doc.fonte} target="_blank" rel="noreferrer" style={{ color: S.sonar }}>{NOME_FONTE[doc.portal]}</a>. </>}
          {riscado && "Trechos riscados foram revogados ou alterados, conforme a fonte. "}
          Esta reprodução serve à consulta e não substitui a publicação oficial. Para citar, confira a fonte:{" "}
          {fontesDe(n).map(([k, u], i) => <React.Fragment key={k}>{i > 0 && ", "}<a href={u} target="_blank" rel="noreferrer" style={{ color: S.sonar }}>{NOME_FONTE[k]}</a></React.Fragment>)}.
        </p>
      </header>
      {erro && <p role="alert" style={{ margin: 0, fontSize: 16 }}>Não foi possível abrir o texto na Sonda. Consulte a norma na fonte oficial, nos links acima.</p>}
      {!doc && !erro && <p role="status" style={{ margin: 0, color: S.mudo }}>Abrindo o texto…</p>}
      {doc && <div style={{ display: "flex", flexDirection: "column", gap: 12, fontSize: 17, lineHeight: 1.65, overflowWrap: "anywhere" }}>
        {doc.paragrafos.map((p, i) => <p key={i} style={{ margin: 0 }}>{p.map((t, j) => (typeof t === "string" ? t : <s key={j} style={{ color: S.mudo }}>{t.r}</s>))}</p>)}
      </div>}
    </article>
  );
}

const CSS_MARCOS = `
  .marcos-leitura { display: grid; grid-template-columns: minmax(260px, 380px) minmax(0, 1fr); gap: 12px 48px; align-items: start; }
  .marcos-periodo { display: grid; grid-template-columns: minmax(180px, 250px) minmax(0, 1fr); gap: 12px 40px; padding: 36px 0 4px; }
  .marcos-periodo-nome { position: sticky; top: 20px; align-self: start; display: flex; flex-direction: column; gap: 6px; }
  .marcos-trilho { display: flex; flex-direction: column; }
  .marco { display: grid; grid-template-columns: 128px minmax(0, 680px); gap: 8px 20px; padding-bottom: 36px; scroll-margin-top: 20px; position: relative; outline-offset: 8px; }
  .marco::before { content: ""; position: absolute; left: 5px; top: 22px; bottom: -4px; border-left: 1px solid ${S.hachura}; }
  .marco:last-child::before { bottom: 12px; }
  .marco-ano { display: flex; align-items: center; gap: 12px; align-self: start; height: 25px; font-weight: 800; font-stretch: 72%; font-size: 24px; line-height: 1; white-space: nowrap; }
  .marco-ementa { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
  .marco:focus { outline: none; }
  .marco:focus h3 { box-shadow: inset 0 -3px 0 ${S.sinal}; }
  @media (max-width: 820px) {
    .marcos-leitura, .marcos-periodo { grid-template-columns: minmax(0, 1fr); }
    .marcos-periodo-nome { position: static; }
    .marco { grid-template-columns: minmax(0, 1fr); padding-left: 0; }
    .marco > div { padding-left: 23px; }
  }
`;

export function MarcosLegais() {
  const p = new URLSearchParams((typeof window !== "undefined" ? window.location.hash : "").split("?")[1] || "");
  const n = NORMA[p.get("norma")], marco = marcos.some((m) => m.id === p.get("marco")) ? p.get("marco") : null;
  return (
    <>
      <style>{CSS_MARCOS}</style>
      {n?.texto ? <Norma n={n} voltar={`/marcos/cronologia${marco ? `?marco=${marco}` : ""}`} rotuloVoltar="Voltar à linha do tempo" /> : <Cronologia marcoInicial={marco} />}
    </>
  );
}

import React, { useEffect, useMemo, useRef, useState } from "react";
import { SondaAPI } from "./sonda_api_client";

/*
  SONDA — mesa de recorte (tela inicial) e fila de pedidos de base
  ================================================================
  A mesa parte de uma entidade (contratos, obras, agentes, municípios), aplica um
  recorte e mostra, para o que sobra: a frase-título, as cifras, as FAIXAS DE
  LIGAÇÃO (uma por base, com a cobertura do recorte pela chave indicada), a tabela
  ou o gráfico e as ressalvas. Toda a conta é feita na API (/api/recorte); a tela
  só lê.

  Faixa factual: barra em Sonar. Faixa "fora": a base está na Sonda, mas a mesa
  ainda não a lê. Faixa "ausente": tracejado em Sinal — nenhuma base fecha o elo,
  e o botão leva ao pedido correspondente na fila.

  A ficha de um registro abre numa gaveta, a partir da tabela, da busca do
  cabeçalho ou de outra ficha (evento `sonda:ficha`).
*/

// ——— formatos ———
const nf = (v, d = 0) => (v == null || Number.isNaN(Number(v)) ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
// reais em escala legível: mi acima de 1 milhão, mil acima de mil
const mi = (v) => {
  if (v == null) return "—";
  const a = Math.abs(v);
  if (a >= 1e6) return `R$ ${nf(v / 1e6, a >= 1e8 ? 0 : 1)} mi`;
  if (a >= 1e3) return `R$ ${nf(v / 1e3, a >= 1e5 ? 0 : 1)} mil`;
  return `R$ ${nf(v, 0)}`;
};
const fmtCifra = (c) => (c.formato === "reais" ? mi(c.valor) : c.formato === "pct" ? `${nf(c.valor, 1)}%` : nf(c.valor));
const msgErro = (e) => String(e?.message || e);
// regra da Sonda: listas, menus e seletores em ordem alfabética (rankings dizem o critério)
const alfa = (a, b) => String(a).localeCompare(String(b), "pt-BR", { sensitivity: "base", numeric: true });

// colunas: como formatar cada uma na tabela (as demais saem como texto)
const FMT_COL = {
  contratado: mi, liberado: mi, renda: mi, fsa_contratado: mi, fsa_liberado: mi, retorno_fsa: mi, retorno: mi, max_salas: nf,
  taxa_retorno: (v) => (v == null ? "—" : `${nf(v * 100, 1)}%`),
  publico: nf, n_incentivos: nf, n_contratos: nf, salas: nf, assentos: nf, populacao: nf, n_agentes: nf,
  razao: (v) => nf(v, 2), salas_100mil: (v) => nf(v, 2),
};
const NUMERICAS = new Set([...Object.keys(FMT_COL), "ano", "nivel"]);
const MONO = new Set(["cnpj", "cpb", "n_contrato"]);

// recortes de partida: o que a pesquisa costuma perguntar primeiro
export const PARTIDAS = {
  obras: { rot: "Obras brasileiras lançadas em sala", ent: "obras", f: {}, ordem: "publico", grupo: "ano", medida: "publico" },
  retorno: { rot: "Retorno do investimento por obra", ent: "obras", f: { fomento: "fsa", retorno: "com" }, ordem: "retorno_fsa", grupo: "porte", medida: "taxa_retorno" },
  ro: { rot: "Rondônia: salas, produtoras e contratos", ent: "municipios", f: { uf: "RO" }, ordem: "salas", grupo: "municipio", medida: "salas" },
  rj: { rot: "Produtoras fluminenses", ent: "agentes", f: { uf: "RJ" }, ordem: "n_contratos", grupo: "municipio", medida: "contratos" },
  livre: { rot: "Recorte livre", ent: "contratos", f: {}, ordem: "contratado", grupo: "ano", medida: "contratado" },
};
// filtros aceitos por entidade (os mesmos da API; /api/mesa os confirma)
const FILTROS_ENT = {
  contratos: ["uf", "anos", "chamada", "lig", "texto"], obras: ["uf", "anos", "tipo", "fomento", "retorno", "texto"],
  agentes: ["uf", "municipio", "nivel", "comfsa", "texto"], municipios: ["uf", "texto"],
};
const UFS = "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split(" ");
const NOME_ENT = { contratos: "Contratos", obras: "Obras", agentes: "Agentes", municipios: "Municípios" };
// rótulos dos filtros, para pô-los em ordem alfabética
const ROT_FILTRO = { uf: "UF", anos: "Ano", tipo: "Tipo de obra", fomento: "Fomento", retorno: "Retorno ao FSA (LAI)", chamada: "Chamada",
  lig: "Ligação com obra", nivel: "Nível na ANCINE", municipio: "Município", comfsa: "Só com contrato do FSA", texto: "Contém" };
const ROT_FOMENTO = { fsa: "com FSA", so: "só FSA", ambos: "FSA + incentivo fiscal", sem: "sem FSA" };
const ROT_GRUPO = { regime: "regime de fomento", ano: "ano", tipo: "tipo", uf: "UF", chamada: "chamada", obra: "ligação com obra", municipio: "município", nivel: "nível", fsa: "com ou sem FSA", porte: "FSA liberado × público" };

export function abrirFicha(entidade, id) {
  window.dispatchEvent(new CustomEvent("sonda:ficha", { detail: { entidade, id } }));
}

// parâmetro da rota atual (#/explorar?r=…)
function paramHash(nome) {
  const h = typeof window !== "undefined" ? window.location.hash : "";
  const i = h.indexOf("?");
  return i < 0 ? null : new URLSearchParams(h.slice(i + 1)).get(nome);
}

// ——— estilos da mesa (escopados em .sm; media queries não cabem em style inline) ———
export const CSS_MESA = `
.sm{--bg:#fff;--ink:#0b0d10;--mute:#5b6068;--line:#d9dce0;--panel:#f2f3f5;--sonar:#00796b;--sinal:#c42a1e;--sinal-mark:#ff3d2e;--fora:#8a909a;font-size:16px;line-height:1.5}
.sm *{min-width:0}
.sm .mono{font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:.88em}
.sm .partidas{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 24px}
.sm .partidas>span{align-self:center;color:var(--mute);margin-right:4px}
.sm .chip{border:1px solid var(--ink);background:var(--bg);color:var(--ink);min-height:44px;padding:6px 16px;cursor:pointer;border-radius:999px;font-weight:600;font-size:15px;font-family:inherit}
.sm .chip[aria-pressed=true]{background:var(--ink);color:var(--bg)}
.sm .mesa{display:grid;grid-template-columns:270px minmax(0,1fr);gap:32px;align-items:start}
.sm aside.filtros{position:sticky;top:12px;display:flex;flex-direction:column;gap:18px;padding:18px;background:var(--panel)}
.sm fieldset{border:0;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.sm legend{font-weight:700;font-size:15px;margin-bottom:6px;padding:0}
.sm .ent label{display:flex;gap:10px;align-items:center;min-height:40px;cursor:pointer}
.sm .ent small{color:var(--mute);margin-left:auto;font-variant-numeric:tabular-nums}
.sm label.campo{display:flex;flex-direction:column;gap:4px;font-size:14px;font-weight:600}
.sm .campo input,.sm .campo select,.sm .campo textarea{min-height:44px;border:1px solid var(--mute);background:var(--bg);color:var(--ink);padding:0 10px;border-radius:2px;font-weight:400;font-size:16px;font-family:inherit;width:100%}
.sm .campo textarea{padding:10px;min-height:92px;resize:vertical}
.sm .par{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.sm .check{display:flex;gap:10px;align-items:center;min-height:44px;font-size:14px;font-weight:600}
.sm .limpar{border:0;background:none;color:var(--sonar);text-decoration:underline;cursor:pointer;padding:6px 0;text-align:left;font-weight:600;font-size:15px;font-family:inherit;min-height:44px}
.sm h1{font-size:clamp(28px,3.2vw,42px);line-height:1.08;letter-spacing:-.015em;margin:0 0 8px;font-weight:800;text-wrap:balance}
.sm .cifras{display:flex;flex-wrap:wrap;gap:8px 32px;margin:14px 0 28px;padding:0;list-style:none}
.sm .cifras b{display:block;font-size:26px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.sm .cifras span{font-size:14px;color:var(--mute)}
.sm h3{font-size:19px;margin:0 0 4px}
.sm .sub{margin:0 0 14px;color:var(--mute);font-size:15px;max-width:72ch}
.sm .faixas{border-top:2px solid var(--ink);margin-bottom:32px}
.sm .faixa{display:grid;grid-template-columns:minmax(0,1.1fr) 130px minmax(0,1.6fr);gap:16px;align-items:center;padding:12px 0;border-bottom:1px solid var(--line)}
.sm .faixa .nome b{display:block}
.sm .faixa .nome small{color:var(--mute);font-size:13.5px}
.sm .chave{font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:13px;color:var(--mute)}
.sm .trilho{position:relative;height:30px;background:repeating-linear-gradient(0deg,transparent 0 14px,var(--line) 14px 16px,transparent 16px 30px)}
.sm .trilho i{position:absolute;left:0;top:6px;bottom:6px;background:var(--sonar);display:block}
.sm .trilho em{position:absolute;right:0;top:-1px;font-style:normal;font-weight:700;font-size:14px;background:var(--bg);padding:0 0 0 8px;line-height:32px;font-variant-numeric:tabular-nums}
.sm .faixa.fora .estado{color:var(--mute);font-size:14px;border-top:1px dotted var(--fora);padding-top:6px}
.sm .faixa.ausente .nome b{color:var(--sinal)}
.sm .estado-aus{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;font-size:14px;border-top:2px dashed var(--sinal-mark);padding-top:8px}
.sm .btn{min-height:44px;padding:0 16px;border:2px solid var(--ink);background:var(--bg);color:var(--ink);font-weight:700;cursor:pointer;border-radius:2px;font-size:15px;font-family:inherit;text-decoration:none;display:inline-flex;align-items:center}
.sm .btn.forte{background:var(--ink);color:var(--bg)}
.sm .btn.sinal{border-color:var(--sinal);color:var(--sinal);padding:0 12px}
.sm .btn:disabled{opacity:.5;cursor:wait}
.sm .barra{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:end;margin:0 0 12px}
.sm .seg{display:flex}
.sm .seg button{min-height:44px;padding:0 16px;border:2px solid var(--ink);background:var(--bg);color:var(--ink);font-weight:700;cursor:pointer;font-size:15px;font-family:inherit}
.sm .seg button+button{border-left:0}
.sm .seg button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
.sm .dir{margin-left:auto;display:flex;gap:10px;flex-wrap:wrap}
.sm .scroll{overflow-x:auto}
.sm table{border-collapse:collapse;width:100%;font-size:14.5px}
.sm th{text-align:left;font-weight:700;padding:9px 12px 9px 0;border-bottom:2px solid var(--ink);white-space:nowrap}
.sm th button{all:unset;cursor:pointer}
.sm th button:focus-visible{outline:3px solid var(--sinal-mark)}
.sm td{padding:9px 12px 9px 0;border-bottom:1px solid var(--line);vertical-align:top}
.sm td.n,.sm th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.sm tbody tr:hover{background:var(--panel)}
.sm .lk{border:0;background:none;padding:0;text-align:left;color:var(--ink);font-weight:600;cursor:pointer;font-size:inherit;font-family:inherit}
.sm .lk:hover{color:var(--sonar);text-decoration:underline}
.sm .sem{color:var(--sinal)}
.sm .pag{display:flex;gap:12px;align-items:center;margin-top:12px;font-size:14px;color:var(--mute)}
.sm .pag button{min-height:44px;padding:0 14px;border:1px solid var(--ink);background:var(--bg);color:var(--ink);cursor:pointer;font-family:inherit}
.sm .pag button:disabled{opacity:.35;cursor:default}
.sm .grafico{display:flex;flex-direction:column;gap:6px}
.sm .gl{display:grid;grid-template-columns:minmax(80px,220px) minmax(0,1fr) 130px;gap:12px;align-items:center;font-size:14px}
.sm .gl .b{height:20px;background:var(--sonar)}
.sm .gl .v{text-align:right;font-variant-numeric:tabular-nums;font-weight:600;white-space:nowrap}
.sm .gl .v small{color:var(--mute);font-weight:400}
.sm .gl .r{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sm details.ress{margin-top:28px;border-top:1px solid var(--line);padding-top:12px}
.sm details.ress summary{cursor:pointer;font-weight:700;min-height:44px;display:flex;align-items:center}
.sm details.ress li{margin:6px 0;font-size:14.5px;max-width:80ch}
.sm .vazio{padding:24px;background:var(--panel);color:var(--mute)}
.sm .ok{color:var(--sonar);font-weight:700}
.sm .erro{color:var(--sinal);font-weight:600}
.sm .carregando{opacity:.55;transition:opacity .15s}
.sm .cartao{border-top:2px solid var(--ink);padding:16px 0;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 24px}
.sm .cartao.realce{background:var(--panel);padding:16px}
.sm .cartao h3{font-size:20px}
.sm .meta{color:var(--mute);font-size:14px;margin:0 0 16px}
.sm .st{display:inline-block;font-size:13px;font-weight:700;padding:2px 10px;border-radius:999px;border:1px solid currentColor;white-space:nowrap}
.sm .form{display:grid;gap:12px;max-width:720px;background:var(--panel);padding:20px}
.sm dialog{border:2px solid var(--ink);max-width:min(680px,94vw);background:var(--bg);color:var(--ink);padding:22px}
.sm dialog pre{background:var(--panel);padding:12px;overflow:auto;font-size:13px;max-height:34vh}
.sm.busca{position:relative;flex:1 1 260px;max-width:420px;margin-left:auto;align-self:center;padding:8px 0}
.sm.busca input{width:100%;height:44px;border:1px solid #3a424d;background:#171b22;color:#eeeae2;padding:0 12px;border-radius:2px;font-size:16px;font-family:inherit}
.sm.busca input::placeholder{color:#a3a7ad}
.sm.busca .sug{position:absolute;z-index:20;left:0;right:0;top:54px;background:var(--bg);color:var(--ink);border:1px solid var(--line);box-shadow:0 8px 24px rgba(0,0,0,.18);max-height:60vh;overflow:auto}
.sm.busca .sug button{display:block;width:100%;text-align:left;border:0;background:none;padding:10px 12px;cursor:pointer;border-bottom:1px solid var(--line);font-family:inherit;font-size:15px;color:var(--ink)}
.sm.busca .sug button:hover,.sm.busca .sug button:focus{background:var(--panel)}
.sm.busca .sug small{color:var(--mute);display:block}
.sm.gaveta{position:fixed;inset:0;z-index:30}
.sm.gaveta .fundo{position:absolute;inset:0;background:rgba(14,17,22,.45);border:0;width:100%;cursor:pointer}
.sm.gaveta section{position:absolute;right:0;top:0;bottom:0;width:min(640px,100%);background:var(--bg);color:var(--ink);overflow:auto;padding:24px max(3vw,18px) 48px;box-shadow:-12px 0 32px rgba(0,0,0,.2)}
.sm.gaveta .fechar{float:right}
.sm.gaveta h2{font-size:28px;line-height:1.1;margin:8px 0 6px;letter-spacing:-.01em}
.sm dl.f{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;margin:0 0 20px;font-size:15px}
.sm dl.f dt{color:var(--mute)}
.sm dl.f dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
.sm .bloco{border-top:2px solid var(--ink);padding-top:12px;margin-top:22px}
.sm .bloco h3{font-size:17px}
.sm .linha{display:grid;grid-template-columns:22px minmax(0,1fr) auto;gap:10px;padding:8px 0;border-bottom:1px solid var(--line);font-size:15px;align-items:baseline}
.sm .linha .g{color:var(--sonar);font-weight:700}
.sm .linha.aus .g,.sm .linha.aus b{color:var(--sinal)}
.sm .linha.der .g,.sm .linha.fora .g{color:var(--mute)}
.sm .linha small{display:block;color:var(--mute);font-size:13.5px}
.sm .so-mob{display:none}
@media(max-width:900px){.sm .mesa{grid-template-columns:minmax(0,1fr)}.sm aside.filtros{position:static}
 .sm .so-mob{display:inline-flex;justify-content:space-between;width:100%}.sm aside.filtros.fechado>fieldset{display:none}}
@media(max-width:600px){
 .sm .faixa{grid-template-columns:minmax(0,1fr) auto;gap:6px 12px}.sm .faixa .trilho,.sm .faixa .estado-aus,.sm .faixa .estado{grid-column:1/-1}
 .sm .gl{grid-template-columns:minmax(0,1fr) 110px}.sm .gl .b{grid-column:1/-1;order:3}
 .sm table{font-size:13px}.sm .stack thead{display:none}.sm .stack tr{display:grid;padding-block:10px;border-bottom:1px solid var(--line)}
 .sm .stack td{display:flex;justify-content:space-between;gap:12px;border:0;padding:2px 0;text-align:right}.sm .stack td::before{content:attr(data-l);color:var(--mute);text-align:left}
 .sm .dir{margin-left:0}.sm.busca{max-width:none;margin-left:0}}
`;

// ============ campos de filtro ============
function Campo({ k, f, set, meta }) {
  const v = f[k] ?? "";
  const sel = (id, rot, ops, todas = "todas") => (
    <label className="campo">{rot}
      <select value={v} onChange={(e) => set(id, e.target.value)}>
        <option value="">{todas}</option>
        {[...ops].sort((a, b) => alfa(a[1], b[1])).map(([val, txt]) => <option key={val} value={val}>{txt}</option>)}
      </select>
    </label>
  );
  if (k === "uf") return sel("uf", "UF", UFS.map((u) => [u, u]));
  if (k === "anos") return (
    <div className="par">
      <label className="campo">Ano de<input inputMode="numeric" value={f.ano_de ?? ""} placeholder="1995" onChange={(e) => set("ano_de", e.target.value, true)} /></label>
      <label className="campo">até<input inputMode="numeric" value={f.ano_ate ?? ""} placeholder="2026" onChange={(e) => set("ano_ate", e.target.value, true)} /></label>
    </div>
  );
  if (k === "chamada") return sel("chamada", "Chamada", (meta?.chamadas || []).map((c) => [c, c]));
  if (k === "tipo") return sel("tipo", "Tipo de obra", (meta?.tipos || []).map((t) => [t, t.toLowerCase()]));
  if (k === "fomento") return sel("fomento", "Fomento", Object.entries(ROT_FOMENTO));
  if (k === "retorno") return sel("retorno", "Retorno ao FSA (LAI)", [["com", "com retorno informado"], ["sem", "sem retorno informado"]]);
  if (k === "lig") return sel("lig", "Ligação com obra", [["com", "ligados a uma obra"], ["sem", "sem obra"]]);
  if (k === "nivel") return sel("nivel", "Nível na ANCINE", ["1", "2", "3", "4", "5"].map((n) => [n, `nível ${n}`]));
  if (k === "municipio") return <label className="campo">Município<input value={v} placeholder="Niterói" onChange={(e) => set("municipio", e.target.value, true)} /></label>;
  if (k === "comfsa") return <label className="check"><input type="checkbox" checked={!!f.comfsa} onChange={(e) => set("comfsa", e.target.checked ? "1" : "")} /> Só com contrato do FSA</label>;
  if (k === "texto") return <label className="campo">Contém<input value={f.q ?? ""} placeholder="título, nome, CNPJ…" onChange={(e) => set("q", e.target.value, true)} /></label>;
  return null;
}

// ============ faixas de ligação ============
function Faixas({ faixas, ir }) {
  return (
    <div className="faixas">
      {[...faixas].sort((a, b) => alfa(a.base, b.base)).map((x) => {
        if (x.estado === "ausente") return (
          <div key={x.base} className="faixa ausente">
            <div className="nome"><b>{x.base}</b><small>{x.descricao}</small></div>
            <span className="chave">{x.chave}</span>
            <div className="estado-aus"><span>Nenhuma base fecha este elo.</span>
              <button type="button" className="btn sinal" onClick={() => ir(`pedidos?pedido=${x.pedido}`)}>Pedir esta base</button></div>
          </div>
        );
        if (x.estado === "fora") return (
          <div key={x.base} className="faixa fora">
            <div className="nome"><b>{x.base}</b><small>{x.descricao}</small></div>
            <span className="chave">{x.chave}</span>
            <div className="estado">Na Sonda, ainda fora da mesa</div>
          </div>
        );
        const p = x.pct || 0;
        return (
          <div key={x.base} className="faixa">
            <div className="nome"><b>{x.base}</b><small>{x.descricao}</small></div>
            <span className="chave">{x.chave}</span>
            <div className="trilho" role="img" aria-label={`${nf(p, 1)}% do recorte, ${nf(x.n)} registros`}>
              <i style={{ width: `${Math.max(p ? 1 : 0, p * 0.8)}%` }} />
              <em>{nf(p, p < 10 && p > 0 ? 1 : 0)}% · {nf(x.n)}</em>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ============ tabela e gráfico ============
function Tabela({ r, ordem, desc, aoOrdenar, aoPagina }) {
  if (!r.total) return <p className="vazio">Nenhum registro neste recorte. Afrouxe um filtro.</p>;
  const ini = (r.pagina - 1) * r.por_pagina;
  const colOrdem = r.colunas.find((c) => c.chave === ordem);
  return (
    <>
      <p className="meta" role="status" style={{ margin: "0 0 6px" }}>
        {colOrdem ? <>Ordem: {colOrdem.rotulo.toLowerCase()}, {NUMERICAS.has(ordem) ? (desc ? "do maior para o menor" : "do menor para o maior") : (desc ? "de Z a A" : "de A a Z")}.</> : <>Ordem: a da base de partida.</>} Clique no cabeçalho de uma coluna para mudar o critério.
      </p>
      <div className="scroll">
        <table className="stack">
          <thead><tr>{r.colunas.map((c) => (
            <th key={c.chave} scope="col" className={NUMERICAS.has(c.chave) ? "n" : ""} aria-sort={ordem === c.chave ? (desc ? "descending" : "ascending") : "none"}>
              <button type="button" onClick={() => aoOrdenar(c.chave)}>{c.rotulo}{ordem === c.chave ? (desc ? " ↓" : " ↑") : ""}</button>
            </th>))}</tr></thead>
          <tbody>{r.linhas.map((l) => (
            <tr key={l[r.id]}>{r.colunas.map((c, j) => {
              const v = l[c.chave];
              let cel;
              if (j === 0) cel = <button type="button" className="lk" onClick={() => abrirFicha(r.entidade, l[r.id])}>{v ?? "—"}</button>;
              else if (c.chave === "cpb" && r.entidade === "contratos") cel = v ? <span className="mono">{v}</span> : <span className="sem">sem obra</span>;
              else if (MONO.has(c.chave)) cel = <span className="mono">{v ?? "—"}</span>;
              else cel = FMT_COL[c.chave] ? FMT_COL[c.chave](v) : (v ?? "—");
              return <td key={c.chave} data-l={c.rotulo} className={NUMERICAS.has(c.chave) ? "n" : ""}>{cel}</td>;
            })}</tr>))}</tbody>
        </table>
      </div>
      <div className="pag">
        <button type="button" disabled={r.pagina <= 1} onClick={() => aoPagina(r.pagina - 1)}>Anterior</button>
        <span>{nf(ini + 1)}–{nf(Math.min(ini + r.por_pagina, r.total))} de {nf(r.total)}</span>
        <button type="button" disabled={r.pagina >= r.paginas} onClick={() => aoPagina(r.pagina + 1)}>Próxima</button>
      </div>
    </>
  );
}

function fmtMedida(m, v) {
  if (v == null) return "—";
  if (m === "razao") return nf(v, 2);
  if (m === "taxa_retorno") return `${nf(v * 100, 1)}%`;
  if (m === "retorno") return mi(v);
  if (["contratado", "liberado", "renda", "fsa"].includes(m)) return mi(v);
  return nf(v);
}

function Grafico({ g }) {
  if (!g.barras.length) return <p className="vazio">Nenhum registro neste recorte.</p>;
  const mx = Math.max(...g.barras.map((b) => b.valor || 0)) || 1;
  return (
    <>
      <p className="sub" style={{ marginTop: 4 }}>{g.rotulo} por {ROT_GRUPO[g.grupo] || g.grupo}{g.cortado ? " · os 30 maiores grupos" : ""}. Ordem: {g.ordem === "cronológica" || g.grupo === "ano" ? "cronológica" : `por ${g.rotulo.toLowerCase()}, do maior para o menor`}. Os números saem do mesmo recorte da tabela.</p>
      <div className="grafico" role="img" aria-label={`${g.rotulo} por ${ROT_GRUPO[g.grupo] || g.grupo}: ${g.barras.slice(0, 5).map((b) => `${b.grupo} ${fmtMedida(g.medida, b.valor)}`).join("; ")}`}>
        {g.barras.map((b) => (
          <div key={String(b.grupo)} className="gl">
            <span className="r" title={String(b.grupo)}>{String(b.grupo)}</span>
            <span className="b" style={{ width: `${Math.max(0.5, ((b.valor || 0) / mx) * 100)}%` }} />
            <span className="v">{fmtMedida(g.medida, b.valor)}<small> · n {nf(b.n)}</small></span>
          </div>
        ))}
      </div>
    </>
  );
}

// ============ salvar recorte ============
function SalvarRecorte({ r, params, aoFechar }) {
  const ref = useRef(null);
  const [nome, setNome] = useState(r.titulo);
  const [autor, setAutor] = useState("");
  const [estado, setEstado] = useState({});
  useEffect(() => { ref.current?.showModal?.(); }, []);
  const receita = { entidade: r.entidade, filtros: r.filtros, ordem: params.ordem || null, desc: params.desc !== false };
  const salvar = async (ev) => {
    ev.preventDefault();
    setEstado({ ocupado: true });
    try {
      const d = (await SondaAPI.salvarRecorte({ ...receita, nome: nome.trim(), autor: autor.trim() || null })).dados;
      const base = `${window.location.origin}${window.location.pathname}`;
      setEstado({ link: `${base}#/explorar?r=${d.id}` });
    } catch (e) { setEstado({ erro: msgErro(e) }); }
  };
  return (
    <dialog ref={ref} onClose={aoFechar} aria-labelledby="salvar-t">
      <h2 id="salvar-t" style={{ margin: "0 0 6px", fontSize: 22 }}>Salvar recorte</h2>
      <p className="sub">A Sonda guarda a receita do recorte, não o resultado: quem abrir o link refaz a mesma leitura e é avisado se a base tiver mudado.</p>
      <pre>{JSON.stringify({ ...receita, versao_base: `sha256:${(r.versao_base || "").slice(0, 16)}…`, registros: r.total }, null, 2)}</pre>
      {estado.link ? (
        <div style={{ display: "grid", gap: 10 }}>
          <p className="ok" role="status" style={{ margin: 0 }}>Recorte salvo.</p>
          <label className="campo">Link para refazer a leitura<input readOnly value={estado.link} onFocus={(e) => e.target.select()} /></label>
          <div style={{ display: "flex", gap: 10 }}>
            <button type="button" className="btn forte" onClick={() => navigator.clipboard?.writeText(estado.link)}>Copiar link</button>
            <button type="button" className="btn" onClick={() => ref.current?.close()}>Fechar</button>
          </div>
        </div>
      ) : (
        <form onSubmit={salvar} style={{ display: "grid", gap: 10 }}>
          <label className="campo">Nome do recorte<input value={nome} required maxLength={200} onChange={(e) => setNome(e.target.value)} /></label>
          <label className="campo">Assinado por (opcional)<input value={autor} maxLength={200} placeholder="Nome (instituição)" onChange={(e) => setAutor(e.target.value)} /></label>
          {estado.erro && <p className="erro" role="alert">Não foi possível salvar: {estado.erro}</p>}
          <div style={{ display: "flex", gap: 10 }}>
            <button className="btn forte" type="submit" disabled={estado.ocupado || !nome.trim()}>{estado.ocupado ? "Salvando…" : "Salvar"}</button>
            <button className="btn" type="button" onClick={() => ref.current?.close()}>Cancelar</button>
          </div>
        </form>
      )}
    </dialog>
  );
}

// ============ a mesa ============
function estadoDaPartida(k) {
  const p = PARTIDAS[k];
  return { partida: k, ent: p.ent, f: { ...p.f }, ordem: p.ordem, desc: true, pagina: 1, grupo: p.grupo, medida: p.medida };
}

export function Explorar({ ir }) {
  const [st, setSt] = useState(() => estadoDaPartida("obras"));
  const [vista, setVista] = useState("tabela");
  const [meta, setMeta] = useState(null);
  const [res, setRes] = useState(null);
  const [erro, setErro] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [msg, setMsg] = useState("");
  const [aviso, setAviso] = useState(null);
  const [salvar, setSalvar] = useState(false);
  // no telefone, os filtros começam recolhidos: o recorte aparece primeiro
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [debounced, setDebounced] = useState(st);
  const tRef = useRef(null);

  // opções e contagens (uma vez)
  useEffect(() => { SondaAPI.mesa().then((e) => setMeta(e?.dados || null)).catch(() => setMeta(null)); }, []);

  // recorte salvo no link (#/explorar?r=…): refaz a receita
  useEffect(() => {
    const rid = paramHash("r");
    if (!rid) return;
    SondaAPI.recorteSalvo(rid).then((e) => {
      const d = e?.dados;
      if (!d) return;
      const f = { ...(d.filtros || {}) };
      if (f.texto) { f.q = f.texto; delete f.texto; }
      if (f.comfsa) f.comfsa = "1";
      const novo = { partida: null, ent: d.entidade, f, ordem: d.ordem, desc: d.desc !== false, pagina: 1, grupo: null, medida: null };
      setSt(novo); setDebounced(novo);
      setAviso(`Recorte salvo “${d.nome}”${d.autor ? `, por ${d.autor}` : ""}. ${(e.avisos || []).join(" ")}`);
    }).catch((e) => setAviso(`Não foi possível abrir o recorte salvo: ${msgErro(e)}`));
  }, []);

  // texto digitado espera 300 ms; o resto vale na hora
  const mudar = (novo, atrasar = false) => {
    setSt(novo);
    clearTimeout(tRef.current);
    if (atrasar) tRef.current = setTimeout(() => setDebounced(novo), 300);
    else setDebounced(novo);
  };
  const setFiltro = (k, v, atrasar) => mudar({ ...st, partida: null, pagina: 1, f: { ...st.f, [k]: v } }, atrasar);

  const params = useMemo(() => ({
    entidade: debounced.ent, ...debounced.f, ordem: debounced.ordem || undefined, desc: debounced.desc ? undefined : "false",
    pagina: debounced.pagina > 1 ? debounced.pagina : undefined, grupo: debounced.grupo || undefined, medida: debounced.medida || undefined,
  }), [debounced]);

  useEffect(() => {
    let vivo = true;
    setCarregando(true); setErro(null);
    SondaAPI.recorte(params)
      .then((e) => { if (vivo) setRes(e?.dados || null); })
      .catch((e) => { if (vivo) setErro(msgErro(e)); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [params]);

  const ents = meta?.entidades;
  const filtrosEnt = ents?.[st.ent]?.filtros || FILTROS_ENT[st.ent];
  const nfil = Object.values(st.f).filter((v) => v !== "" && v != null && v !== false).length;

  const copiarCSV = async () => {
    setMsg("");
    try {
      const txt = await SondaAPI.recorteCSV({ ...params, pagina: undefined, grupo: undefined, medida: undefined });
      await navigator.clipboard.writeText(txt);
      setMsg(`CSV com ${nf(res.total)} linhas copiado, com a linha de fonte ao final.`);
    } catch (e) { setMsg(`Não foi possível copiar: ${msgErro(e)}`); }
  };

  return (
    <div className="sm">
      {aviso && <p role="status" className="sub" style={{ background: "var(--panel)", padding: "10px 14px", borderLeft: "4px solid var(--sonar)", maxWidth: "none" }}>{aviso}</p>}
      <div className="mesa">
        <aside className={`filtros${filtrosAbertos ? "" : " fechado"}`} aria-label="Montar o recorte">
          <button type="button" className="btn so-mob" aria-expanded={filtrosAbertos} onClick={() => setFiltrosAbertos(!filtrosAbertos)}>
            <span>{filtrosAbertos ? "Esconder filtros" : "Mudar o recorte"}</span>
            <span>{ents?.[st.ent]?.nome}{nfil ? ` · ${nfil} ${nfil > 1 ? "filtros" : "filtro"}` : ""}</span>
          </button>
          <fieldset className="ent">
            <legend>O que você quer ler</legend>
            {["contratos", "obras", "agentes", "municipios"].sort((a, b) => alfa(ents?.[a]?.nome || NOME_ENT[a], ents?.[b]?.nome || NOME_ENT[b])).map((k) => (
              <label key={k}>
                <input type="radio" name="ent" value={k} checked={st.ent === k}
                  onChange={() => mudar({ partida: null, ent: k, f: {}, ordem: null, desc: true, pagina: 1, grupo: null, medida: null })} />
                {ents?.[k]?.nome || NOME_ENT[k]}
                <small>{ents ? nf(ents[k].n) : ""}</small>
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Recorte</legend>
            <div style={{ display: "grid", gap: 12 }}>
              {[...filtrosEnt].sort((a, b) => alfa(ROT_FILTRO[a] || a, ROT_FILTRO[b] || b)).map((k) => <Campo key={k} k={k} f={st.f} set={setFiltro} meta={meta} />)}
            </div>
            {nfil > 0 && <button type="button" className="limpar" onClick={() => mudar({ ...st, partida: null, f: {}, pagina: 1 })}>Limpar {nfil} {nfil > 1 ? "filtros" : "filtro"}</button>}
          </fieldset>
        </aside>

        <div className={carregando ? "carregando" : ""} aria-busy={carregando}>
          {erro && <p role="alert" className="erro">Não foi possível ler o recorte: {erro}</p>}
          {!res && !erro && <p role="status" className="sub">Lendo as bases…</p>}
          {res && (
            <>
              <h1>{res.titulo}</h1>
              <p className="sub">Base de partida: {res.base}.</p>
              <ul className="cifras">{res.cifras.map((c) => <li key={c.rotulo}><b>{fmtCifra(c)}</b><span>{c.rotulo}</span></li>)}</ul>
              <h3>Onde este recorte se liga</h3>
              <p className="sub">Cada faixa é uma base. A barra mostra quantos registros do recorte encontram par nela, pela chave indicada. Faixa tracejada em vermelho: nenhuma base da Sonda fecha o elo.</p>
              <Faixas faixas={res.faixas} ir={ir} />

              <div className="barra">
                <div className="seg" role="group" aria-label="Forma de leitura">
                  <button type="button" aria-pressed={vista === "tabela"} onClick={() => setVista("tabela")}>Tabela</button>
                  <button type="button" aria-pressed={vista === "grafico"} onClick={() => setVista("grafico")}>Gráfico</button>
                </div>
                {vista === "grafico" && (
                  <>
                    <label className="campo">Agrupar por
                      <select value={res.grafico.grupo} onChange={(e) => mudar({ ...st, grupo: e.target.value })}>
                        {[...res.grafico.grupos].sort((a, b) => alfa(ROT_GRUPO[a] || a, ROT_GRUPO[b] || b)).map((g) => <option key={g} value={g}>{ROT_GRUPO[g] || g}</option>)}
                      </select>
                    </label>
                    <label className="campo">Medida
                      <select value={res.grafico.medida} onChange={(e) => mudar({ ...st, medida: e.target.value })}>
                        {Object.entries(res.grafico.medidas).sort((a, b) => alfa(a[1], b[1])).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </label>
                  </>
                )}
                <div className="dir">
                  <button type="button" className="btn" onClick={copiarCSV}>Copiar CSV</button>
                  <a className="btn" href={SondaAPI.urlRecorteCSV({ ...params, pagina: undefined, grupo: undefined, medida: undefined })} download>Baixar CSV</a>
                  <button type="button" className="btn forte" onClick={() => setSalvar(true)}>Salvar recorte</button>
                </div>
              </div>
              <p role="status" className="ok" style={{ minHeight: 24, margin: "0 0 8px" }}>{msg}</p>
              {vista === "tabela"
                ? <Tabela r={res} ordem={st.ordem} desc={st.desc}
                    aoOrdenar={(k) => mudar({ ...st, ordem: k, desc: st.ordem === k ? !st.desc : true, pagina: 1 })}
                    aoPagina={(p) => mudar({ ...st, pagina: p })} />
                : <Grafico g={res.grafico} />}
              <details className="ress">
                <summary>Ressalvas deste recorte ({res.ressalvas.length})</summary>
                <ul>{[...res.ressalvas].sort(alfa).map((t) => <li key={t}>{t}</li>)}</ul>
                <p className="meta">Base de pesquisa FSA, versão <span className="mono">sha256 {(res.versao_base || "").slice(0, 16)}</span>.</p>
              </details>
              {salvar && <SalvarRecorte r={res} params={params} aoFechar={() => setSalvar(false)} />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ============ ficha (gaveta) ============
function Linha({ cls = "", g = "●", titulo, sub, valor }) {
  return <div className={`linha ${cls}`}><span className="g" aria-hidden="true">{g}</span><span><b>{titulo}</b>{sub && <small>{sub}</small>}</span><span>{valor}</span></div>;
}
const Lk = ({ r }) => <button type="button" className="lk" onClick={() => abrirFicha(r.entidade, r.id)}>{r.rotulo}</button>;

function Elos({ elos, ir, fechar }) {
  return elos.map((e) => (
    <Linha key={e.rotulo} cls={e.estado === "ausente" ? "aus" : "fora"} g={e.estado === "ausente" ? "┄" : "◌"} titulo={e.rotulo} sub={e.descricao}
      valor={e.pedido ? <button type="button" className="btn sinal" onClick={() => { fechar(); ir(`pedidos?pedido=${e.pedido}`); }}>Pedir</button> : null} />
  ));
}

const ROTULO_METODO = {
  num_contrato: "número do contrato", num_contrato_lai: "número do contrato (LAI)", titulo_cnpj: "título e produtora",
};

function CorpoFicha({ d, ir, fechar }) {
  const r = d.registro, L = d.ligacoes;
  if (d.entidade === "obras") {
    const rt = d.retorno;
    return (<>
      <p className="meta">Obra · <span className="mono">{r.cpb}</span></p>
      <h2 id="ficha-t">{r.titulo}</h2>
      <p className="meta">{(r.tipo || "").toLowerCase()} · lançada em {r.ano ?? "—"} · distribuidora {r.distribuidora || "—"}{r.n_distribuidoras > 1 ? ` (e mais ${r.n_distribuidoras - 1})` : ""}</p>
      <dl className="f"><dt>Público em sala</dt><dd>{nf(r.publico)}</dd><dt>Renda bruta</dt><dd>{mi(r.renda)}</dd>
        <dt>FSA contratado</dt><dd>{mi(r.fsa_contratado)}</dd><dt>FSA liberado</dt><dd>{mi(r.fsa_liberado)}</dd>
        <dt>Registros de incentivo fiscal</dt><dd>{nf(r.n_incentivos)}</dd>
        {r.direcao && <><dt>Direção</dt><dd>{r.direcao}</dd></>}
        {r.produtora && <><dt>Produtora majoritária</dt><dd>{r.produtora}</dd></>}
        {r.max_salas != null && <><dt>Máximo de salas</dt><dd>{nf(r.max_salas)}</dd></>}
        {r.sessoes != null && <><dt>Sessões, 2018 a 2026</dt><dd>{nf(r.sessoes)}</dd></>}
        {r.dias_exibicao != null && <><dt>Dias em exibição, 2018 a 2026</dt><dd>{nf(r.dias_exibicao)}</dd></>}</dl>
      {r.medidas_publico?.length > 0 && <div className="bloco"><h3>Público segundo cada fonte</h3>
        {r.medidas_publico.map((m) => <Linha key={m.fonte} titulo={m.fonte} sub={`${m.sessoes != null ? "primeira exibição registrada" : "lançamento"}: ${m.ano ?? "—"}${m.renda != null ? ` · renda ${mi(m.renda)}` : ""}`} valor={`${nf(m.publico)} esp.`} />)}
        <p className="meta">As fontes têm janelas e critérios próprios. A Sonda não soma nem corrige uma pela outra. O público em sala exibido acima vem de: {r.fonte_publico}.</p>
      </div>}
      <div className="bloco"><h3>O investimento retornou?</h3>
        <Linha titulo="Investimento do FSA" sub={`${L.contratos.length} contrato(s), valor liberado`} valor={mi(rt.investimento_liberado)} />
        <Linha titulo="Devolvido ao FSA, 2016 a 2025" sub="ANCINE, LAI 01481.000708/2026-13; só retornos positivos" valor={rt.devolvido_ao_fsa == null ? "não consta" : mi(rt.devolvido_ao_fsa)} />
        {rt.taxa_retorno != null && <Linha cls="der" g="◇" titulo="Devolvido ÷ investimento do FSA" sub="derivado; valor liberado" valor={`${nf(rt.taxa_retorno * 100, 1)}%`} />}
        <Linha titulo="Renda bruta de bilheteria" sub="ANCINE; inclui a parte do exibidor e da distribuidora" valor={mi(rt.renda_bruta)} />
        <Linha cls="der" g="◇" titulo="Renda bruta ÷ FSA" sub="derivado; mede mercado, não reembolso" valor={rt.razao_renda_fsa == null ? "—" : nf(rt.razao_renda_fsa, 2)} />
        <Elos elos={d.elos} ir={ir} fechar={fechar} />
        <Linha titulo="Contexto: retorno de investimentos do FSA, todas as obras" sub={`relatórios de gestão · ${rt.contexto_anual.map((x) => `${x.ano}: ${mi(x.valor)}`).join(" · ")}`} />
      </div>
      <div className="bloco"><h3>Contratos do FSA ligados ({L.contratos.length})</h3>
        {L.contratos.length ? L.contratos.map((c) => <Linha key={c.id} titulo={<Lk r={c} />} sub={`${c.n_contrato || "sem número"} · ${c.chamada} · ${c.proponente} · ${c.ano} · ligação por ${ROTULO_METODO[c.metodo] || c.metodo} (${nf(c.score, 2)})${c.retorno != null ? ` · retorno ao FSA ${mi(c.retorno)}` : ""}`} valor={mi(c.contratado)} />)
          : <p className="meta">Nenhum contrato do FSA ligado com confiança ≥ 0,95.</p>}
      </div>
    </>);
  }
  if (d.entidade === "contratos") return (<>
    <p className="meta">Contrato do FSA · <span className="mono">{r.n_contrato || "sem número"}</span></p>
    <h2 id="ficha-t">{r.titulo}</h2>
    <p className="meta">{r.chamada} · {r.ano}</p>
    <dl className="f"><dt>Contratado</dt><dd>{mi(r.contratado)}</dd><dt>Liberado</dt><dd>{mi(r.liberado)}</dd>
      <dt>Retorno ao FSA, 2016 a 2025</dt><dd>{r.retorno == null ? "não consta" : mi(r.retorno)}</dd>
      {r.taxa_retorno != null && <><dt>Retorno ÷ liberado</dt><dd>{nf(r.taxa_retorno * 100, 1)}%</dd></>}
      {r.programadora && <><dt>Distribuidora ou programadora</dt><dd>{r.programadora}</dd></>}
      <dt>Proponente</dt><dd>{r.proponente}</dd><dt>CNPJ</dt><dd className="mono">{r.cnpj}</dd><dt>Sede</dt><dd>{r.municipio || "—"} / {r.uf || "—"}</dd></dl>
    <div className="bloco"><h3>Ligações</h3>
      {L.obra && <Linha titulo={<Lk r={L.obra} />} sub={<>obra pelo CPB <span className="mono">{r.cpb}</span>, por {ROTULO_METODO[r.metodo] || r.metodo}</>} valor={`${nf(L.obra.publico)} esp.`} />}
      {L.agente ? <Linha titulo={<Lk r={L.agente} />} sub="produtora pelo CNPJ, cadastro OCA" valor={`nível ${L.agente.nivel ?? "—"}`} />
        : <Linha cls="aus" g="┄" titulo="Proponente fora do cadastro OCA" valor={<span className="mono">{r.cnpj}</span>} />}
      <Elos elos={d.elos} ir={ir} fechar={fechar} />
    </div>
  </>);
  if (d.entidade === "agentes") return (<>
    <p className="meta">Agente · <span className="mono">{r.cnpj}</span></p>
    <h2 id="ficha-t">{r.razao}</h2>
    <p className="meta">{r.municipio} / {r.uf} · nível {r.nivel ?? "—"} na ANCINE</p>
    <dl className="f"><dt>Contratos do FSA</dt><dd>{nf(L.contratos.length)}</dd><dt>FSA contratado</dt><dd>{mi(r.fsa_contratado)}</dd>
      <dt>Obras lançadas em sala</dt><dd>{nf(L.obras.length)}</dd><dt>Salas no município</dt><dd>{L.municipio ? nf(L.municipio.salas) : "nenhuma"}</dd></dl>
    <div className="bloco"><h3>Obras ligadas ({L.obras.length})</h3>
      {L.obras.length ? L.obras.map((o) => <Linha key={o.id} titulo={<Lk r={o} />} sub={`${o.ano ?? "—"} · ${nf(o.publico)} espectadores`} valor={mi(o.renda)} />)
        : <p className="meta">Nenhuma obra lançada em sala ligada aos contratos deste agente.</p>}</div>
    <div className="bloco"><h3>Contratos ({L.contratos.length})</h3>
      {L.contratos.length ? L.contratos.slice(0, 40).map((c) => <Linha key={c.id} titulo={<Lk r={c} />} sub={`${c.chamada} · ${c.ano}`} valor={mi(c.contratado)} />)
        : <p className="meta">Nenhum contrato do FSA como proponente.</p>}
      {L.contratos.length > 40 && <p className="meta">E mais {L.contratos.length - 40}.</p>}</div>
    {L.municipio && <div className="bloco"><h3>Município da sede</h3><Linha titulo={<Lk r={L.municipio} />} valor={`${nf(L.municipio.salas)} salas`} /></div>}
    <div className="bloco"><h3>Outras bases</h3><Elos elos={d.elos} ir={ir} fechar={fechar} /></div>
  </>);
  return (<>
    <p className="meta">Município</p>
    <h2 id="ficha-t">{r.municipio} / {r.uf}</h2>
    <dl className="f"><dt>Salas</dt><dd>{nf(r.salas)}</dd><dt>Assentos</dt><dd>{nf(r.assentos)}</dd><dt>População</dt><dd>{nf(r.populacao)}</dd>
      <dt>Salas por 100 mil hab.</dt><dd>{nf(r.salas_100mil, 2)}</dd><dt>Contratos do FSA na sede</dt><dd>{nf(r.n_contratos)}</dd></dl>
    <div className="bloco"><h3>Público e preço</h3><Elos elos={d.elos} ir={ir} fechar={fechar} /></div>
    <div className="bloco"><h3>Produtoras com sede aqui ({L.agentes.length})</h3>
      {L.agentes.length ? L.agentes.slice(0, 40).map((a) => <Linha key={a.id} titulo={<Lk r={a} />} sub={`nível ${a.nivel ?? "—"}`} valor={a.n_contratos ? `${nf(a.n_contratos)} contr.` : ""} />)
        : <p className="meta">Nenhuma produtora do cadastro OCA com sede neste município.</p>}
      {L.agentes.length > 40 && <p className="meta">E mais {L.agentes.length - 40}.</p>}</div>
  </>);
}

export function Gaveta({ ir }) {
  const [alvo, setAlvo] = useState(null);
  const [env, setEnv] = useState(null);
  const [erro, setErro] = useState(null);
  const fecharRef = useRef(null);
  useEffect(() => {
    const abrir = (e) => setAlvo(e.detail);
    const esc = (e) => { if (e.key === "Escape") setAlvo(null); };
    window.addEventListener("sonda:ficha", abrir);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("sonda:ficha", abrir); window.removeEventListener("keydown", esc); };
  }, []);
  useEffect(() => {
    if (!alvo) return;
    let vivo = true;
    setEnv(null); setErro(null);
    SondaAPI.ficha(alvo.entidade, alvo.id).then((e) => vivo && setEnv(e)).catch((e) => vivo && setErro(msgErro(e)));
    fecharRef.current?.focus();
    return () => { vivo = false; };
  }, [alvo]);
  if (!alvo) return null;
  const fechar = () => setAlvo(null);
  return (
    <div className="sm gaveta">
      <button type="button" className="fundo" aria-label="Fechar a ficha" onClick={fechar} />
      <section role="dialog" aria-modal="true" aria-labelledby="ficha-t">
        <button ref={fecharRef} type="button" className="btn fechar" onClick={fechar}>Fechar</button>
        {erro && <p role="alert" className="erro">Não foi possível abrir a ficha: {erro}</p>}
        {!env && !erro && <p role="status" className="meta">Abrindo a ficha…</p>}
        {env?.dados && <CorpoFicha d={env.dados} ir={ir} fechar={fechar} />}
      </section>
    </div>
  );
}

// ============ busca do cabeçalho ============
export function BuscaGlobal() {
  const [q, setQ] = useState("");
  const [res, setRes] = useState(null);
  const [aberta, setAberta] = useState(false);
  const caixa = useRef(null);
  useEffect(() => {
    if (q.trim().length < 3) { setRes(null); return undefined; }
    let vivo = true;
    const t = setTimeout(() => {
      SondaAPI.busca(q).then((e) => vivo && setRes(e?.dados || [])).catch(() => vivo && setRes([]));
    }, 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [q]);
  useEffect(() => {
    const fora = (e) => { if (caixa.current && !caixa.current.contains(e.target)) setAberta(false); };
    const fechar = () => setAberta(false);
    document.addEventListener("click", fora);
    window.addEventListener("hashchange", fechar);
    return () => { document.removeEventListener("click", fora); window.removeEventListener("hashchange", fechar); };
  }, []);
  const UM = { obras: "obra", agentes: "agente", contratos: "contrato", municipios: "município" };
  return (
    <div className="sm busca" ref={caixa} role="search">
      <input type="search" aria-label="Buscar obra, produtora, CNPJ, CPB ou município" placeholder="Buscar obra, produtora, CNPJ, CPB, município…"
        value={q} onChange={(e) => { setQ(e.target.value); setAberta(true); }} onFocus={() => setAberta(true)} />
      {aberta && res && (
        <div className="sug">
          {res.length ? res.map((r) => (
            <button key={`${r.entidade}-${r.id}`} type="button" onClick={() => { setAberta(false); abrirFicha(r.entidade, r.id); }}>
              {r.rotulo}<small>{UM[r.entidade]}{r.ano ? ` · ${r.ano}` : ""}{r.uf ? ` · ${r.uf}` : ""}</small>
            </button>
          )) : <p style={{ padding: 12, margin: 0 }}>Nada encontrado nas bases da mesa.</p>}
        </div>
      )}
    </div>
  );
}

// ============ pedidos de base ============
const COR_ESTADO = { recebido: "var(--mute)", "em avaliação": "var(--sonar)", "em ingestão": "var(--ink)", disponível: "var(--sonar)" };
const CHAVE_APOIOS = "sonda-apoios";
const apoiados = () => { try { return JSON.parse(localStorage.getItem(CHAVE_APOIOS)) || []; } catch { return []; } };

export function Pedidos() {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState(null);
  const VAZIO = { tipo: "pedido", pergunta: "", entidade: "", chave: "", fonte: "", autor: "", contato: "" };
  const [form, setForm] = useState(VAZIO);
  const [envio, setEnvio] = useState({});
  const [meus, setMeus] = useState(apoiados);
  const realce = paramHash("pedido");
  const carregar = () => SondaAPI.pedidos().then((e) => setLista(e?.dados || [])).catch((e) => setErro(msgErro(e)));
  useEffect(() => { carregar(); }, []);
  useEffect(() => {
    if (realce && lista) document.getElementById(`pedido-${realce}`)?.scrollIntoView?.({ block: "center" });
  }, [realce, lista]);

  const apoiar = async (id) => {
    try {
      const novo = (await SondaAPI.apoiar(id)).dados;
      setLista((L) => L.map((p) => (p.id === id ? novo : p)));
      const m = [...meus, id];
      setMeus(m);
      try { localStorage.setItem(CHAVE_APOIOS, JSON.stringify(m)); } catch { /* navegador sem armazenamento */ }
    } catch (e) { setErro(`Não foi possível registrar o apoio: ${msgErro(e)}`); }
  };
  const enviar = async (ev) => {
    ev.preventDefault();
    setEnvio({ ocupado: true });
    try {
      const novo = (await SondaAPI.pedir(form)).dados;
      setLista((L) => [novo, ...(L || [])]);
      setForm({ ...VAZIO, tipo: form.tipo });
      setEnvio({ ok: form.tipo === "oferta" ? "Base registrada. A equipe da Sonda entrará em contato." : "Pedido registrado na fila." });
    } catch (e) { setEnvio({ erro: msgErro(e) }); }
  };
  const campo = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });

  return (
    <div className="sm">
      <h1>Pedidos e compartilhamento de bases</h1>
      <p className="sub">Este é o espaço em que pesquisadoras e pesquisadores solicitam bases de dados que ainda não estão na Sonda, e em que podem compartilhar as bases que já reuniram. Os pedidos formam uma fila pública: quem tem a mesma necessidade apoia o pedido, e a equipe da Sonda ordena a coleta, o tratamento e a publicação pela demanda. As bases compartilhadas passam pela mesma curadoria (documentação, chaves de ligação, ressalvas) antes de serem abertas a todos.</p>
      {erro && <p role="alert" className="erro">{erro}</p>}
      {!lista && !erro && <p role="status" className="sub">Lendo a fila…</p>}
      {lista && lista.length > 0 && <p className="meta" style={{ margin: "4px 0 0" }}>Ordem da fila: número de apoios, do maior para o menor; em caso de empate, o pedido mais antigo primeiro.</p>}
      <div style={{ margin: "8px 0 32px" }}>
        {(lista || []).map((p) => (
          <div key={p.id} id={`pedido-${p.id}`} className={`cartao${realce === p.id ? " realce" : ""}`}>
            <div>
              <h3>{p.tipo === "oferta" && <span className="st" style={{ marginRight: 8, color: "var(--sonar)" }}>base compartilhada</span>}{p.titulo}</h3>
              {p.pergunta !== p.titulo && <p style={{ margin: "2px 0 6px" }}>{p.pergunta}</p>}
              <p className="meta" style={{ margin: 0 }}>Entidade: {p.entidade}{p.chave && <> · chave: <span className="mono">{p.chave}</span></>}{p.fonte ? ` · fonte sugerida: ${p.fonte}` : ""} · {p.tipo === "oferta" ? "compartilhada por" : "pedido por"} {p.autor}</p>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end" }}>
              <span className="st" style={{ color: COR_ESTADO[p.estado] }}>{p.estado}</span>
              <button type="button" className={`btn${realce === p.id && !meus.includes(p.id) ? " forte" : ""}`} disabled={meus.includes(p.id)} onClick={() => apoiar(p.id)}>
                {meus.includes(p.id) ? `Apoiado · ${p.apoios}` : `Apoiar · ${p.apoios}`}
              </button>
            </div>
          </div>
        ))}
      </div>
      <form className="form" onSubmit={enviar}>
        <h3 style={{ margin: 0 }}>{form.tipo === "oferta" ? "Compartilhar uma base" : "Pedir uma base"}</h3>
        <div role="radiogroup" aria-label="O que você quer fazer" style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          <label className="check"><input type="radio" name="tipo" checked={form.tipo === "oferta"} onChange={() => setForm({ ...form, tipo: "oferta" })} /> Compartilhar uma base que tenho</label>
          <label className="check"><input type="radio" name="tipo" checked={form.tipo === "pedido"} onChange={() => setForm({ ...form, tipo: "pedido" })} /> Pedir uma base que falta</label>
        </div>
        <label className="campo">{form.tipo === "oferta" ? "O que a base contém e que perguntas ela permite responder" : "Pergunta de pesquisa"}<textarea required minLength={10} maxLength={2000} {...campo("pergunta")} /></label>
        <div className="par">
          <label className="campo">Entidade<input required placeholder="obra, sala, agente…" {...campo("entidade")} /></label>
          <label className="campo">Chave de ligação esperada<input placeholder="CPB, CNPJ…" {...campo("chave")} /></label>
        </div>
        <label className="campo">{form.tipo === "oferta" ? "Origem dos dados e formato (CSV, planilha, PDF…)" : "Fonte sugerida (se souber)"}<input {...campo("fonte")} /></label>
        <div className="par">
          <label className="campo">Nome (aparece na fila)<input required {...campo("autor")} /></label>
          <label className="campo">Instituição e e-mail (não aparece)<input required {...campo("contato")} /></label>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn forte" type="submit" disabled={envio.ocupado}>{envio.ocupado ? "Registrando…" : form.tipo === "oferta" ? "Oferecer a base" : "Registrar pedido"}</button>
          <span role="status" className={envio.erro ? "erro" : "ok"}>{envio.ok || (envio.erro && `Não foi possível registrar: ${envio.erro}`)}</span>
        </div>
      </form>
    </div>
  );
}

import React, { useEffect, useState } from "react";
import { SondaAPI } from "./sonda_api_client";

/*
  SONDA — página inicial
  ======================
  Apresenta o Observatório, a ideia de dados agregados e os usos da ferramenta,
  e encaminha para a mesa de recorte ("Comece a explorar"). As contagens vêm de
  /api/mesa; se a API não responder, a página segue legível sem elas.
*/

const S = { tinta: "#0B0D10", papel: "#FFFFFF", painel: "#F2F3F5", linha: "#D9DCE0", mudo: "#5B6068", sinal: "#FF3D2E", sonar: "#00796B" };
const FONTE_UI = "'Archivo Variable','Archivo',sans-serif";
const FONTE_NUM = "'IBM Plex Mono',monospace";
const nf = (v) => Number(v).toLocaleString("pt-BR");
// regra da Sonda: listas em ordem alfabética
const alfa = (a, b) => String(a).localeCompare(String(b), "pt-BR", { sensitivity: "base" });

const USOS = [
  { destino: "explorar/mesa", titulo: "Explorar", texto: "Monte recortes sobre contratos do FSA, obras, agentes e municípios, veja quanto de cada recorte encontra correspondência nas demais bases e baixe o resultado com a citação da versão usada." },
  { destino: "pesquisas/retorno", titulo: "Pesquisas", texto: "Análises prontas sobre investimento e público, desempenho das obras, receitas do fundo, distribuição territorial e retorno ao FSA por obra, cada uma com as suas ressalvas metodológicas." },
  { destino: "cruzar/series", titulo: "Cruzar bases", texto: "Séries anuais de bases diferentes alinhadas pelo ano (receita bruta do FSA, retorno, contratos, público em salas) e a razão entre elas, ano a ano." },
  { destino: "pedidos/fila", titulo: "Pedidos e compartilhamento", texto: "Solicite bases que ainda não estão na Sonda ou compartilhe as que você já reuniu; a fila é pública e orienta o trabalho de curadoria." },
];

const BASES = [
  ["Contratos do Fundo Setorial do Audiovisual", "ANCINE, dados abertos (conj. 22)"],
  ["Bilheteria das obras brasileiras lançadas em sala", "ANCINE, dados abertos (conj. 28)"],
  ["Receitas do FSA por fonte", "Relatórios de Gestão do FSA, 2019–2024"],
  ["Retorno ao FSA por contrato de investimento, 2016–2025", "ANCINE, resposta a pedido de LAI"],
  ["Incentivo fiscal, salas e circulação das obras", "base RIDAB"],
];

export function Inicio({ ir }) {
  const [cont, setCont] = useState(null);
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => SondaAPI.mesa()).then((e) => vivo && setCont(e?.dados?.entidades || null)).catch(() => {});
    return () => { vivo = false; };
  }, []);
  const p = { margin: 0, fontSize: 17.5, lineHeight: 1.65, maxWidth: 780 };
  const h2 = { margin: "0 0 10px", fontSize: 24, fontWeight: 700, lineHeight: 1.25 };
  const cifras = cont ? [["contratos", "contratos do FSA"], ["obras", "obras"], ["agentes", "agentes"], ["municipios", "municípios"]].filter(([k]) => cont[k]?.n) : [];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 44, fontFamily: FONTE_UI, paddingBottom: 16 }}>
      <section style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 900 }}>
        <span style={{ fontSize: 14, fontWeight: 600, letterSpacing: ".06em", textTransform: "uppercase", color: S.sonar }}>Observatório de Dados e Políticas do Audiovisual · UFF</span>
        <h1 style={{ margin: 0, fontWeight: 800, fontStretch: "68%", fontSize: "clamp(36px, 5.4vw, 60px)", lineHeight: 1.02 }}>
          Dados públicos sobre o fomento e o mercado do audiovisual brasileiro, reunidos num só lugar
        </h1>
        <p style={p}>
          A Sonda é a plataforma de dados do Observatório de Dados e Políticas do Audiovisual da Universidade Federal Fluminense.
          Ela reúne, documenta e relaciona bases que hoje estão dispersas entre órgãos e formatos distintos (contratos do Fundo Setorial
          do Audiovisual, bilheteria das obras, receitas do fundo, incentivo fiscal, salas de exibição) para que pesquisadoras e pesquisadores
          possam formular e testar perguntas sobre a política audiovisual a partir de evidência verificável.
        </p>
        <div><button type="button" onClick={() => ir("explorar/mesa")}
          style={{ minHeight: 52, padding: "0 26px", border: "none", background: S.tinta, color: S.papel, fontFamily: FONTE_UI, fontWeight: 700, fontSize: 18, cursor: "pointer" }}>
          Comece a explorar →
        </button></div>
        {cifras.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px 40px", paddingTop: 6 }}>
            {cifras.map(([k, r]) => (
              <div key={k} style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontFamily: FONTE_NUM, fontSize: 28, fontWeight: 600 }}>{nf(cont[k].n)}</span>
                <span style={{ fontSize: 14, color: S.mudo }}>{r}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "28px 48px", borderTop: `1px solid ${S.linha}`, paddingTop: 28 }}>
        <div>
          <h2 style={h2}>O que são dados agregados</h2>
          <p style={{ ...p, fontSize: 16 }}>
            Cada base entra na Sonda com a sua origem, a versão exata que foi lida e as ressalvas de quem a produziu. As bases são
            relacionadas por chaves comuns, como o Certificado de Produto Brasileiro (CPB) das obras, o CNPJ dos agentes e o número
            dos contratos, e a plataforma informa, em cada recorte, quanto encontra correspondência em outra base e quanto fica sem par.
          </p>
        </div>
        <div>
          <h2 style={h2}>Princípios</h2>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 16, lineHeight: 1.6, display: "flex", flexDirection: "column", gap: 6 }}>
            <li>As ressalvas metodológicas acompanham cada número.</li>
            <li>Ausência de dado é ausência, nunca zero.</li>
            <li>Toda tabela e todo gráfico podem ser baixados com a citação da fonte e da versão.</li>
            <li>Valores de bases diferentes ficam lado a lado e não são somados.</li>
          </ul>
        </div>
      </section>

      <section aria-labelledby="h-usos" style={{ display: "flex", flexDirection: "column", gap: 16, borderTop: `1px solid ${S.linha}`, paddingTop: 28 }}>
        <h2 id="h-usos" style={{ ...h2, margin: 0 }}>Como usar a Sonda</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 16 }}>
          {[...USOS].sort((a, b) => alfa(a.titulo, b.titulo)).map((u) => (
            <button key={u.destino} type="button" onClick={() => ir(u.destino)}
              style={{ textAlign: "left", border: `1px solid ${S.linha}`, borderTop: `4px solid ${S.tinta}`, background: S.papel, padding: "16px 18px", cursor: "pointer", fontFamily: FONTE_UI, color: S.tinta, display: "flex", flexDirection: "column", gap: 8 }}>
              <strong style={{ fontSize: 18 }}>{u.titulo} →</strong>
              <span style={{ fontSize: 15, lineHeight: 1.5, color: S.mudo }}>{u.texto}</span>
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="h-bases" style={{ display: "flex", flexDirection: "column", gap: 12, borderTop: `1px solid ${S.linha}`, paddingTop: 28 }}>
        <h2 id="h-bases" style={{ ...h2, margin: 0 }}>Bases reunidas</h2>
        <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column" }}>
          {[...BASES].sort((a, b) => alfa(a[0], b[0])).map(([b, f]) => (
            <li key={b} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, padding: "10px 0", borderBottom: `1px solid ${S.linha}`, fontSize: 16 }}>
              <span>{b}</span><span style={{ color: S.mudo, fontSize: 14.5 }}>{f}</span>
            </li>
          ))}
        </ul>
        <div><button type="button" onClick={() => ir("bases/catalogo")} style={{ minHeight: 44, padding: "0 14px", border: `1px solid ${S.tinta}`, background: S.papel, fontFamily: FONTE_UI, fontWeight: 600, fontSize: 14.5, cursor: "pointer" }}>Ver o catálogo, com download e citação</button></div>
      </section>
    </div>
  );
}

import React from "react";

/*
  SONDA — página inicial
  ======================
  Página de leitura, não vitrine: um texto curto que expõe o problema que motivou a
  agregação, demonstra o que ela permite medir e encaminha para a mesa de recorte.
  Duas aberturas em avaliação (escolha do Isaac):
    · "achado"   — abre por um resultado medido na própria Sonda (retorno ao FSA);
    · "pergunta" — abre por uma pergunta de pesquisa e o caminho para respondê-la.
  A variante vem de ?abertura=pergunta no hash; o padrão é "achado".
  A página não depende da API: os números do achado são da leitura principal de
  /api/retorno/hipotese (base fsa.db-2026-12-21) e estão citados na própria página.
*/

const S = { tinta: "#0B0D10", papel: "#FFFFFF", linha: "#D9DCE0", mudo: "#5B6068", sonar: "#00796B" };
const FONTE_UI = "'Archivo Variable','Archivo',sans-serif";
const FONTE_NUM = "'IBM Plex Mono',monospace";
// regra da Sonda: listas em ordem alfabética
const alfa = (a, b) => String(a).localeCompare(String(b), "pt-BR", { sensitivity: "base" });

const BASES = [
  ["Bilheteria das obras brasileiras lançadas em sala", "ANCINE, dados abertos (conjunto 28)"],
  ["Contratos do Fundo Setorial do Audiovisual", "ANCINE, dados abertos (conjunto 22)"],
  ["Incentivo fiscal, salas e circulação das obras", "base RIDAB"],
  ["Receitas do FSA por fonte", "Relatórios de Gestão do FSA, 2019–2024"],
  ["Retorno ao FSA por contrato de investimento, 2016–2025", "ANCINE, resposta a pedido de LAI"],
];

// leitura principal: 255 obras lançadas em 2016–2023; cortes na mediana do FSA liberado
// (R$ 1,33 mi) e do público (2.538 espectadores). Taxa agregada = retorno / FSA liberado.
const QUADRO = {
  linhas: ["Acima da mediana", "Até a mediana"],
  colunas: ["Público acima da mediana", "Público até a mediana"],
  celulas: [[{ taxa: "10,5%", n: 76 }, { taxa: "5,0%", n: 51 }], [{ taxa: "9,8%", n: 50 }, { taxa: "3,4%", n: 78 }]],
};

function abertura() {
  const q = new URLSearchParams(window.location.hash.split("?")[1] || "");
  return q.get("abertura") === "pergunta" ? "pergunta" : "achado";
}

function Link({ para, ir, children }) {
  return (
    <a href={`#/${para}`} onClick={(e) => { e.preventDefault(); ir(para); }}
      style={{ color: S.sonar, textDecoration: "underline", textUnderlineOffset: 3, textDecorationThickness: 1 }}>{children}</a>
  );
}

function Quadro() {
  const th = { padding: "10px 14px", fontSize: 14, fontWeight: 600, color: S.mudo, textAlign: "left", verticalAlign: "bottom" };
  const td = { padding: "12px 14px", borderTop: `1px solid ${S.linha}` };
  return (
    <figure style={{ margin: "8px 0 4px" }}>
      <table style={{ borderCollapse: "collapse", width: "100%", fontFamily: FONTE_UI }}>
        <thead>
          <tr>
            <th scope="col" style={th}>Investimento do FSA na obra</th>
            {QUADRO.colunas.map((c) => <th key={c} scope="col" style={th}>{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {QUADRO.linhas.map((l, i) => (
            <tr key={l}>
              <th scope="row" style={{ ...td, fontSize: 15, fontWeight: 600, textAlign: "left" }}>{l}</th>
              {QUADRO.celulas[i].map((c, j) => (
                <td key={j} style={td}>
                  <span style={{ fontFamily: FONTE_NUM, fontSize: 24, fontWeight: 600 }}>{c.taxa}</span>
                  <span style={{ display: "block", fontSize: 13.5, color: S.mudo }}>{c.n} obras</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <figcaption style={{ marginTop: 10, fontSize: 14, lineHeight: 1.55, color: S.mudo }}>
        Taxa agregada de retorno ao FSA (soma dos retornos dividida pela soma do investimento liberado) de 255 obras
        lançadas em sala entre 2016 e 2023, separadas pela mediana do investimento (R$ 1,33 milhão) e do público
        (2.538 espectadores). Fontes: ANCINE, contratos do FSA (dados abertos, conjunto 22), bilheteria (conjunto 28) e
        retorno por contrato obtido por Lei de Acesso à Informação (protocolo 01481.000708/2026-13).
      </figcaption>
    </figure>
  );
}

export function Inicio({ ir }) {
  const v = abertura();
  const col = { maxWidth: 680, display: "flex", flexDirection: "column", gap: 22 };
  const p = { margin: 0, fontSize: 18, lineHeight: 1.7 };
  const h2 = { margin: "18px 0 0", fontSize: 21, fontWeight: 700, lineHeight: 1.3 };
  return (
    <article style={{ ...col, fontFamily: FONTE_UI, color: S.tinta, padding: "8px 0 32px" }}>
      {v === "achado" ? (
        <>
          <h1 style={{ margin: 0, fontWeight: 750, fontSize: "clamp(28px, 3.6vw, 38px)", lineHeight: 1.15 }}>
            O retorno ao Fundo Setorial do Audiovisual acompanha o público das obras, não o tamanho do investimento
          </h1>
          <p style={p}>
            Entre as obras lançadas em sala de 2016 a 2023 com investimento do FSA, as que tiveram público acima da mediana
            devolveram ao fundo, proporcionalmente, de duas a três vezes mais que as de público menor, tenham recebido muito ou pouco investimento. O volume
            investido, isoladamente, quase não se associa à taxa de retorno (correlação de postos de 0,06, contra 0,42 para o público).
          </p>
          <Quadro />
          <p style={p}>
            Esse resultado não está em nenhum relatório oficial. Ele só pôde ser medido quando três bases produzidas
            separadamente, os contratos do fundo, a bilheteria das obras e o retorno por contrato obtido por Lei de Acesso
            à Informação, foram ligadas obra a obra. A leitura completa, com as ressalvas, está
            em <Link para="analises/retorno" ir={ir}>Análises › Retorno ao FSA por obra</Link>.
          </p>
        </>
      ) : (
        <>
          <h1 style={{ margin: 0, fontWeight: 750, fontSize: "clamp(28px, 3.6vw, 38px)", lineHeight: 1.15 }}>
            O Fundo Setorial do Audiovisual recupera o que investe nas obras?
          </h1>
          <p style={p}>
            A pergunta é antiga e a resposta costuma vir em forma de declaração. Respondê-la com evidência exige reunir
            informações que a administração pública produz em lugares diferentes: os contratos de investimento do fundo, o
            desempenho das obras nas salas e os valores efetivamente devolvidos ao FSA, que só se tornaram públicos, contrato
            a contrato, por meio de um pedido de Lei de Acesso à Informação.
          </p>
          <p style={p}>Na Sonda, o caminho tem três passos:</p>
          <ol style={{ ...p, paddingLeft: 24, display: "flex", flexDirection: "column", gap: 8 }}>
            <li>em <Link para="explorar/mesa" ir={ir}>Explorar</Link>, recorte os contratos do FSA pelo período, pela linha de ação ou pela UF;</li>
            <li>verifique quantas dessas obras encontram correspondência na bilheteria e no retorno ao fundo, e quantas ficam sem par;</li>
            <li>compare o investimento, o público e o retorno de cada obra em <Link para="analises/retorno" ir={ir}>Análises › Retorno ao FSA por obra</Link>.</li>
          </ol>
        </>
      )}

      <h2 style={h2}>O que a Sonda faz</h2>
      <p style={p}>
        A Sonda é a plataforma de dados do Observatório de Dados e Políticas do Audiovisual da Universidade Federal
        Fluminense. Ela documenta bases públicas sobre o fomento e o mercado audiovisual e as relaciona por chaves comuns,
        como o Certificado de Produto Brasileiro das obras, o CNPJ dos agentes e o número dos contratos. Cada recorte informa
        quanto encontrou correspondência em outra base e quanto ficou sem par, e cada tabela sai com a citação da fonte e da
        versão lida. Os critérios de ligação e as regras de cálculo estão descritos em <Link para="sobre/agregadora" ir={ir}>Sobre</Link>.
      </p>
      <p style={p}>
        A plataforma serve a perguntas de naturezas diferentes. É possível montar recortes próprios
        em <Link para="explorar/mesa" ir={ir}>Explorar</Link>, partir de leituras já documentadas
        em <Link para="analises/investimento" ir={ir}>Análises</Link>, comparar séries anuais de bases distintas
        em <Link para="cruzar/series" ir={ir}>Cruzar bases</Link> e, quando a base necessária ainda não estiver aqui,
        pedi-la ou compartilhá-la em <Link para="pedidos/fila" ir={ir}>Pedidos de base</Link>.
      </p>

      <h2 style={h2}>Bases disponíveis</h2>
      <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
        {[...BASES].sort((a, b) => alfa(a[0], b[0])).map(([b, f]) => (
          <li key={b} style={{ padding: "9px 0", borderBottom: `1px solid ${S.linha}`, fontSize: 16.5, lineHeight: 1.45 }}>
            {b} <span style={{ color: S.mudo, fontSize: 15 }}>· {f}</span>
          </li>
        ))}
      </ul>
      <p style={{ ...p, fontSize: 16 }}>
        Versões, datas e downloads estão no <Link para="bases/catalogo" ir={ir}>Catálogo de bases</Link>.
      </p>

      <div style={{ paddingTop: 6 }}>
        <button type="button" onClick={() => ir("explorar/mesa")}
          style={{ minHeight: 50, padding: "0 24px", border: "none", background: S.tinta, color: S.papel, fontFamily: FONTE_UI, fontWeight: 700, fontSize: 17, cursor: "pointer" }}>
          Comece a explorar →
        </button>
      </div>
    </article>
  );
}

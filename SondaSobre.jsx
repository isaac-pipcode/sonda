import React from "react";

/*
  SONDA — Sobre a agregadora
  ==========================
  Página técnica e explicativa: o que a agregadora faz, de onde vêm as bases,
  como elas são versionadas e ligadas, que regras valem para todos os números,
  como citar e quem desenvolve. Texto estático; não consulta a API.
*/

const S = { tinta: "#0B0D10", linha: "#D9DCE0", mudo: "#5B6068", sonar: "#00796B" };
const FONTE_UI = "'Archivo Variable','Archivo',sans-serif";
const FONTE_NUM = "'IBM Plex Mono',monospace";
const REPO = "https://github.com/isaac-pipcode/sonda";

function Secao({ id, titulo, children }) {
  return (
    <section aria-labelledby={id} style={{ display: "grid", gridTemplateColumns: "minmax(180px, 260px) minmax(0, 1fr)", gap: "8px 40px", borderTop: `1px solid ${S.linha}`, paddingTop: 22 }} className="sobre-secao">
      <h2 id={id} style={{ margin: 0, fontSize: 19, fontWeight: 700, lineHeight: 1.3 }}>{titulo}</h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, fontSize: 16, lineHeight: 1.65, maxWidth: 760 }}>{children}</div>
    </section>
  );
}
const P = ({ children }) => <p style={{ margin: 0 }}>{children}</p>;
const Mono = ({ children }) => <code style={{ fontFamily: FONTE_NUM, fontSize: 14 }}>{children}</code>;

// bases em ordem alfabética
const BASES = [
  ["Agentes econômicos do setor", "ANCINE, dados abertos, cadastro de agentes econômicos registrados", "razão social, CNPJ, município, UF e nível de registro das empresas"],
  ["Bilheteria por distribuidora", "ANCINE, dados abertos, conjunto 28", "público e renda por obra e distribuidora, de 2009 a 2026"],
  ["Contratos do Fundo Setorial do Audiovisual", "ANCINE, dados abertos, conjunto 22 (com os conjuntos 3 e 11 e os cadastros de produtores e de agentes para enriquecimento)", "número do contrato, valor contratado e liberado, chamada, proponente, distribuidora ou programadora e UF, de 2009 a 2026"],
  ["Exibições de longas brasileiros (SCB)", "ANCINE, Sistema de Controle de Bilheteria, obtida por pedido de acesso à informação", "público, sessões e dias em exibição por obra, de janeiro de 2018 a dezembro de 2026"],
  ["Filmes brasileiros lançados em salas", "ANCINE, Observatório Brasileiro do Cinema e do Audiovisual, listagem publicada em 03/06/2026", "direção, gênero, produtoras e UF, distribuidora, máximo de salas, público e renda, de 1995 a 2025"],
  ["Incentivo fiscal", "ANCINE, dados abertos, conjunto 10", "projetos de obras apoiados por mecanismos de incentivo, identificados pelo CPB"],
  ["Mapa Cultural", "plataforma pública de agentes e espaços culturais (coleta em preparação)", "agentes, espaços e eventos culturais por município"],
  ["Marcos legais e institucionais", "seleção e periodização de Lia Bahia; texto das normas obtido do Planalto e da Câmara dos Deputados", "leis, decretos, órgãos, fundos e programas federais do audiovisual, de 1932 a 2026"],
  ["Público e salas por ano", "ANCINE, Observatório do Cinema e do Audiovisual, anuários estatísticos de 2018 e de 2025", "público total, público dos títulos brasileiros e salas em funcionamento, de 2009 a 2025"],
  ["Receitas do FSA", "Relatórios de Gestão do FSA (texto nativo e OCR)", "receitas anuais por fonte, de 2019 a 2024"],
  ["Retorno ao FSA por contrato", "ANCINE, resposta ao pedido de acesso à informação 01481.000708/2026-13", "retorno de cada contrato de investimento em longa-metragem, de 2016 a 2025"],
  ["RIDAB", "repositório de terceiros com dados oficiais já tratados (ANCINE, IBGE), lido numa revisão fixada", "valor captado por incentivo fiscal, preço do ingresso, correção pelo IPCA e relatórios diários de exibição"],
  ["Salas de exibição por município", "levantamento de salas e população por município", "salas, assentos e população de cada município com cinema"],
];

export function Sobre() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 28, fontFamily: FONTE_UI, color: S.tinta }}>
      <style>{`@media (max-width: 760px) { .sobre-secao { grid-template-columns: 1fr !important; } }`}</style>
      <header style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 860 }}>
        <h1 style={{ margin: 0, fontWeight: 800, fontStretch: "68%", fontSize: "clamp(30px, 4.4vw, 46px)", lineHeight: 1.05 }}>Sobre a agregadora</h1>
        <p style={{ margin: 0, fontSize: 17, lineHeight: 1.6, color: S.mudo }}>
          Como a Sonda obtém, versiona e relaciona as bases de dados, e que regras governam cada número exibido.
        </p>
      </header>

      <Secao id="s-o-que" titulo="O que a agregadora faz">
        <P>
          A Sonda não constrói uma base temática única. Cada fonte entra com a sua estrutura original, a sua autoria e as ressalvas de quem a
          produziu, e permanece separada das demais. O trabalho da agregadora é projetar, no momento da consulta, as chaves que permitem
          relacionar uma base a outra, e informar quanto de cada recorte encontra correspondência e quanto fica sem par.
        </P>
        <P>
          Quando nenhuma base disponível fecha uma relação de que a pesquisa precisa, a lacuna é exibida como tal e pode ser registrada como
          pedido de base. Foi assim que o retorno ao FSA por obra, ausente dos dados abertos, chegou à plataforma por meio de um pedido de acesso à informação.
        </P>
      </Secao>

      <Secao id="s-bases" titulo="Bases e versões">
        <ul style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 8 }}>
          {[...BASES].sort((a, b) => a[0].localeCompare(b[0], "pt-BR", { sensitivity: "base" })).map(([n, f, c]) => <li key={n}><strong>{n}</strong>: {c}. <span style={{ color: S.mudo }}>Fonte: {f}.</span></li>)}
        </ul>
        <P>
          As bases tabulares (bilheteria, contratos, incentivo, agentes, salas, receitas e retorno) são tratadas por scripts de ETL em Python e reunidas num arquivo SQLite
          (<Mono>fsa.db</Mono>) com camada própria de metadados: cada tabela e cada coluna carregam descrição, fonte, cobertura e ressalvas.
          O arquivo é publicado como versão fechada e identificado por um hash SHA-256. A API só usa a base se o hash conferir com o registrado
          no código, e toda resposta informa a versão lida, o que permite reproduzir qualquer consulta.
        </P>
      </Secao>

      <Secao id="s-chaves" titulo="Como as bases se ligam">
        <P>
          As ligações usam identificadores presentes nas próprias fontes: o Certificado de Produto Brasileiro (CPB) para as obras, o CNPJ para
          os agentes, o número do contrato para os contratos do FSA e o código IBGE para os municípios. Quando a fonte não traz o identificador,
          a ligação é inferida e recebe um grau de confiança: 1,00 quando o número do contrato leva à obra e 0,95 quando o título é único e confere.
          Abaixo de 0,95 o vínculo não é usado nas leituras por obra.
        </P>
        <P>
          No retorno informado por LAI, cada contrato é atribuído à obra pelo CPB e conferido pelo título da bilheteria. Quando o mesmo CPB
          aparece em projetos sem relação entre si, o vínculo é refeito pelo número do contrato ou o registro fica sem obra.
        </P>
      </Secao>

      <Secao id="s-regras" titulo="Regras para os números">
        <ul style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 8 }}>
          <li>Ausência de dado é exibida como ausência, nunca como zero.</li>
          <li>O público, a renda e o ano de lançamento de cada obra vêm da listagem pública da ANCINE (OCA). O público dos lançamentos de 2026, que ela ainda não cobre, vem do SCB; na falta de ambos, vale o arquivo por distribuidora. O Agente Secreto é exceção e usa o arquivo por distribuidora (2.477.348 espectadores), porque a listagem traz só parte do público dessa obra (1.063.684).</li>
          <li>Os valores monetários aparecem em reais correntes, salvo quando a tela oferece a conversão para reais de 2024 pelo IPCA.</li>
          <li>Toda tabela e todo gráfico podem ser baixados, com a fonte e a versão da base na linha de citação.</li>
          <li>Valores de bases diferentes ficam lado a lado e não são somados nem fundidos num indicador composto.</li>
        </ul>
      </Secao>

      <Secao id="s-arquitetura" titulo="Arquitetura">
        <P>
          A interface é escrita em React e consome uma API em Python (FastAPI) que lê a <Mono>fsa.db</Mono> e o RIDAB, este por DuckDB a partir de
          arquivos Parquet numa revisão fixada. O que os usuários gravam (recortes salvos, pedidos de base, apoios) fica num banco PostgreSQL em que os
          registros não podem ser alterados nem apagados, apenas acrescentados. O código é aberto e está em{" "}
          <a href={REPO} style={{ color: S.sonar }}>github.com/isaac-pipcode/sonda</a>.
        </P>
      </Secao>

      <Secao id="s-citar" titulo="Como citar">
        <P>
          SONDA. Observatório de Dados e Políticas do Audiovisual, Universidade Federal Fluminense. Disponível na plataforma Sonda. Indique a tela ou o recorte
          consultado, a versão da base (exibida nas ressalvas de cada tela) e a data de acesso. Os botões de citação das telas já trazem esses dados.
        </P>
      </Secao>

      <Secao id="s-equipe" titulo="Desenvolvimento">
        <P>
          O desenvolvimento da agregadora é feito pelos professores Isaac Pipano e Lia Bahia, no âmbito do Observatório de Dados e Políticas do Audiovisual
          da Universidade Federal Fluminense.
        </P>
      </Secao>
    </div>
  );
}

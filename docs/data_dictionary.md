# Dicionário de Dados — FSA / Sonda

*Gerado por `18_metadados.py`. Cada tabela traz sua fonte, cobertura e as colunas que exigem interpretação cuidadosa.*


## `fato_contrato_serie`  (5,474 registros)

Contratos de investimento do FSA, uma linha por contrato, com o número do contrato.

- **Fonte:** Dados Abertos ANCINE — projetos-fsa.csv · sha256 5feb7a2ce35f2dcf · 2026-12-01; vínculo à obra pela ponte (conj. 11), pela LAI e por produtores-de-obras-nao-publicitarias-brasileiras.csv · sha256 257cd7b3298f5d4b · 2026-12-01; sede completada por agentes-economicos-regulares.csv · sha256 ec87d9c8735b7600 · 2026-12-01
- **Cobertura:** 2009–2026, granularidade: contrato

| Coluna | Descrição | Ressalva |
|---|---|---|
| `chamada_publica` | Chamada pública do contrato. | Em 37 contratos com recursos de mais de uma chamada, aparece só a de maior valor; o detalhe está em fato_contrato_fsa_linha. |
| `cpb_metodo` | Como o contrato foi ligado ao CPB: 'num_contrato' (ponte da ANCINE, conj. 11), 'num_contrato_lai' (resposta da LAI, com a mesma produtora), 'titulo_cnpj' (mesmo título e mesma produtora), 'titulo_sem_cnpj' (mesmo título, outra produtora), 'ambiguo' (mais de um CPB possível). | 'titulo_sem_cnpj' e 'ambiguo' (0,60) ficam fora das análises: quase todos os casos conferidos são obras homônimas. |
| `cpb_score` | Confiança do vínculo: 1,00 pelo número do contrato; 0,95 por título e produtora; 0,60 sem confirmação. | As análises usam 0,95 ou mais. Nos contratos em que as duas vias existem, título e produtora levam à mesma obra que o número em 99% dos casos. |
| `n_contrato` | Nº do contrato no FSA (PR, DG ou o formato antigo 02.AA.NNNN.00). | Um contrato do arquivo oficial vem sem número. |
| `razao_programadora` | Programadora (TV) ou distribuidora (cinema) informada no contrato. | Vazio em cerca de um terço dos contratos: o arquivo oficial não informa. |
| `uf_proponente` | UF da sede da produtora proponente. | É a sede atual da empresa, não o local de filmagem. Cerca de 5% dos contratos ficam sem UF. |
| `valor_contratado` | Valor do contrato publicado no DOU (R$ correntes). | R$ correntes — NÃO deflacionado. Para série temporal, aplicar IPCA. |
| `valor_liberado` | Valor efetivamente desembolsado ao projeto (R$ correntes). Só os dados abertos trazem isto — os relatórios não. | Pode ser < valor_contratado (desembolso em parcelas ao longo dos anos). |

## `fato_contrato_fsa_linha`  (5,516 registros)

Todas as linhas do arquivo de contratos do FSA, uma por contrato × chamada, sem descarte.

- **Fonte:** Dados Abertos ANCINE — projetos-fsa.csv · sha256 5feb7a2ce35f2dcf · 2026-12-01
- **Cobertura:** 2009–2026, granularidade: contrato × chamada

## `vw_retorno_contrato`  (717 registros)

Retorno ao FSA e valor liberado do mesmo contrato, ligados pelo número do contrato.

- **Fonte:** fato_retorno_fsa_contrato (LAI 01481.000708/2026-13) + fato_contrato_serie
- **Cobertura:** granularidade: contrato com retorno informado

| Coluna | Descrição | Ressalva |
|---|---|---|
| `taxa_retorno` | Retorno ao FSA (2016–2025) ÷ valor liberado no mesmo contrato. | Só constam contratos com retorno positivo; contrato ausente = 'não consta', não zero comprovado. |

## `fato_lancamento_listagem`  (2,783 registros)

Filmes brasileiros lançados comercialmente em salas: direção, gênero, produtoras, UF, distribuidora, máximo de salas, público e renda.

- **Fonte:** OCA/ANCINE — Listagem de filmes brasileiros lançados 1995 a 2025, publicada em 03/06/2026 · sha256 308fc5e5ac943b93
- **Cobertura:** 1995–2025, granularidade: filme lançado

| Coluna | Descrição | Ressalva |
|---|---|---|
| `cpb` | Certificado de Produto Brasileiro. | Nulo quando a planilha não traz um CPB único e válido; cpb_fonte guarda o texto original. |
| `max_salas` | Maior número de salas em que o filme esteve em cartaz. | 'ND' na planilha = nulo. |
| `publico` | Público acumulado no lançamento comercial. | Lançamentos de fim de ano podem ter só parte do público (ex.: O Agente Secreto, 2025). 'ND' na planilha = nulo. |
| `uf_majoritaria` | UF da(s) produtora(s) majoritária(s), pelo endereço fiscal. | Mais de uma produtora: UFs separadas por barra, na ordem dos nomes. |

## `fato_exibicao_scb`  (1,870 registros)

Longas brasileiros exibidos em salas e declarados no Sistema de Controle de Bilheteria (SCB): público, sessões e dias em exibição.

- **Fonte:** ANCINE/SCB, obtida por LAI — Longas-metragens brasileiros exibidos e declarados no SCB, atualização de 14/12/2026 · sha256 84796be18440216f
- **Cobertura:** 04/01/2018–13/12/2026, granularidade: obra (CPB)

| Coluna | Descrição | Ressalva |
|---|---|---|
| `ano_primeira_exibicao` | Ano da primeira exibição registrada na janela. | Ano cinematográfico, e não o ano de lançamento: filme antigo reexibido aparece com o ano da reexibição. |
| `dias_exibicao` | Dias com ao menos uma sessão na janela. | — |
| `publico` | Público das sessões de 04/01/2018 a 13/12/2026. | Só sessões públicas com cobrança de ingresso, de longas (> 70 min). Obra lançada antes de 2018 traz só o público da janela, não o total da carreira. |

## `vw_publico_fontes`  (3,276 registros)

Público de cada obra segundo as três fontes, lado a lado, sem soma nem correção.

- **Fonte:** fato_bilheteria + fato_lancamento_listagem + fato_exibicao_scb
- **Cobertura:** granularidade: obra (CPB)

## `fato_contrato`  (859 registros)

Contratos extraídos por OCR dos Relatórios de Gestão. Usado para VALIDAÇÃO CRUZADA do conj.22 (concordância medida: 99,5%).

- **Fonte:** OCR dos Relatórios de Gestão do FSA (2021-22)
- **Cobertura:** 2021–2022, granularidade: contrato


## `ponte_contrato_cpb`  (3,249 registros)

Elo entre o nº de contrato do FSA e o CPB da obra. Chave do cruzamento fomento×mercado.

- **Fonte:** Dados Abertos ANCINE (conj. 11)
- **Cobertura:** granularidade: contrato × CPB (N:N)


## `fato_bilheteria`  (2,293 registros)

Desempenho comercial das obras brasileiras lançadas em salas.

- **Fonte:** Dados Abertos ANCINE (conj. 28)
- **Cobertura:** 1995–2026, granularidade: obra (CPB)


| Coluna | Descrição | Ressalva |
|---|---|---|
| `cpb` | Certificado de Produto Brasileiro — chave da obra. | — |
| `publico` | Espectadores acumulados em salas. | Só bilheteria de CINEMA. Obras de TV/VoD não aparecem aqui. |

## `fato_fomento_indireto`  (3,155 registros)

Obras que receberam fomento INDIRETO (Lei do Audiovisual/Rouanet). ATENÇÃO: traz apenas CPB+SALIC, SEM valor captado.

- **Fonte:** Dados Abertos ANCINE (conj. 10)
- **Cobertura:** granularidade: obra (CPB)


| Coluna | Descrição | Ressalva |
|---|---|---|
| `numero_salic` | Nº do projeto no SALIC (sistema das Leis de Incentivo, MinC). | Permite, no futuro, cruzar com a base do SALIC para obter o VALOR captado — que este conjunto não traz. |

## `fato_receita`  (65 registros)

Receita do FSA por fonte. NÃO EXISTE em dado aberto — só nos relatórios. Base da análise de retornabilidade.

- **Fonte:** OCR dos Relatórios de Gestão
- **Cobertura:** 2016–2024, granularidade: ano × fonte


| Coluna | Descrição | Ressalva |
|---|---|---|
| `fonte_receita` | Origem da receita do FSA (normalizada). | 'retorno de investimentos' = retorno das OBRAS. 'retorno de financiamento' = amortização de empréstimo (mecanismo distinto — não confundir na análise de retornabilidade). |

## `fato_agregado_anual`  (72 registros)

Distribuição regional do fomento (valor selecionado) por UF e ano.

- **Fonte:** OCR do Relatório 2015 (tabela cumulativa 2009-15)
- **Cobertura:** 2009–2015, granularidade: ano × UF


## `fato_exibicao_municipio`  (502 registros)

Parque exibidor: salas, assentos e população por município.

- **Fonte:** ANCINE (salas registradas) + IBGE (população)
- **Cobertura:** atual, granularidade: município


| Coluna | Descrição | Ressalva |
|---|---|---|
| `salas_por_100mil_hab` | Densidade de salas: salas × 100.000 / população. | Métrica de ACESSO. Média nacional ≈ 1,80. Compara desigualdade de infraestrutura entre regiões. |

## `fato_exibicao_uf`  (27 registros)

Idem consolidado por UF (subtotais validados por checksum).

- **Fonte:** ANCINE + IBGE
- **Cobertura:** atual, granularidade: UF

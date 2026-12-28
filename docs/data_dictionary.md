# Dicionário de Dados — FSA / Sonda

*Gerado por `gerar_dicionario.py` a partir dos metadados da base. Cada tabela traz sua fonte, cobertura e as colunas que exigem interpretação cuidadosa.*

## `fato_agregado_anual`  (72 registros)

Distribuição regional do fomento (valor selecionado) por UF e ano.

- **Fonte:** OCR do Relatório 2015 (tabela cumulativa 2009-15)
- **Cobertura:** 2009–2015, granularidade: ano × UF

## `fato_bilheteria`  (2.985 registros)

Público, renda e ano de lançamento das obras brasileiras em salas, uma linha por obra. Vale a listagem pública do OCA/ANCINE (1995–2025); nos lançamentos de 2026, o SCB; na falta de ambos, o arquivo por distribuidora. Exceção: O Agente Secreto usa o arquivo por distribuidora.

- **Fonte:** fato_lancamento_listagem + fato_exibicao_scb + fato_bilheteria_distribuidora
- **Cobertura:** 1995–2026, granularidade: obra (CPB)

| Coluna | Descrição | Ressalva |
|---|---|---|
| `cpb` | Certificado de Produto Brasileiro — chave da obra. |  |
| `fonte_publico` | Fonte de onde vêm público, renda e ano de lançamento da obra. | As fontes divergem em parte das obras: ver vw_publico_fontes. |
| `n_distribuidoras` | Quantas distribuidoras o arquivo por distribuidora registra para a obra. | O detalhe está em fato_bilheteria_distribuidora, em que `principal` marca a de maior público. |
| `publico` | Público em salas, segundo fonte_publico. | Só cinema: obras de TV/VoD não aparecem aqui. Na listagem, lançamentos do fim de 2025 podem ter só parte do público; por isso O Agente Secreto usa o arquivo por distribuidora (2.477.348; na listagem, 1.063.684). |
| `renda` | Renda bruta em salas (R$ correntes), segundo fonte_publico. | Nula quando o público vem do SCB, que não informa renda. |

## `fato_bilheteria_distribuidora`  (2.468 registros)

Todas as linhas oficiais por obra e distribuidora, sem descarte; `principal` marca a linha usada em fato_bilheteria.

- **Fonte:** Dados Abertos ANCINE — lancamentos-comerciais-por-distribuidoras.csv · sha256 1ae1e4c4d7a92da7 · 2026-12-01
- **Cobertura:** granularidade: obra (CPB) × distribuidora

## `fato_contrato`  (859 registros)

Contratos extraídos por OCR dos Relatórios de Gestão. Usado para VALIDAÇÃO CRUZADA do conj.22 (concordância medida: 99,5%).

- **Fonte:** OCR dos Relatórios de Gestão do FSA (2021-22)
- **Cobertura:** 2021–2022, granularidade: contrato

## `fato_contrato_fsa_linha`  (5.516 registros)

Todas as linhas do arquivo de contratos do FSA, uma por contrato × chamada, sem descarte.

- **Fonte:** Dados Abertos ANCINE — projetos-fsa.csv · sha256 5feb7a2ce35f2dcf · 2026-12-01
- **Cobertura:** 2009–2026, granularidade: contrato × chamada

## `fato_contrato_serie`  (5.474 registros)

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

## `fato_exibicao_municipio`  (502 registros)

Parque exibidor: salas, assentos e população por município.

- **Fonte:** ANCINE (salas registradas; data de extração não documentada) + IBGE, Estimativas da População 2025 (SIDRA, tabela 6579)
- **Cobertura:** atual, granularidade: município

| Coluna | Descrição | Ressalva |
|---|---|---|
| `codigo_ibge` | Código do município no IBGE (7 dígitos). |  |
| `salas_por_100mil_hab` | Densidade de salas: salas × 100.000 / população. | Métrica de ACESSO. Média nacional ≈ 1,80. Compara desigualdade de infraestrutura entre regiões. |

## `fato_exibicao_scb`  (1.870 registros)

Longas brasileiros exibidos em salas e declarados no Sistema de Controle de Bilheteria (SCB): público, sessões e dias em exibição.

- **Fonte:** ANCINE/SCB, obtida por LAI — Longas-metragens brasileiros exibidos e declarados no SCB, atualização de 14/12/2026 · sha256 84796be18440216f
- **Cobertura:** 04/01/2018–13/12/2026, granularidade: obra (CPB)

| Coluna | Descrição | Ressalva |
|---|---|---|
| `ano_primeira_exibicao` | Ano da primeira exibição registrada na janela. | Ano cinematográfico, e não o ano de lançamento: filme antigo reexibido aparece com o ano da reexibição. |
| `dias_exibicao` | Dias com ao menos uma sessão na janela. |  |
| `publico` | Público das sessões de 04/01/2018 a 13/12/2026. | Só sessões públicas com cobrança de ingresso, de longas (> 70 min). Obra lançada antes de 2018 traz só o público da janela, não o total da carreira. |

## `fato_exibicao_uf`  (27 registros)

Idem consolidado por UF (subtotais validados por checksum).

- **Fonte:** ANCINE (salas registradas; data de extração não documentada) + IBGE, Estimativas da População 2025 (SIDRA, tabela 6579)
- **Cobertura:** atual, granularidade: UF

## `fato_fomento_indireto`  (3.229 registros)

Obras que receberam fomento INDIRETO (Lei do Audiovisual/Rouanet). ATENÇÃO: traz apenas CPB+SALIC, SEM valor captado.

- **Fonte:** Dados Abertos ANCINE — obras-nao-pub-brasileiras-fomento-indireto.csv · sha256 5373d7dfd6bdc793 · 2026-12-01
- **Cobertura:** granularidade: obra (CPB)

| Coluna | Descrição | Ressalva |
|---|---|---|
| `numero_salic` | Nº do projeto no SALIC (sistema das Leis de Incentivo, MinC). | Permite, no futuro, cruzar com a base do SALIC para obter o VALOR captado — que este conjunto não traz. |

## `fato_lancamento_listagem`  (2.783 registros)

Filmes brasileiros lançados comercialmente em salas: direção, gênero, produtoras, UF, distribuidora, máximo de salas, público e renda.

- **Fonte:** OCA/ANCINE — Listagem de filmes brasileiros lançados 1995 a 2025, publicada em 03/06/2026 · sha256 308fc5e5ac943b93
- **Cobertura:** 1995–2025, granularidade: filme lançado

| Coluna | Descrição | Ressalva |
|---|---|---|
| `cpb` | Certificado de Produto Brasileiro. | Nulo quando a planilha não traz um CPB único e válido; cpb_fonte guarda o texto original. |
| `max_salas` | Maior número de salas em que o filme esteve em cartaz. | 'ND' na planilha = nulo. |
| `publico` | Público acumulado no lançamento comercial. | Lançamentos de fim de ano podem ter só parte do público (ex.: O Agente Secreto, 2025). 'ND' na planilha = nulo. |
| `uf_majoritaria` | UF da(s) produtora(s) majoritária(s), pelo endereço fiscal. | Mais de uma produtora: UFs separadas por barra, na ordem dos nomes. |

## `fato_mercado_salas_anual`  (17 registros)

Público total, público dos títulos brasileiros e salas em funcionamento no país, por ano de exibição, como publicados pelo OCA/ANCINE.

- **Fonte:** Anuário Estatístico do Cinema Brasileiro 2018 (OCA/ANCINE), p. 12, até 2015; Anuário Estatístico do Audiovisual Brasileiro 2025 (OCA/ANCINE), p. 13, de 2016 em diante
- **Cobertura:** 2009–2025, granularidade: ano

| Coluna | Descrição | Ressalva |
|---|---|---|
| `publico_total` | Espectadores em salas no ano cinematográfico. | Até 2020 a ANCINE usa o SADIS (distribuidoras); desde 2021, o SCB (exibidores). |
| `salas` | Salas em funcionamento no país. | Em 2020 a ANCINE registra 1.860 salas, efeito do fechamento na pandemia. |

## `fato_receita`  (66 registros)

Receita do FSA por fonte. NÃO EXISTE em dado aberto — só nos relatórios. Base da análise de retornabilidade.

- **Fonte:** Relatórios de Gestão do FSA (texto nativo de 2019 a 2022; OCR em 2023 e 2024)
- **Cobertura:** 2019–2024, granularidade: ano × fonte

| Coluna | Descrição | Ressalva |
|---|---|---|
| `fonte_receita` | Origem da receita do FSA (normalizada). | 'retorno de investimentos' = retorno das OBRAS. 'retorno de financiamento' = amortização de empréstimo (mecanismo distinto — não confundir na análise de retornabilidade). |
| `valor` | Valor da receita no ano (R$ correntes). | Pode ser negativo quando houve devolução (Condecine-Remessa em 2022). A remuneração de depósitos de 2020 reúne recolhimentos acumulados de vários exercícios (Resolução CGFSA 205/2020). |

## `fato_retorno_fsa_contrato`  (717 registros)

Retorno ao FSA por contrato de investimento, de 01/01/2016 a 31/12/2025, informado pela ANCINE por LAI. Só constam contratos com retorno positivo na janela.

- **Fonte:** ANCINE, resposta ao pedido LAI 01481.000708/2026-13 — Resposta_LAI_retorno_FSA_01481.000708-2026-13.ods · sha256 86fdeb88e76092f1 · importado em 2026-12-21
- **Cobertura:** granularidade: contrato; longas-metragens; obras exibidas a partir de 2016

| Coluna | Descrição | Ressalva |
|---|---|---|
| `cpb` | CPB como veio na planilha da ANCINE. | Há CPBs 'coringa', repetidos em projetos sem relação (ex.: B2200143600000 em 20 títulos). Use cpb_resolvido. |
| `cpb_resolvido` | Obra à qual o retorno é atribuído: a do contrato em fato_contrato_serie. | metodo_vinculo diz como: 'contrato_serie' segue o contrato; os demais usam o CPB da planilha, e com confiança 0,5 a produtora desse CPB não é a do contrato. |
| `n_contrato` | Nº do contrato de investimento no FSA (prefixos PR e DG). | Chave para ponte_contrato_cpb pelos dígitos (n_contrato_norm). |
| `retorno` | Valor do retorno ao FSA do contrato, de 01/01/2016 a 31/12/2025 (R$ correntes). | Janela fixa: retornos anteriores a 2016 não entram. Contrato ausente da planilha = 'não consta', não zero comprovado. O pedido pedia 'até 31 dez 20…'; a ANCINE adotou 31/12/2025. |

## `ponte_contrato_cpb`  (3.387 registros)

Elo entre o nº de contrato do FSA e o CPB da obra. Chave do cruzamento fomento×mercado.

- **Fonte:** Dados Abertos ANCINE — obras-nao-pub-brasileiras-investimento-fsa.csv · sha256 5be0ba37974b33e0 · 2026-12-01
- **Cobertura:** granularidade: contrato × CPB (N:N)

## `vw_publico_fontes`  (3.276 registros)

Público de cada obra segundo as três fontes, lado a lado, sem soma nem correção; fonte_publico indica a usada como principal.

- **Fonte:** fato_bilheteria_distribuidora + fato_lancamento_listagem + fato_exibicao_scb
- **Cobertura:** granularidade: obra (CPB)

## `vw_retorno_contrato`  (717 registros)

Retorno ao FSA e valor liberado do mesmo contrato, ligados pelo número do contrato.

- **Fonte:** fato_retorno_fsa_contrato (LAI 01481.000708/2026-13) + fato_contrato_serie
- **Cobertura:** granularidade: contrato com retorno informado

| Coluna | Descrição | Ressalva |
|---|---|---|
| `taxa_retorno` | Retorno ao FSA (2016–2025) ÷ valor liberado no mesmo contrato. | Só constam contratos com retorno positivo; contrato ausente = 'não consta', não zero comprovado. |

## `vw_retorno_obra`  (486 registros)

Uma linha por obra (CPB) com retorno informado: retorno somado, investimento do FSA (vínculo ≥ 0,95), público, renda e as razões retorno ÷ liberado, retorno ÷ espectador e retorno ÷ renda.

- **Fonte:** fato_retorno_fsa_contrato (LAI 01481.000708/2026-13) + fato_contrato_serie + fato_bilheteria
- **Cobertura:** granularidade: obra (CPB)

| Coluna | Descrição | Ressalva |
|---|---|---|
| `investimento_incompleto` | 1 quando a obra tem investimento ligado, mas a planilha da LAI traz mais contratos com retorno do que os contratos FSA ligados a ela. | Inclui só o investimento de contratos ligados à obra: se houver outro contrato ainda sem obra, a taxa de retorno fica superestimada. A leitura principal exclui as obras marcadas. |
| `retorno_sobre_renda` | Retorno ao FSA ÷ renda bruta em salas. | O retorno inclui receitas fora das salas (licenciamento, TV, VoD): pode passar de 1. |
| `taxa_retorno` | Retorno ao FSA ÷ FSA liberado na obra (todas as linhas do FSA com vínculo ≥ 0,95). | Não é taxa de reembolso por contrato: soma contratos de produção, comercialização e suporte automático. Obras recentes tiveram menos tempo para retornar; compare dentro do mesmo ano de lançamento. |

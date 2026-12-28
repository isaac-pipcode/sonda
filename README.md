# SONDA

> **Observatório de Dados e Políticas do Audiovisual (UFF)**
> Agregador de segunda ordem das bases que pesquisadores produziram sobre o
> audiovisual brasileiro. **Carbono ancora. Sinal interfere. Sonar lê.**

A Sonda **não é um banco de dados sobre o audiovisual**; é uma infraestrutura
que reúne datasets dispersos, preserva sua heterogeneidade, e permite cruzá-los
sob demanda com proveniência total. A tese completa está em
[`docs/README_Sonda.md`](docs/README_Sonda.md) — leia antes de alterar o modelo.

Este repositório contém o **MVP do backend** (FastAPI + PostgreSQL/JSONB +
DuckDB) mais os artefatos de design e coleta.

## Arquitetura (README §4)

```
FONTES          INGESTÃO            PERSISTÊNCIA           SERVIÇO + FRONTEND
Mapa Cultural → conector + PROV  →  PostgreSQL (JSONB)  →  FastAPI (proveniência
OCA             (Python)            = camada raw            sempre)
LPG (fase 3)                        snapshots append-only   DuckDB (junções sob
                                    cruzamento (receita)    demanda, lê snapshots)
                                    execucao (série temp.)  React (SondaApp.jsx)
```

As **sete decisões invioláveis** são encarnadas no código, não só na doc:

| Decisão | Onde vive |
|---|---|
| 1 Agregadora, não base temática | `raw_record` guarda o dataset com autoria/proveniência |
| 2 Transparência radical | `sonda/provenance.py`: **toda** resposta da API traz `proveniencia` |
| 3 Incomensurabilidade | sem esquema unificado; entidade nativa preservada; junção por chave projetada |
| 4 Schema-on-read | `nativo` JSONB intacto; `engine.extrair_chave` projeta a chave na consulta |
| 5 Receita, não resultado | tabela `cruzamento`; execução é sob demanda no DuckDB |
| 6 Série temporal | tabela `execucao` append-only (gatilho recusa UPDATE/DELETE) |
| 7 Arquivamento estratificado | `snapshot` imutável; `regime_retencao = "a definir pela prática"` |

A **Sonda generativa**: um cruzamento com `direita: null` devolve o *contrato de
base faltante* — com a **pergunta de pesquisa no topo** e o eixo de ligação como
hipótese (`?`). Ver `engine.contrato_base_faltante`.

A **rede de caminhos** (Documento 02): a análise não é a junção A×B, é um
**percurso multi-salto** — cadeia de nós (entidades) e arestas (articulações),
possivelmente entre bases distintas. Cada aresta é `factual` (articulação real,
executada pelo motor), `derivado` (dado inferido, ex.: preço = renda÷público) ou
`ausente` (o elo que nenhuma base fecha → contrato de base faltante). O percurso
é objeto persistente (irmão do cruzamento) e sua execução é série temporal
append-only. Ver `sonda/percurso.py` e `/api/percursos`.

## Componentes

| Arquivo | Papel |
|---|---|
| `sonda/api.py` | FastAPI: catálogo, raw, snapshots, cruzamentos, execução, fork |
| `sonda/engine.py` | motor DuckDB de cruzamento (junção, órfãos, contrato gerativo) |
| `sonda/percurso.py` | motor de travessia multi-salto (rede de caminhos, Documento 02) |
| `sonda/ingest.py` | envelope coletado → snapshot imutável + raw_record |
| `sonda/db.py` · `schema.sql` | Postgres, esquema, gatilhos append-only |
| `sonda/provenance.py` | envelope de proveniência + fixity |
| `coleta_real_mapas.py` | coletor da API do Mapa Cultural (rodar em rede aberta) |
| `SondaApp.jsx` · `sonda_api_client.js` | frontend e cliente para a API real |
| `seed.py` · `fixtures/` | popula o protótipo (fac-símiles offline) |

## Base FSA (dataset de segunda ordem)

`data/fsa.db` (hospedada **fora do git**; ver abaixo) é uma base de pesquisa madura sobre o **Fundo Setorial do
Audiovisual** (ANCINE): fatos, dimensões, visões analíticas estáveis e uma
camada de proveniência/ressalvas embutida (`meta_tabela`, `meta_coluna`). Entra
na Sonda como **base de primeira classe** ao lado do Mapa Cultural — **sem** ser
fundida a um vocabulário comum (decisão 3). O motor DuckDB a lê **in-place**
(`sqlite_scanner`; fallback `sqlite3` offline), sem reformatar o nativo.

| Endpoint | O que devolve |
|---|---|
| `GET /api/fsa/tabelas` | inventário das tabelas/visões, na ontologia própria |
| `GET /api/fsa/dicionario` | descrição, fonte, cobertura e **ressalvas por coluna** |
| `GET /api/fsa/consulta/{nome}` | uma tabela/visão estável, **com as ressalvas das colunas anexadas** |
| `POST /api/fsa/registrar` | registra a FSA como snapshot imutável (idempotente por fixity) |

Princípio encarnado: **impossível citar um número sem ver seu asterisco** — cada
consulta devolve as ressalvas metodológicas das colunas retornadas. Docs da base:
`docs/DOCUMENTACAO_MIGRACAO_SONDA.md`, `docs/MAPA_CRUZAMENTOS_SONDA.md`.

**Obtendo a `fsa.db`.** A base não é versionada (só o pin `data/fsa.db.sha256`).
Defina `SONDA_FSA_URL` (e `SONDA_FSA_TOKEN`, se a hospedagem for privada) e rode
`python baixar_fsa.py`: o arquivo só é instalado se o sha256 bater com o pin.
No deploy, `fly deploy --build-arg SONDA_FSA_URL=…`; no CI, a variável de
repositório `SONDA_FSA_URL` (e o segredo opcional `SONDA_FSA_TOKEN`). Sem a
variável, os testes da FSA são pulados.

## Base RIDAB (dataset de terceira ordem)

O [RIDAB](https://huggingface.co/datasets/riabr-dados/riab) reúne dados oficiais
(ANCINE, IBGE…) **já tratados por terceiros**. É lido por DuckDB direto do Parquet
remoto, fixado a uma **revisão** (commit) — nenhum dado é versionado aqui. Entra
com autoria e proveniência próprias, sem fusão com a FSA (decisão 3).

| Endpoint | O que devolve |
|---|---|
| `GET /api/ridab/contratos-enriquecidos` | contratos da FSA + código IBGE do proponente (via CNPJ) + valores em R$ de 2024; **visão calculada**, nada gravado |
| `POST /api/ridab/registrar` | snapshot imutável (referência: revisão + sha256 por arquivo), idempotente |

Variáveis: `SONDA_RIDAB_REV` (revisão fixada) e `SONDA_RIDAB_BASE` (prefixo
alternativo dos Parquet, para testes offline/espelho). Chaves, cobertura e
ressalvas verificadas: `docs/RIDAB_INVENTARIO.md`.

## Séries anuais (o tempo como único eixo comum)

`GET /api/series?de=2009&ate=2026&moeda=real|nominal` devolve seis séries —
fomento contratado (FSA); participação do filme brasileiro, público das obras
brasileiras e salas em funcionamento (OCA/ANCINE); renúncia fiscal captada e preço
médio do ingresso (RIDAB) — **cada uma na sua unidade e
escala** (decisão 3: nada é somado nem indexado entre bases). Ano sem dado é
`null`, nunca zero; cada série traz `cobertura`, `ressalvas` e o que ficou de
fora (`extras`, ex.: projetos de renúncia sem data de aprovação). `real` aplica o
fator IPCA do **ano do evento** (RIDAB/IBGE). A proveniência das duas bases vem
lado a lado; os agregados do RIDAB são lidos uma vez por revisão (imutável).
Núcleo em `sonda/series.py`, testável offline.

Participação e salas são as publicadas nos anuários do OCA e ficam em
`fato_mercado_salas_anual`. A cada novo anuário, acrescente o ano em
`importar_series_oca.py`; o script recusa valores que não batam com o percentual impresso.

`GET /api/territorio?moeda=real|nominal` devolve o fomento contratado do FSA e as
salas de exibição **por UF da produtora proponente** (não do local da obra): as
partes são calculadas sobre os contratos com UF, os sem UF vêm à parte, e uma
população que contradiz os municípios da própria base é sinalizada em `verificar`,
não corrigida. `GET /api/ligacoes/funil` mostra o que liga e o que sobra do contrato
à obra (CPB) e à bilheteria, com segmentos exclusivos (seguro · ambíguo · sem obra),
órfãos por ano e por chamada, os maiores contratos sem obra e o elo ausente.

## Bilheteria: fonte oficial e regra

A bilheteria da `fsa.db` é reconstruída do arquivo oficial da ANCINE
("Lançamentos comerciais por distribuidoras", Dados Abertos) por
`atualizar_bilheteria.py`. O arquivo traz uma linha por distribuidora; a
`fato_bilheteria` guarda uma linha por obra, a da distribuidora com **maior
público** (sem somar: em codistribuição o mesmo público pode ser informado duas
vezes), e `fato_bilheteria_distribuidora` guarda todas as linhas, com `principal`
marcando a usada. A versão anterior da base escolhia às vezes a linha menor
(ex.: *Ainda Estou Aqui* com 738 espectadores de uma sala, em vez de 5,86 mi).

**Público principal (regra de 25/12/2026).** Com três fontes da ANCINE para o mesmo dado,
`compor_publico.py` escolhe uma por obra e grava a origem em `fonte_publico`: a listagem
pública do OCA (1995–2025); nos lançamentos de 2026, que ela não cobre, o SCB (por LAI, sem
renda); na falta de ambos, a linha principal do arquivo por distribuidora. Exceção nominal (28/12/2026): *O Agente Secreto*
usa o arquivo por distribuidora, porque a listagem traz só parte do público. As três medidas
seguem lado a lado em `vw_publico_fontes` e na ficha da obra.

**População dos municípios.** `importar_populacao_ibge.py` liga município e UF ao código do
IBGE (SIDRA, tabela 6579). As correções da auditoria de 25/12/2026 estão em `corrigir_base.py`;
`gerar_dicionario.py` refaz `docs/data_dictionary.md` a partir dos metadados da base.

Para atualizar: `python3 atualizar_bilheteria.py`, depois
`cd data && sha256sum fsa.db > fsa.db.sha256`, publicar a base numa nova release
e trocar `FSA_URL_PADRAO` (em `sonda/config.py`) no mesmo commit do pin.

## Contratos do FSA: número do contrato e vínculo com a obra

Desde dezembro de 2026 o arquivo aberto da ANCINE (`projetos-fsa.csv`, conj. 22) traz o
número do contrato e vai até 2026. `importar_contratos_fsa.py` refaz a `fato_contrato_serie`
com uma linha por contrato e guarda todas as linhas originais (contrato × chamada) em
`fato_contrato_fsa_linha`. O vínculo com a obra segue esta ordem:

| `cpb_metodo` | Confiança | Regra |
|---|---|---|
| `num_contrato` | 1,00 | número do contrato na ponte da ANCINE (conj. 11) |
| `num_contrato_lai` | 1,00 | número do contrato na resposta da LAI, com a mesma produtora (CNPJ) |
| `titulo_cnpj` | 0,95 | mesmo título e mesma produtora, com um só CPB possível |
| `titulo_sem_cnpj` · `ambiguo` | 0,60 | outra produtora (homônimo provável) ou mais de um CPB: fora das análises |

O título sozinho deixou de valer como vínculo: na conferência com os contratos numerados,
título e produtora acertaram 2.208 de 2.230 (99%); título com outra produtora, 5 de 19.
O retorno da LAI passa a seguir a obra do seu contrato (`vw_retorno_contrato` traz a taxa
por contrato).

```bash
python importar_pontes_ancine.py                 # contrato × CPB e SALIC × CPB (conj. 11 e 10)
python importar_contratos_fsa.py                 # baixa os CSV da ANCINE
python importar_series_oca.py                    # público e salas por ano, dos anuários do OCA
python importar_listagens_ancine.py --listagem LISTAGEM.xlsx --scb SCB.xlsx
```

Se `importar_retorno_lai.py` for rodado de novo, rode `importar_contratos_fsa.py` em seguida.

## Listagens da ANCINE: três medidas de público

- `fato_lancamento_listagem`: filmes brasileiros lançados de 1995 a 2025 (OCA), com direção,
  produtoras, UF, máximo de salas, público e renda. Na mesa, acrescenta as obras que o arquivo
  por distribuidora não traz (`fonte_publico` declara a origem) e a UF das obras sem FSA.
- `fato_exibicao_scb`: longas exibidos de 04/01/2018 a 13/12/2026 (SCB, por LAI), com público,
  sessões e dias em exibição.
- `vw_publico_fontes`: o público das três fontes lado a lado, por CPB, sem soma nem correção.

## Mesa de recorte (tela inicial)

A tela **Explorar** é a mesa de recorte: parte de uma entidade da `fsa.db`
(contratos, obras, agentes, municípios), aplica um recorte e mostra a
frase-título, as cifras e as **faixas de ligação** — uma por base, com a parte do
recorte que encontra par nela pela chave indicada. Cada faixa tem um estado:
`factual` (contada), `fora` (a base está na Sonda, mas a mesa ainda não a lê: RIDAB)
ou `ausente` (nenhuma base aberta fecha o elo; o botão leva à fila de pedidos).
Toda a conta é feita na API (`sonda/mesa.py`); a tela só lê.

| Rota | O quê |
|---|---|
| `GET /api/mesa` | contagens por entidade e opções de filtro |
| `GET /api/recorte?entidade=&uf=&ano_de=&ano_ate=&tipo=&fomento=&chamada=&lig=&nivel=&municipio=&comfsa=&q=&ordem=&desc=&pagina=&grupo=&medida=` | o recorte: título, cifras, faixas, 50 linhas por página, agregação para o gráfico, ressalvas |
| `GET /api/recorte.csv?…` | o recorte inteiro em CSV, com a linha de fonte (base, sha256, recorte) |
| `GET /api/ficha/{entidade}/{id}` | um registro e o que as outras bases sabem dele; elos sem base vêm como `ausente` |
| `GET /api/busca?q=` | obra, produtora, CNPJ, CPB, contrato, município |
| `POST /api/recortes` · `GET /api/recortes/{id}` | salva a **receita** do recorte (não o resultado); o link refaz a leitura e avisa se a base mudou |
| `GET /api/pedidos` · `POST /api/pedidos` · `POST /api/pedidos/{id}/apoio` | fila pública de bases que faltam; o contato de quem pede nunca sai na API |

Regras: vínculo contrato→obra só com confiança ≥ 0,95; nada se soma entre bases;
ausência é nula, nunca zero. Recortes salvos e apoios são append-only no Postgres.
A página inicial (`#/inicio`, também pelo logo) apresenta o Observatório e leva à
mesa. O menu segue a ordem Explorar, Análises, Base de Dados (submenu com
Catálogo de bases, Cruzar bases e Pedidos de base) e Sobre (`#/sobre/agregadora`,
página técnica da agregadora). As análises prontas ficam em **Análises** (investimento × público, retorno
ao FSA por obra, desempenho das obras, receitas do FSA, distribuição territorial,
do contrato à exibição). **Cruzar bases** mostra as séries anuais cruzadas
(`GET /api/cruzar/series`, `sonda/cruzar.py`): receita bruta e retorno do FSA,
contratos, retorno da LAI por ano de lançamento, público e renda das obras,
alinhados pelo ano, com a razão entre duas séries. As telas de cruzamento sobre
dados de demonstração saíram da navegação; os endereços antigos levam às séries.
**Pedidos de base** aceita pedidos (`tipo=pedido`) e bases compartilhadas por
pesquisadores (`tipo=oferta`); pedidos já atendidos, como o retorno por obra,
saem da fila.

## Retorno ao FSA por obra (LAI)

A ANCINE informou, em resposta ao pedido de LAI **01481.000708/2026-13**, o retorno
ao FSA de cada contrato de investimento em longa-metragem de **01/01/2016 a
31/12/2025** (717 contratos, R$ 54,4 mi). A planilha bruta não vai para o
repositório; o script `importar_retorno_lai.py` a lê (ODS, sem dependências) e
grava na `fsa.db`:

- `fato_retorno_fsa_contrato` — uma linha por contrato, com o CPB da planilha e o
  `cpb_resolvido`: a obra conferida pelo título da bilheteria ou, quando o CPB da
  planilha é um "coringa" (o mesmo CPB em projetos distintos), pela ponte nº
  contrato → CPB. `metodo_vinculo` e `confianca` dizem como.
- `vw_retorno_obra` — uma linha por obra: retorno somado, FSA liberado (vínculo
  ≥ 0,95), público, renda, `taxa_retorno` (retorno ÷ liberado), retorno por
  espectador, retorno ÷ renda e `investimento_incompleto` (mais contratos com
  retorno do que contratos FSA ligados: a taxa sai inflada).

```bash
python importar_retorno_lai.py "Resposta LAI retorno FSA.ods" --db data/fsa.db
```

`GET /api/retorno` devolve as obras e a leitura da hipótese "filme caro e de muito
público retorna, em proporção, mais ao FSA?" (`sonda/retorno.py`): quadrantes pela
mediana de custo e de público, matriz de quartis, correlação de postos, leitura por
ano de lançamento e três variantes (só vínculo confirmado; com investimento
possivelmente incompleto; obras com FSA ausentes da planilha tratadas como zero).
A tela **Análises › Retorno ao FSA por obra** mostra essa leitura, a busca rápida,
a comparação lado a lado de até seis filmes (o endereço guarda a seleção), a
dispersão custo × taxa com o público no tamanho do ponto e a tabela com CSV.
A tela **Análises › Correlações do retorno ao FSA** (`GET /api/retorno/correlacoes`,
`sonda/correlacoes.py`) traz a matriz de correlações de postos, os coeficientes com a
outra medida constante (parciais), por ano e por variante do universo, com intervalo de
95%, e o caso *Arábia* × *Os Farofeiros* com a contagem de pares do mesmo ano. A prosa
da tela afirma sentidos conferidos por `tests/test_correlacoes.py`: se uma base nova
derrubar um deles, o teste falha e o texto precisa ser revisto.
Na mesa, as obras ganham o filtro `retorno=com|sem`, o grupo `porte` e as medidas
`taxa_retorno` e `retorno`.

Ressalvas: só constam retornos positivos (ausente ≠ zero comprovado); o retorno
inclui receitas fora das salas; obras recentes tiveram menos tempo para retornar;
valores correntes.

## Obras e o fundo

`GET /api/obras` — uma linha por obra (CPB): público e renda (fsa.db), FSA
contratado, liberado e em comercialização (vínculo seguro), valor captado por
incentivo fiscal (RIDAB, pelo nº SALIC) e circulação em salas (RIDAB, relatórios
diários: municípios, UFs, complexos no ano de pico, público fora das capitais).
Nada é somado entre bases; ausência é nula. Quando o público dos relatórios
diários passa do dobro do registrado na fsa.db, a obra sai com
`publico_verificar` — as duas medidas ficam lado a lado, nenhuma é corrigida.

`GET /api/fundo` — receitas do FSA por ano e fonte (Relatórios de Gestão, via
fsa.db), ao lado do contratado. Separa retorno das obras (investimentos) de
retorno de empréstimos (financiamento).

## Como rodar

```bash
pip install -r requirements-dev.txt

# 1. Postgres (um só serviço)
docker compose up -d db
export SONDA_DATABASE_URL=postgresql://sonda:sonda@localhost:5432/sonda

# 2. Coleta real (em rede aberta) OU fac-símile offline via seed
python coleta_real_mapas.py            # gera sonda_mapas_cinema_AAAA-MM-DD.json
python seed.py                         # esquema + ingestão + cruzamentos + 2 execuções

# 3. API (proveniência em toda resposta; docs em /docs)
uvicorn sonda.api:app --reload

# 4. Frontend: aponte o SondaApp.jsx ao cliente sonda_api_client.js
#    (VITE_SONDA_API=http://localhost:8000)
```

Ingerir um JSON coletado manualmente:

```bash
python -c "from sonda.ingest import ingerir_arquivo; \
  print(ingerir_arquivo('sonda_mapas_cinema_2026-05-02.json', 'mapa_cultural'))"
```

## Testes

```bash
pytest tests/ -q      # motor de cruzamento (DuckDB, sem banco)
```

## Deploy (Vercel + Neon)

Front e API no **mesmo projeto Vercel**: o app Vite é estático e a API FastAPI roda
como **função Python** (`api/index.py`), servida no próprio domínio em `/api/*`.
O Postgres é **gerenciado no Neon**. Nenhuma das sete decisões muda, só a topologia.

```
Vercel ─┬─ web/dist (SondaApp.jsx, estático)
        └─ /api/* → api/index.py (FastAPI + DuckDB)  ──▶  Neon (Postgres: JSONB, snapshots append-only)
                     │                                     
                     ├─ fsa.db: baixada da release no 1º uso, conferida pelo pin (/tmp)
                     └─ RIDAB: Parquet remoto (httpfs instalado em /tmp)
```

**1. Neon.** Pela integração da Vercel (Storage → Neon) ou criando o projeto no
Neon. A API lê `SONDA_DATABASE_URL` e, na falta dela, `DATABASE_URL`/`POSTGRES_URL`
(as que a integração cria). Use a connection string **pooled** (host com `-pooler`).

**2. Variáveis na Vercel** (Production e Preview): só `DATABASE_URL`, criada pela
integração Neon (ou cole a pooled). A `fsa.db` vem por padrão da release pública
deste repositório, conferida pelo pin; `SONDA_FSA_URL` só serve para trocar a fonte
(deixe sem definir: a URL e o pin mudam juntos no código, a cada versão da base).
`VITE_SONDA_API` não é necessária: sem ela, o front chama `/api` no próprio domínio.

**3. Esquema e dados iniciais.** Crie o segredo `SONDA_DATABASE_URL` no GitHub
(Settings → Secrets → Actions) e dispare o workflow **Seed do banco (manual)**.
Ele se recusa a rodar se o banco já tiver cruzamentos.

Arranque a frio medido localmente: 1,5–3 s na primeira chamada de cada rota de
leitura (download da FSA e da extensão httpfs); depois, ~0,03 s.

Alternativa sem Vercel para a API: o `Dockerfile` e o `fly.toml` continuam válidos
(`fly deploy --build-arg SONDA_FSA_URL=…`); aí defina `VITE_SONDA_API` e o CORS
(`SONDA_CORS_ORIGINS`, `SONDA_CORS_ORIGIN_REGEX`), desnecessário no mesmo domínio.

Variáveis em `.env.example`.

### Cron de ingestão

`.github/workflows/coleta.yml` roda toda segunda (06:00 UTC) e por disparo
manual: coleta do Mapa Cultural (`coleta_real_mapas.py`) e ingere como **novo
snapshot datado** — append-only, o histórico só cresce (decisões 6 e 7). O JSON
coletado é guardado como artefato (proveniência). Requer o segredo de
repositório **`SONDA_DATABASE_URL`** (a mesma connection string pooled do banco
gerenciado). Defina em *Settings → Secrets and variables → Actions*.

## Definição de pronto (README §9) — estado

- [x] Coleta com proveniência + fixity (`coleta_real_mapas.py`; fac-símile em `fixtures/`)
- [x] Postgres JSONB + primeiro snapshot datado imutável
- [x] FastAPI catálogo + cruzamento, **proveniência em toda resposta**
- [x] Cruzamento re-executável gerando ≥ 2 pontos de série temporal
- [x] Elo ausente com contrato de base faltante (pergunta no topo)
- [x] Cliente JS para o `SondaApp.jsx` apontar à API real
- [x] Nenhum antipadrão da §6 introduzido

> Nota honesta de proveniência: as `fixtures/` são fac-símiles de estrutura para
> teste offline (o sandbox não tem acesso a `mapas.cultura.gov.br`). Em rede
> aberta, `coleta_real_mapas.py` produz o envelope real, ingerível pelo mesmo
> pipeline.

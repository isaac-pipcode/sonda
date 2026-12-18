# Sonda

Identidade visual da Sonda (Observatório de Dados e Políticas do Audiovisual, UFF). A marca se chama **Espectro 1.0**. A interface da plataforma usa a variante **Espectro Claro**.

> Carbono ancora. Sinal interfere. Sonar lê.

## A tese em uma imagem

O isótipo é um diagrama do que a Sonda faz:

- **Oito linhas paralelas** são as bases agregadas. Ficam distintas e não se fundem, porque bases incomensuráveis não se somam.
- **Uma linha desviada, em Sinal**, é o dado que foge do esperado. Pode ser o achado ou a ausência; os dois são interferência.
- **O nó em anel** sobre a linha Sinal é o ponto de articulação.
- **A leitura vertical tracejada** é o ato de sondar: o corte que atravessa as bases. O tracejado é também o código de incompletude em toda a interface.

As três linhas vizinhas de cada lado também se curvam, com amplitude decrescente. A interferência perturba o entorno; ela não é um evento isolado.

## Logotipo

Os arquivos estão em `svg/` (vetor) e `png/` (raster, 2×). O wordmark e a assinatura institucional são contornos vetoriais: não dependem de fonte instalada e não devem ser recompostos com texto vivo.

| Peça | Uso |
| --- | --- |
| `assinatura-horizontal-*` | Isótipo, SONDA e a linha "Observatório de Dados e Políticas do Audiovisual". Capas, documentos e rodapés institucionais. |
| `assinatura-vertical-*` | Versão empilhada, para formatos quadrados ou estreitos. |
| `wordmark-horizontal-*` | Isótipo e SONDA, sem a linha institucional. Cabeçalho do app, gráficos e tamanhos em que a linha ficaria ilegível. |
| `isotipo-*` | Só o símbolo: avatar, favicon, selo, marca d'água. |

O sufixo indica o fundo para o qual cada versão foi feita:

- `-claro` vai sobre Pergaminho ou branco.
- `-escuro` vai sobre Carbono.
- `-mono-carbono` e `-mono-osso` são de uma só cor, para gravação, carimbo ou impressão a um tom.

Todas as versões têm fundo transparente. As exceções, com quadrado de fundo, são `isotipo-*-fundo` e o `favicon`.

**Regras**

- **Área de proteção.** Mantenha em volta da marca um espaço livre igual à altura do anel com o seu traço; nos arquivos, esse espaço já é a margem de 40 unidades.
- **Tamanho mínimo.** A assinatura horizontal com a linha institucional pede pelo menos 240 px de largura (60 mm impressa). Abaixo disso, use o wordmark. O isótipo pede pelo menos 24 px; de 32 px para baixo, use o `favicon`, que tem traço reforçado.
- **O "O" em Sinal** é o nó que interfere e assina a marca. Nas versões coloridas ele é sempre Sinal; nas monocromáticas, da mesma cor do resto.
- **Não faça:**
  - trocar a ordem ou a cor das linhas;
  - mover a linha Sinal para outra posição;
  - preencher o anel;
  - pôr a marca colorida sobre foto ou sobre fundo de média luminosidade (use a mono);
  - distorcer, aplicar sombra ou contorno;
  - escrever SONDA com outra fonte.

## Cor

A cor é semântica, não decorativa: cada cor tem uma função fixa, para que a leitura aprendida numa tela valha em todas.

| Cor | HEX | Papel |
| --- | --- | --- |
| Carbono | `#0E1116` | Âncora. Fundo escuro; tinta no tema claro. |
| Sinal | `#FF3D2E` | Interferência: o achado e a ausência. É sempre o que desvia do fluxo. Nunca ornamento. |
| Sonar | `#00C2A8` | Leitura: o dado derivado, a ligação efetiva entre bases. |
| Osso | `#F2EEE5` | Texto e superfícies sobre Carbono. |
| Pergaminho | `#FAF7F0` | Chão claro, papel de trabalho. |
| Sedimento | `#6B6A66` | Estrutura neutra: linhas de fundo, dado em repouso. |

**Regra do vermelho.** Sinal aparece só onde há algo que desvia: um achado em foco, um elo ausente, um alerta. O botão principal é Carbono, não Sinal. Se uma tela tem vermelho em mais de um papel, o vermelho deixou de significar.

**Texto.** Sinal puro (`sinal`) tem 3,3:1 sobre o Pergaminho e não serve como texto em fundo claro; use `sinal-texto` (`#C42A1E`, 5,3:1). Da mesma forma, o Sonar da marca é claro demais para texto no tema claro; use `sonar-texto` (`#076B5B`, 6,0:1). No tema escuro, `sinal-texto` é `#FF6B5E` e `sonar-texto` é o próprio Sonar. Os pares de texto dos dois temas foram medidos e passam em 4,5:1.

**Temas.**
- **Espectro Claro** é o padrão da plataforma, para leitura longa: Pergaminho como chão, cartões brancos, Carbono como tinta.
- **Espectro** é o tema de Carbono: usa a marca no fundo escuro e serve a peças, capas, card social e cabeçalho institucional.

### Cor em gráficos

Os gráficos usam uma paleta própria, validada para daltonismo (separação ΔE ≥ 20 entre séries), faixa de luminosidade e contraste nos dois temas:

- **`dado-fsa`** (azul `#2a78d6`) e **`dado-ridab`** (verde-água `#1baf7a`) identificam as duas bases e são sempre as mesmas, em qualquer gráfico. `dado-ridab` fica abaixo de 3:1 no fundo claro, por isso leva rótulo direto.
- **`dado-destaque`** (Sinal) marca o único elemento em foco. O resto vai em **`dado-contexto`** (cinza).
- Barras divergentes usam azul ↔ **`dado-negativo`** (`#e34948`), com o zero marcado.
- As rampas sequenciais `rampa-azul-1…5` (fomento) e `rampa-aqua-1…5` (salas) têm luminosidade monotônica: a ordem se lê sem depender do matiz. O primeiro passo fica a 2:1 do fundo claro.

Regras de gráfico:
- um eixo por gráfico;
- o título é a leitura do achado, não o nome da variável;
- valores no tooltip ou na leitura, não escritos sobre cada barra;
- uma tabela equivalente ao alcance;
- a fonte sempre no rodapé.

## Tipografia

Três vozes, uma para cada registro:

| Família | Registro | Uso |
| --- | --- | --- |
| **Archivo** (400–800) | institucional | Wordmark (800, em contorno), títulos e toda a interface. |
| **Newsreader** (400, 600, itálico) | reflexivo | Prosa de leitura, descrições e perguntas de pesquisa (itálico). |
| **IBM Plex Mono** (400–500) | probatório | Proveniência, ids, hashes, datas e a linha institucional da marca. |

Separar as vozes é manter visível a diferença entre afirmar, interpretar e comprovar. A mono é a "marca d'água de origem": o que aparece nela é metadado, nunca conteúdo.

Na interface, o piso é 14 px, o corpo fica em 16–18 px e o título de página em 44 px. As fontes estão em `fontes/`, com as licenças; as três são livres (SIL Open Font License 1.1).

## Forma e espaço

- **Espaço.** Escala de 8 px (8, 16, 24, 32, 48, 64). Cartões com 32 px de respiro interno e 24 px entre si; seções separadas por 48 a 64 px.
- **Cantos.** 10 px em campos e botões, 16 px em cartões, pílula em chips de tipo.
- **Alvos.** 48 px de altura nos controles, nunca menos de 44.
- **Foco.** Contorno de 3 px em `tinta`, com 2 px de folga, em todo controle.
- **Bordas, não sombras.** Superfícies se separam por `borda`. Não há sombras na identidade.

## Componentes de assinatura

- **Bloco de proveniência.** Em mono e iniciado por "↳", aparece sob todo dado: fonte, versão, data de consulta e hash. Nenhum número aparece sem ele ao alcance.
- **Tracejado = ausência.** Contorno tracejado em `sinal-texto` marca o elo que não fecha, a base faltante ou o ano "em aberto".
- **Chips de tipo.** O tipo se diz por forma e por palavra, nunca só pela cor: ● ligado (`fundo-leitura` / `sonar-texto`), ○ órfão (`fundo-achado` / `sinal-texto`), ┄ ausente (tracejado), ◇ derivado (`superficie-2`).
- **Cartão de base.** Borda superior na cor da base e rótulo mono do regime. Os cartões nunca se fundem num gradiente: a separação visual é a separação ontológica.

## Aplicações

Exemplos renderizados ficam em `aplicacoes/`; os modelos HTML que os geram estão em `aplicacoes/fonte/`:

- **card social** (1200 × 630, Carbono);
- **capa de apresentação** (1920 × 1080, Pergaminho com bloco Carbono);
- **gráfico com assinatura** (o rodapé de fonte em mono e o wordmark);
- **cabeçalho do app** (nas duas versões);
- **avatar** (1080 × 1080);
- **assinatura de e-mail** (com o nome e o endereço a preencher).

Os favicons (32, 180 e 512 px) estão em `png/`.

## Voz

- Português do Brasil, direto. Frases que dizem o que o dado mostra ("O filme brasileiro caiu a 1,4% do público em 2021"), não o que a tela contém.
- A ausência se nomeia como ausência: "sem dado", "não informado". Nunca zero.
- Toda ressalva fica ao lado do número a que se refere, não escondida num rodapé genérico.
- Não se somam bases distintas, e o texto não sugere que se somem.

## Origem e pendências

Este sistema foi montado a partir do Guia de Design (documento 04 da Sonda), dos tokens `sonda_design_tokens.js`, do sistema Espectro Claro e da paleta de dados validada na revisão de gráficos.

O isótipo foi **redesenhado em vetor** a partir da matriz raster do guia; não havia arquivo vetorial original.

Pendências:
- **Wordmark.** O lockup original parece composto numa grotesca de largura normal. Aqui ele foi refeito em Archivo 800, como o guia especifica, e o app hoje usa Archivo condensada (72%). Convém decidir uma versão só.
- **Isótipo do app.** O app ainda desenha um isótipo próprio, com 7 linhas, nó cheio e leitura em Sonar. Deve passar a usar o arquivo oficial.
- **Cores do app.** O app usa `#00796B` para o Sonar de texto e fundo branco. Este sistema propõe `#076B5B` e Pergaminho, conforme o Espectro Claro.

## Arquivos deste pacote

| Pasta | Conteúdo |
| --- | --- |
| `svg/` | isótipo, wordmark e assinaturas (horizontal e vertical) em claro, escuro e mono; favicon |
| `png/` | as mesmas peças em PNG 2×, isótipo 128 e 1024 px, favicons 32/180/512 |
| `tokens/` | `sonda.css` (variáveis CSS e @font-face), `sonda.json`, `sonda_design_tokens.js` (tokens originais) |
| `fontes/` | Archivo, Newsreader e IBM Plex Mono em woff2, com as licenças OFL |
| `aplicacoes/` | card social, capa de apresentação, gráfico com assinatura, cabeçalho do app, avatar, assinatura de e-mail |
| `fonte/` | `gerar_marca.py` (redesenha os SVGs) e `renderizar.cjs` (gera os PNGs) |

Para regerar: `python3 marca/fonte/gerar_marca.py <fontes fontsource> marca/svg` e, de dentro de `marca/`, `node fonte/renderizar.cjs` (requer fonttools e Playwright).

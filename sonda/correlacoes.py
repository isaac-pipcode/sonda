"""Correlações do retorno ao FSA: a taxa de retorno, o FSA liberado e o público.

Parte do mesmo universo da leitura principal de `retorno.py` (obras lançadas de 2016
a 2023, com retorno informado, FSA liberado e bilheteria) e responde a três perguntas:

  1. Como as medidas variam juntas? Matriz de correlações de postos (Spearman).
  2. A associação entre FSA liberado e taxa se mantém entre obras de público
     equivalente? Correlação PARCIAL de postos, por ano e em cada variante do universo.
  3. Com que frequência a obra com menos FSA e menos público teve a taxa maior?
     Contagem de pares de obras do mesmo ano, a partir do caso Arábia × Os Farofeiros.

Por que postos: retorno, público e FSA têm distribuição muito assimétrica (poucas obras
concentram os valores); trocar o valor pela posição evita que elas decidam o resultado.

O intervalo de 95% usa a transformação de Fisher com o erro-padrão de Bonett e Wright
(2000), √((1 + r²/2) / (n − 3 − k)), em que k é o número de medidas mantidas constantes.
Sem dependências além da biblioteca padrão: roda na função da Vercel.
"""
from __future__ import annotations

import math
import sqlite3
from typing import Optional, Sequence

from . import fsa, retorno

FSA, PUBLICO, TAXA, ANO = "fsa_liberado", "publico", "taxa_retorno", "ano_lancamento"
MEDIDAS = (FSA, "max_salas", PUBLICO, "renda", "retorno_fsa", TAXA)
CASO = ("B1700085300000", "B1700611000000")   # Arábia e Os Farofeiros
ANO_CASO = 2018
N_MIN = 10


def disponivel(con: Optional[sqlite3.Connection] = None) -> bool:
    """A base tem o retorno por obra (LAI) e a listagem de lançamentos?"""
    fechar = con is None
    con = con or fsa._conn_sqlite()
    try:
        n = con.execute("SELECT COUNT(*) FROM sqlite_master WHERE name IN ('vw_retorno_obra', 'fato_lancamento_listagem')").fetchone()[0]
        return n == 2
    finally:
        if fechar:
            con.close()


# ───────────────────────── estatística ─────────────────────────

def _pearson(a: Sequence[float], b: Sequence[float]) -> Optional[float]:
    ma, mb = math.fsum(a) / len(a), math.fsum(b) / len(b)
    num = math.fsum((x - ma) * (y - mb) for x, y in zip(a, b))
    den = math.sqrt(math.fsum((x - ma) ** 2 for x in a) * math.fsum((y - mb) ** 2 for y in b))
    return num / den if den else None


def _parcial(postos: dict[str, list[float]], x: str, y: str, z: Sequence[str]) -> Optional[float]:
    """Correlação entre x e y descontadas as medidas em z (fórmula recursiva)."""
    if not z:
        return _pearson(postos[x], postos[y])
    *resto, w = z
    xy, xw, yw = (_parcial(postos, a, b, resto) for a, b in ((x, y), (x, w), (y, w)))
    if xy is None or xw is None or yw is None:
        return None
    den = math.sqrt((1 - xw ** 2) * (1 - yw ** 2))
    return (xy - xw * yw) / den if den > 1e-12 else None


def correlacao(obras: list[dict], x: str, y: str, constantes: Sequence[str] = ()) -> dict:
    """Correlação de postos entre x e y, com as `constantes` descontadas, e IC de 95%."""
    L = [o for o in obras if all(o.get(k) is not None for k in (x, y, *constantes))]
    n, vazio = len(L), {"r": None, "de": None, "ate": None}
    if n < N_MIN:
        return {"n": n, **vazio}
    r = _parcial({k: retorno._postos([o[k] for o in L]) for k in (x, y, *constantes)}, x, y, constantes)
    if r is None:
        return {"n": n, **vazio}
    if abs(r) >= 1 - 1e-12:
        return {"n": n, "r": round(r, 3), "de": round(r, 3), "ate": round(r, 3)}
    ep = math.sqrt((1 + r * r / 2) / (n - 3 - len(constantes)))
    f = math.atanh(r)
    return {"n": n, "r": round(r, 3), "de": round(math.tanh(f - 1.96 * ep), 3), "ate": round(math.tanh(f + 1.96 * ep), 3)}


def _coeficientes(L: list[dict], com_ano: bool = True) -> dict:
    """Os coeficientes com a taxa: simples, e com a outra medida (e o ano) constantes."""
    res = {
        "n": len(L),
        "taxa_fsa": correlacao(L, TAXA, FSA), "taxa_publico": correlacao(L, TAXA, PUBLICO),
        "taxa_fsa_mantido_publico": correlacao(L, TAXA, FSA, (PUBLICO,)),
        "taxa_publico_mantido_fsa": correlacao(L, TAXA, PUBLICO, (FSA,)),
    }
    if com_ano:
        res["taxa_fsa_mantidos_publico_ano"] = correlacao(L, TAXA, FSA, (PUBLICO, ANO))
        res["taxa_publico_mantidos_fsa_ano"] = correlacao(L, TAXA, PUBLICO, (FSA, ANO))
    return res


def pares(obras: list[dict]) -> dict:
    """Entre os pares de obras em que uma tem menos FSA E menos público que a outra,
    em quantos a de menos FSA e menos público teve a taxa MAIOR?"""
    total = maior = 0
    for a in obras:
        for b in obras:
            if a[FSA] < b[FSA] and a[PUBLICO] < b[PUBLICO]:
                total += 1
                maior += a[TAXA] > b[TAXA]
    return {"pares": total, "taxa_maior": maior, "parte": round(maior / total, 4) if total else None}


def _posicoes(obras: list[dict], medida: str) -> dict[str, int]:
    """Posição de cada obra na medida (1 = maior valor; empates dividem a melhor posição)."""
    vs = [o[medida] for o in obras]
    return {o["cpb"]: 1 + sum(v > o[medida] for v in vs) for o in obras}


# ───────────────────────── leitura ─────────────────────────

RESSALVAS = [
    "A correlação descreve como as medidas variam juntas; não demonstra que uma cause a outra.",
    "A planilha da LAI só traz contratos com retorno positivo. As obras com FSA que não constam dela ficam fora da "
    "leitura principal e entram com retorno zero em uma das variantes.",
    "A taxa de retorno tem o FSA liberado no denominador. Parte da associação negativa entre as duas medidas decorre "
    "dessa construção: se o retorno cresce menos que o investimento, a taxa diminui.",
    "FSA liberado é o investimento do fundo na obra, não o orçamento total, que a base não registra.",
    "O retorno inclui receitas fora das salas (licenciamento, TV, VoD), que a planilha não discrimina e que o público "
    "em salas não mede.",
    "Obras recentes tiveram menos anos para retornar dentro da janela 2016–2025. A comparação por ano e a coluna com o "
    "ano constante tratam desse efeito.",
    "Os intervalos de 95% supõem obras independentes; obras da mesma produtora ou distribuidora podem não ser.",
    "As cláusulas de retorno de cada contrato e a ordem de recuperação das despesas não constam da base.",
    "Valores em R$ correntes, não deflacionados.",
]


def calcular(con: Optional[sqlite3.Connection] = None) -> dict:
    """Tudo que a tela "Correlações do retorno ao FSA" precisa, numa conexão só."""
    fechar = con is None
    con = con or fsa._conn_sqlite()
    try:
        L = [o for o in retorno.obras(con) if retorno._no_teste(o)]
        ausentes = retorno._sem_retorno_informado(con)
        salas = dict(con.execute("SELECT cpb, max_salas FROM fato_lancamento_listagem WHERE cpb IS NOT NULL"))
        distribuidora = dict(con.execute("SELECT cpb, publico FROM fato_bilheteria_distribuidora WHERE principal = 1"))
    finally:
        if fechar:
            con.close()
    for o in L:
        o["max_salas"] = salas.get(o["cpb"])

    matriz = [{"x": a, "y": b, **correlacao(L, a, b)} for i, a in enumerate(MEDIDAS) for b in MEDIDAS[i + 1:]]
    variantes = {
        "principal": L,
        "so_vinculo_confirmado": [o for o in L if (o["confianca_min"] or 0) >= 1.0],
        "ausentes_zero": L + ausentes,
        "publico_distribuidora": [{**o, PUBLICO: distribuidora[o["cpb"]]} for o in L if distribuidora.get(o["cpb"]) is not None],
        "lancadas_2016_2019": [o for o in L if o[ANO] <= 2019],
        "lancadas_2020_2023": [o for o in L if o[ANO] >= 2020],
    }
    por_ano = []
    for ano in range(retorno.ANO_DE, retorno.ANO_ATE + 1):
        do_ano = [o for o in L if o[ANO] == ano]
        por_ano.append({"ano": ano, **_coeficientes(do_ano, com_ano=False), **pares(do_ano)})

    do_caso = [o for o in L if o[ANO] == ANO_CASO]
    pos = {m: _posicoes(do_caso, m) for m in (FSA, PUBLICO, "renda", "retorno_fsa", TAXA)}
    caso = [{"cpb": c, "posicoes": {m: pos[m][c] for m in pos}} for c in CASO if c in pos[FSA]]

    soma = {k: sum(a[k] for a in por_ano) for k in ("pares", "taxa_maior")}
    chaves = ("cpb", "obra", ANO, FSA, PUBLICO, "renda", "retorno_fsa", TAXA, "max_salas")
    return {
        "universo": {"n": len(L), "ano_de": retorno.ANO_DE, "ano_ate": retorno.ANO_ATE, "ausentes": len(ausentes)},
        "obras": [{k: o[k] for k in chaves} for o in L],
        "matriz": matriz,
        "retorno_absoluto": {"fsa_mantido_publico": correlacao(L, "retorno_fsa", FSA, (PUBLICO,)),
                             "publico_mantido_fsa": correlacao(L, "retorno_fsa", PUBLICO, (FSA,))},
        "variantes": {k: _coeficientes(v) for k, v in variantes.items()},
        "por_ano": por_ano,
        "pares_mesmo_ano": {**soma, "parte": round(soma["taxa_maior"] / soma["pares"], 4) if soma["pares"] else None},
        "caso": {"ano": ANO_CASO, "n": len(do_caso), "obras": caso},
        "ressalvas": RESSALVAS,
    }

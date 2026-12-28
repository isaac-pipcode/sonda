"""Retorno ao FSA por obra — e a pergunta: obras com FSA liberado e público acima das
medianas retornam, em proporção, mais ao fundo do que obras com ambos até as medianas?

Fonte do retorno: resposta da ANCINE ao pedido de LAI 01481.000708/2026-13
(`fato_retorno_fsa_contrato`, consolidada por obra em `vw_retorno_obra`). O
investimento é o FSA liberado na obra (fato_contrato_serie, vínculo ≥ 0,95); público
e renda vêm de fato_bilheteria (listagem do OCA/ANCINE; na falta dela, SCB ou arquivo por distribuidora).

Medida central: TAXA DE RETORNO = retorno ao FSA (2016–2025) ÷ FSA liberado na obra.
"Proporcional maior" na hipótese significa taxa maior, não retorno absoluto maior.

Escolhas declaradas (vão também nas ressalvas da resposta):
  · universo: obras com retorno informado, investimento ligado e bilheteria, lançadas
    de 2016 a 2023 (a janela de retorno começa em 2016; 2024–25 ainda não amadureceram);
  · grupos = acima de / até a mediana do FSA liberado, cruzado com acima de / até a
    mediana do público (rótulos literais, sem adjetivos);
  · a taxa agregada de um grupo é Σ retorno ÷ Σ liberado (pesa pelo tamanho); a
    mediana descreve a obra típica; as duas vão lado a lado;
  · sensibilidade: obras com FSA e bilheteria no mesmo período que NÃO constam da
    planilha entram com retorno zero (a planilha só lista retorno positivo).
Sem dependências além da biblioteca padrão: roda na função da Vercel.
"""
from __future__ import annotations

import math
import sqlite3
import statistics
from typing import Optional

from . import fsa

ANO_DE, ANO_ATE = 2016, 2023
CONFIANCA_MIN = 0.8


def disponivel(con: Optional[sqlite3.Connection] = None) -> bool:
    """A base tem a tabela da LAI? (versões antigas da fsa.db não têm)."""
    fechar = con is None
    con = con or fsa._conn_sqlite()
    try:
        return con.execute("SELECT 1 FROM sqlite_master WHERE name = 'vw_retorno_obra'").fetchone() is not None
    finally:
        if fechar:
            con.close()


def obras(con: Optional[sqlite3.Connection] = None) -> list[dict]:
    """Todas as obras com retorno informado (uma linha por CPB), com as razões."""
    fechar = con is None
    con = con or fsa._conn_sqlite()
    try:
        cur = con.execute("SELECT * FROM vw_retorno_obra ORDER BY retorno_fsa DESC")
        cols = [c[0] for c in cur.description]
        return [dict(zip(cols, r)) for r in cur.fetchall()]
    finally:
        if fechar:
            con.close()


def _sem_retorno_informado(con: sqlite3.Connection) -> list[dict]:
    """Obras com FSA liberado e bilheteria, lançadas no período, ausentes da planilha."""
    cur = con.execute("""
        SELECT s.cpb, b.titulo AS obra, b.ano_lancamento, b.publico, b.renda, SUM(s.valor_liberado) AS fsa_liberado
        FROM fato_contrato_serie s JOIN fato_bilheteria b ON b.cpb = s.cpb
        WHERE s.cpb_score >= 0.95 AND b.ano_lancamento BETWEEN ? AND ?
          AND s.cpb NOT IN (SELECT cpb FROM vw_retorno_obra)
        GROUP BY s.cpb HAVING SUM(s.valor_liberado) > 0""", (ANO_DE, ANO_ATE))
    cols = [c[0] for c in cur.description]
    return [{**dict(zip(cols, r)), "retorno_fsa": 0.0, "taxa_retorno": 0.0} for r in cur.fetchall()]


# ───────────────────────── estatística mínima ─────────────────────────

def _postos(xs: list[float]) -> list[float]:
    ordem = sorted(range(len(xs)), key=lambda i: xs[i])
    p = [0.0] * len(xs)
    i = 0
    while i < len(ordem):
        j = i
        while j + 1 < len(ordem) and xs[ordem[j + 1]] == xs[ordem[i]]:
            j += 1
        for k in range(i, j + 1):
            p[ordem[k]] = (i + j) / 2 + 1
        i = j + 1
    return p


def spearman(xs: list[float], ys: list[float]) -> Optional[float]:
    """Correlação de postos de Spearman (empates pela média dos postos)."""
    if len(xs) < 3:
        return None
    a, b = _postos(xs), _postos(ys)
    ma, mb = statistics.fmean(a), statistics.fmean(b)
    num = sum((x - ma) * (y - mb) for x, y in zip(a, b))
    den = math.sqrt(sum((x - ma) ** 2 for x in a) * sum((y - mb) ** 2 for y in b))
    return round(num / den, 3) if den else None


def _quartil(v: float, cortes: list[float]) -> int:
    return sum(v > c for c in cortes)


def _resumo(grupo: list[dict]) -> dict:
    lib = sum(o["fsa_liberado"] for o in grupo)
    ret = sum(o["retorno_fsa"] for o in grupo)
    return {"n": len(grupo), "fsa_liberado": round(lib, 2), "retorno_fsa": round(ret, 2),
            "taxa_agregada": round(ret / lib, 4) if lib else None,
            "taxa_mediana": round(statistics.median(o["taxa_retorno"] for o in grupo), 4) if grupo else None}


def _analise(L: list[dict]) -> dict:
    """Correlações, quadrantes (FSA liberado × público) e a matriz de quartis de um universo."""
    if len(L) < 8:
        return {"n": len(L)}
    m_inv = statistics.median(o["fsa_liberado"] for o in L)
    m_pub = statistics.median(o["publico"] for o in L)
    quad = {
        "liberado_acima_publico_acima": [o for o in L if o["fsa_liberado"] > m_inv and o["publico"] > m_pub],
        "liberado_acima_publico_ate": [o for o in L if o["fsa_liberado"] > m_inv and o["publico"] <= m_pub],
        "liberado_ate_publico_acima": [o for o in L if o["fsa_liberado"] <= m_inv and o["publico"] > m_pub],
        "liberado_ate_publico_ate": [o for o in L if o["fsa_liberado"] <= m_inv and o["publico"] <= m_pub],
    }
    q_inv = statistics.quantiles([o["fsa_liberado"] for o in L], n=4)
    q_pub = statistics.quantiles([o["publico"] for o in L], n=4)
    celulas: dict[tuple[int, int], list[dict]] = {}
    for o in L:
        celulas.setdefault((_quartil(o["fsa_liberado"], q_inv), _quartil(o["publico"], q_pub)), []).append(o)
    matriz = [[{**_resumo(celulas.get((i, j), [])), "q_inv": i + 1, "q_pub": j + 1} for j in range(4)] for i in range(4)]
    por_inv = [_resumo([o for o in L if _quartil(o["fsa_liberado"], q_inv) == i]) for i in range(4)]
    por_pub = [_resumo([o for o in L if _quartil(o["publico"], q_pub) == j]) for j in range(4)]
    return {
        "n": len(L), "mediana_fsa_liberado": m_inv, "mediana_publico": m_pub,
        "cortes_fsa_liberado": [round(c, 2) for c in q_inv], "cortes_publico": [round(c, 1) for c in q_pub],
        "spearman_taxa_x_investimento": spearman([o["fsa_liberado"] for o in L], [o["taxa_retorno"] for o in L]),
        "spearman_taxa_x_publico": spearman([o["publico"] for o in L], [o["taxa_retorno"] for o in L]),
        "spearman_taxa_x_publico_por_real": spearman([o["publico"] / o["fsa_liberado"] for o in L], [o["taxa_retorno"] for o in L]),
        "total": _resumo(L),
        "quadrantes": {k: _resumo(v) for k, v in quad.items()},
        "por_quartil_investimento": por_inv, "por_quartil_publico": por_pub,
        "matriz_investimento_x_publico": matriz,
    }


def _no_teste(o: dict) -> bool:
    """A obra entra na leitura principal da hipótese?"""
    return bool(o["fsa_liberado"] and o["fsa_liberado"] > 0 and o["publico"] is not None
                and o["ano_lancamento"] and ANO_DE <= o["ano_lancamento"] <= ANO_ATE
                and (o["confianca_min"] or 0) >= CONFIANCA_MIN and not o.get("investimento_incompleto"))


def painel(con: Optional[sqlite3.Connection] = None) -> dict:
    """Tudo que a tela "Retorno por filme" precisa: as obras (marcadas se entram no
    teste) e a leitura da hipótese. Uma conexão só."""
    fechar = con is None
    con = con or fsa._conn_sqlite()
    try:
        lista = [{**o, "no_teste": _no_teste(o)} for o in obras(con)]
        return {"obras": lista, "hipotese": hipotese(con)}
    finally:
        if fechar:
            con.close()


def hipotese(con: Optional[sqlite3.Connection] = None) -> dict:
    """Testa a hipótese no universo principal e na sensibilidade (ausentes = zero)."""
    fechar = con is None
    con = con or fsa._conn_sqlite()
    try:
        todas = obras(con)
        ausentes = _sem_retorno_informado(con)
    finally:
        if fechar:
            con.close()
    base = [o for o in todas
            if o["fsa_liberado"] and o["fsa_liberado"] > 0 and o["publico"] is not None
            and o["ano_lancamento"] and ANO_DE <= o["ano_lancamento"] <= ANO_ATE
            and (o["confianca_min"] or 0) >= CONFIANCA_MIN]
    incompletas = [o for o in base if o.get("investimento_incompleto")]
    base = [o for o in base if not o.get("investimento_incompleto")]
    confirmadas = [o for o in base if (o["confianca_min"] or 0) >= 1.0]
    por_ano = []
    for ano in range(ANO_DE, ANO_ATE + 1):
        L = [o for o in base if o["ano_lancamento"] == ano]
        if L:
            por_ano.append({"ano": ano, **_resumo(L),
                            "spearman_taxa_x_investimento": spearman([o["fsa_liberado"] for o in L], [o["taxa_retorno"] for o in L]),
                            "spearman_taxa_x_publico": spearman([o["publico"] for o in L], [o["taxa_retorno"] for o in L])})
    return {
        "universo": {"ano_de": ANO_DE, "ano_ate": ANO_ATE, "confianca_min": CONFIANCA_MIN,
                     "obras_com_retorno_informado": len(todas), "obras_no_teste": len(base),
                     "obras_com_investimento_incompleto": len(incompletas),
                     "obras_fsa_sem_retorno_informado": len(ausentes)},
        "principal": _analise(base),
        "so_vinculo_confirmado": _analise(confirmadas),
        "com_investimento_incompleto": _analise(base + incompletas),
        "sensibilidade_ausentes_zero": _analise(base + ausentes),
        "por_ano": por_ano,
        "ressalvas": RESSALVAS,
    }


RESSALVAS = [
    "Retorno ao FSA de 01/01/2016 a 31/12/2025, informado pela ANCINE (LAI 01481.000708/2026-13); "
    "retornos anteriores a 2016 não entram.",
    "A planilha só traz contratos com retorno positivo: obra ausente é 'não consta', não zero comprovado. "
    "A sensibilidade trata as ausentes como zero.",
    "O retorno inclui receitas fora das salas (licenciamento, TV, VoD): em parte das obras supera a renda bruta em salas.",
    "Taxa de retorno = retorno ÷ FSA liberado na obra (produção, comercialização e suporte automático somados).",
    "Obras recentes tiveram menos tempo para retornar: o teste para em 2023 e há uma leitura por ano de lançamento.",
    "Vínculo contrato→obra conferido pelo título e pela ponte nº contrato→CPB; CPBs 'coringa' da planilha "
    "(o mesmo CPB em projetos distintos) ficam sem obra quando não há outra pista.",
    "A série de contratos do FSA não traz número de contrato: quando a planilha tem mais contratos com retorno "
    "do que os ligados à obra, o investimento pode estar incompleto. Essas obras saem da leitura principal "
    "e voltam numa variante à parte.",
    "Valores em R$ correntes, não deflacionados.",
]

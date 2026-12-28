"""Cruzar bases — séries anuais da fsa.db alinhadas pelo ano, para leitura conjunta.

Cada variável vem de uma base e tem a sua unidade, a sua cobertura e o seu
sentido de "ano" (ano da receita, do contrato ou do lançamento da obra). Nada é
somado entre bases: a tela põe as séries lado a lado e calcula, quando pedida, a
razão entre duas delas no mesmo ano. Ano sem dado é nulo, nunca zero.

Bases:
  · fato_receita              — receitas do FSA por fonte (Relatórios de Gestão, OCR)
  · fato_contrato_serie       — contratos do FSA (ANCINE, conj. 22)
  · fato_bilheteria           — público e renda das obras brasileiras lançadas em sala (OCA, SCB e conj. 28)
  · fato_retorno_fsa_contrato — retorno ao FSA por contrato, 2016–2025 (LAI 01481.000708/2026-13)
"""
from __future__ import annotations

import sqlite3
from typing import Optional

from . import fsa, retorno
from .fundo import GRUPOS

MI = 1_000_000

# id → (rótulo, unidade, base, sentido do ano, nota)
VARIAVEIS: dict[str, tuple[str, str, str, str, str]] = {
    "receita_total": ("Receita bruta do FSA", "R$ mi", "Relatórios de Gestão do FSA", "ano da receita",
                      "Todas as fontes de receita do fundo; extraída por OCR, só 2019–2024."),
    "condecine": ("Receita da Condecine", "R$ mi", "Relatórios de Gestão do FSA", "ano da receita",
                  "Todas as modalidades da Condecine (Teles, título, remessa etc.)."),
    "retorno_obras": ("Retorno das obras (investimentos)", "R$ mi", "Relatórios de Gestão do FSA", "ano da receita",
                      "O que as obras devolveram ao fundo no ano, segundo o Relatório de Gestão."),
    "retorno_emprestimos": ("Retorno de empréstimos (financiamento)", "R$ mi", "Relatórios de Gestão do FSA",
                            "ano da receita", "Amortização de financiamentos: mecanismo distinto do investimento em obras."),
    "fsa_contratado": ("FSA contratado", "R$ mi", "ANCINE, conj. 22", "ano do contrato",
                       "Todas as linhas do FSA, reembolsáveis ou não."),
    "fsa_liberado": ("FSA liberado", "R$ mi", "ANCINE, conj. 22", "ano do contrato",
                     "Valor efetivamente liberado dos contratos firmados no ano."),
    "contratos": ("Contratos do FSA", "contratos", "ANCINE, conj. 22", "ano do contrato", ""),
    "retorno_lai_coorte": ("Retorno ao FSA dos longas lançados no ano (2016–2025)", "R$ mi",
                           "ANCINE, LAI 01481.000708/2026-13", "ano de lançamento da obra",
                           "Coorte: o retorno acumulado de 2016 a 2025 das obras lançadas naquele ano, "
                           "não o que entrou no fundo no ano. Só retornos positivos."),
    "publico_brasileiras": ("Público das obras brasileiras", "milhões", "ANCINE (OCA, SCB e conj. 28)", "ano de lançamento da obra",
                            "Público total de cada obra, atribuído ao ano em que ela estreou. 2026: SCB, até 13/12."),
    "publico_fsa": ("Público das obras com FSA", "milhões", "ANCINE (OCA, SCB, conj. 28 e 22)", "ano de lançamento da obra",
                    "Obras com contrato do FSA ligado com confiança ≥ 0,95."),
    "renda_brasileiras": ("Renda das obras brasileiras em salas", "R$ mi", "ANCINE (OCA e conj. 28)", "ano de lançamento da obra",
                          "Renda bruta de bilheteria, atribuída ao ano de estreia. Sem 2026: o SCB não informa renda."),
    "obras_lancadas": ("Obras brasileiras lançadas em sala", "obras", "ANCINE (OCA e conj. 28)", "ano de lançamento da obra", ""),
}

# razões sugeridas na tela (numerador, denominador, leitura)
RAZOES = [
    ("retorno_obras", "receita_total", "Parte da receita do fundo que veio do retorno das obras."),
    ("condecine", "receita_total", "Parte da receita do fundo que veio da Condecine."),
    ("retorno_obras", "fsa_liberado", "Retorno das obras no ano ÷ FSA liberado no ano (há defasagem entre os dois)."),
    ("publico_fsa", "publico_brasileiras", "Parte do público das obras brasileiras que foi para obras com FSA."),
    ("retorno_lai_coorte", "fsa_liberado", "Retorno da coorte ÷ FSA liberado no ano: compare com cautela, os anos têm sentidos diferentes."),
]

RESSALVAS = [
    "Cada série tem o seu sentido de ano (receita, contrato ou lançamento); a tela diz qual em cada gráfico.",
    "As receitas do FSA vêm dos Relatórios de Gestão por OCR e só cobrem 2019–2024.",
    "O público de uma obra é atribuído ao ano de estreia, mesmo que ela tenha seguido em cartaz depois.",
    "O retorno da LAI é acumulado de 2016 a 2025 por obra e aparece pelo ano de lançamento: obras recentes tiveram menos tempo para retornar.",
    "Valores em R$ correntes, não deflacionados. Ano sem dado é nulo, não zero.",
]


def _por_ano(con: sqlite3.Connection, sql: str, escala: float = 1.0) -> dict[int, float]:
    return {int(a): round(v / escala, 3) for a, v in con.execute(sql) if a is not None and v is not None}


def calcular(con: Optional[sqlite3.Connection] = None) -> dict:
    """Uma linha por ano com cada variável (nula onde a base não cobre o ano)."""
    fechar = con is None
    con = con or fsa._conn_sqlite()
    try:
        receitas: dict[str, dict[int, float]] = {"receita_total": {}, "condecine": {}, "retorno_obras": {}, "retorno_emprestimos": {}}
        for ano, fonte, valor in con.execute("SELECT ano, fonte_receita, SUM(valor) FROM fato_receita WHERE ano IS NOT NULL GROUP BY 1, 2"):
            grupo = GRUPOS.get(str(fonte).strip().lower())
            receitas["receita_total"][ano] = receitas["receita_total"].get(ano, 0) + valor / MI
            alvo = {"Condecine": "condecine", "Retorno das obras (investimentos)": "retorno_obras",
                    "Retorno de empréstimos (financiamento)": "retorno_emprestimos"}.get(grupo or "")
            if alvo:
                receitas[alvo][ano] = receitas[alvo].get(ano, 0) + valor / MI
        dados: dict[str, dict[int, float]] = {k: {a: round(v, 3) for a, v in d.items()} for k, d in receitas.items()}
        dados["fsa_contratado"] = _por_ano(con, "SELECT ano_contrato, SUM(valor_contratado) FROM fato_contrato_serie GROUP BY 1", MI)
        dados["fsa_liberado"] = _por_ano(con, "SELECT ano_contrato, SUM(valor_liberado) FROM fato_contrato_serie GROUP BY 1", MI)
        dados["contratos"] = _por_ano(con, "SELECT ano_contrato, COUNT(*) FROM fato_contrato_serie GROUP BY 1")
        dados["publico_brasileiras"] = _por_ano(con, "SELECT ano_lancamento, SUM(publico) FROM fato_bilheteria GROUP BY 1", MI)
        dados["renda_brasileiras"] = _por_ano(con, """SELECT ano_lancamento, SUM(renda) FROM fato_bilheteria GROUP BY 1
            HAVING SUM(CASE WHEN renda IS NULL THEN publico ELSE 0 END) < 0.5 * SUM(publico)""", MI)   # sem renda na maior parte: ano fora
        dados["obras_lancadas"] = _por_ano(con, "SELECT ano_lancamento, COUNT(*) FROM fato_bilheteria GROUP BY 1")
        dados["publico_fsa"] = _por_ano(con, """SELECT ano_lancamento, SUM(publico) FROM fato_bilheteria
            WHERE cpb IN (SELECT cpb FROM fato_contrato_serie WHERE cpb_score >= 0.95) GROUP BY 1""", MI)
        if retorno.disponivel(con):
            dados["retorno_lai_coorte"] = _por_ano(con, """SELECT ano_lancamento, SUM(retorno_fsa) FROM vw_retorno_obra
                WHERE ano_lancamento IS NOT NULL GROUP BY 1""", MI)
    finally:
        if fechar:
            con.close()
    anos = sorted({a for d in dados.values() for a in d})
    variaveis = [{"id": k, "rotulo": r, "unidade": u, "base": b, "ano": s, "nota": n,
                  "cobertura": [min(dados[k]), max(dados[k])] if dados.get(k) else None}
                 for k, (r, u, b, s, n) in VARIAVEIS.items() if dados.get(k)]
    ids = [v["id"] for v in variaveis]
    linhas = [{"ano": a, **{k: dados[k].get(a) for k in ids}} for a in anos]
    razoes = [{"num": n, "den": d, "leitura": t} for n, d, t in RAZOES if n in ids and d in ids]
    return {"anos": anos, "variaveis": variaveis, "linhas": linhas, "razoes": razoes, "ressalvas": RESSALVAS}

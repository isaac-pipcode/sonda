"""Gera inicio_dados.json: os dados (já agregados e públicos) que desenham as imagens da
página inicial. Lê data/fsa.db; não grava nada na base.

Saída (listas compactas, para caber no pacote do front):
  obras     — [ano_lancamento, log10(público), tem_fsa (0/1), ângulo 0–359]
  titulos   — [título, tem_fsa], em ordem alfabética
  investido — [ano fracionário do DOU, valor liberado em R$ mil]
  retorno   — [ano fracionário da exibição, retorno em R$ mil]
"""
from __future__ import annotations

import hashlib
import json
import math
import sqlite3
from datetime import date
from pathlib import Path

BASE = Path(__file__).parent / "data" / "fsa.db"
SAIDA = Path(__file__).parent / "inicio_dados.json"


def ano_frac(iso: str | None) -> float | None:
    """'2019-07-05' -> 2019.51 (posição no eixo do tempo)."""
    if not iso:
        return None
    d = date.fromisoformat(iso[:10])
    return round(d.year + (d.timetuple().tm_yday - 1) / 366, 3)


def angulo(chave: str) -> int:
    """Ângulo estável por obra (hash do CPB): espalha os pontos sem ordem de valor."""
    return int(hashlib.md5(chave.encode()).hexdigest()[:6], 16) % 360


def main() -> None:
    con = sqlite3.connect(BASE)
    com_fsa = {r[0] for r in con.execute("select cpb from vw_serie_fomento_mercado")}
    obras, titulos = [], []
    for cpb, titulo, ano, pub in con.execute(
            "select cpb, titulo, ano_lancamento, publico from fato_bilheteria where ano_lancamento <= 2025"):
        f = 1 if cpb in com_fsa else 0
        obras.append([ano, round(math.log10(max(pub or 1, 1)), 2), f, angulo(cpb or titulo)])
        titulos.append([titulo.strip(), f])
    titulos.sort(key=lambda t: t[0].casefold())
    investido = [[ano_frac(d), round(v / 1000)] for d, v in con.execute(
        "select data_dou, valor_liberado from fato_contrato_serie where valor_liberado > 0") if ano_frac(d)]
    retorno = [[ano_frac(d), round(v / 1000, 1)] for d, v in con.execute(
        "select data_exibicao, retorno from fato_retorno_fsa_contrato where retorno > 0") if ano_frac(d)]
    SAIDA.write_text(json.dumps({"obras": obras, "titulos": titulos, "investido": investido, "retorno": retorno},
                                ensure_ascii=False, separators=(",", ":")))
    print(len(obras), len(titulos), len(investido), len(retorno), SAIDA.stat().st_size)


if __name__ == "__main__":
    main()

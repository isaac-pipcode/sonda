#!/usr/bin/env python3
"""Grava em fsa.db as séries anuais de público e salas publicadas pelo OCA/ANCINE.

Por que existe: a participação do filme brasileiro e o número de salas eram calculados a partir do
RIDAB e divergiam dos valores oficiais (ex.: 2019, 14,4% × 13,5%). Pela regra de 25/12/2026, quando
há dado público do OCA, é ele que vale.

Fontes (transcritas dos PDFs; não há arquivo aberto com estas séries):
  · 2009–2015 — Anuário Estatístico do Cinema Brasileiro 2018, tabela de abertura, p. 12;
  · 2016–2025 — Anuário Estatístico do Audiovisual Brasileiro 2025, "Panorama do Mercado
    Cinematográfico", p. 13.
A ANCINE usa o SADIS (distribuidoras) até 2020 e o SCB (exibidores) a partir de 2021.

A participação não é gravada: é o quociente das duas colunas. A importação falha se ela não
coincidir, com uma casa decimal, com o percentual impresso na mesma tabela.

Uso: $ python3 importar_series_oca.py [--db data/fsa.db]
Ao sair um novo anuário, acrescentar o ano em SERIE.
"""
from __future__ import annotations

import argparse
import sqlite3
import sys
from typing import Optional

ANUARIO_2018 = "Anuário Estatístico do Cinema Brasileiro 2018 (OCA/ANCINE), p. 12"
ANUARIO_2025 = "Anuário Estatístico do Audiovisual Brasileiro 2025 (OCA/ANCINE), p. 13"

# ano: (público total, público dos títulos brasileiros, salas em funcionamento, % impresso)
SERIE = {
    2009: (112_670_935, 16_075_429, 2_110, 14.3),
    2010: (134_836_791, 25_687_438, 2_206, 19.1),
    2011: (143_206_574, 17_687_772, 2_352, 12.4),
    2012: (146_598_376, 15_654_862, 2_517, 10.7),
    2013: (149_518_269, 27_789_804, 2_678, 18.6),
    2014: (155_612_992, 19_060_705, 2_833, 12.2),
    2015: (173_022_827, 22_500_563, 3_005, 13.0),
    2016: (184_327_360, 30_413_839, 3_160, 16.5),
    2017: (181_226_407, 17_358_513, 3_223, 9.6),
    2018: (163_454_506, 24_239_873, 3_347, 14.8),
    2019: (177_719_156, 24_052_777, 3_507, 13.5),
    2020: (39_437_397, 8_558_642, 1_860, 21.7),
    2021: (52_267_327, 911_091, 3_266, 1.7),
    2022: (95_287_334, 4_032_508, 3_415, 4.2),
    2023: (114_076_575, 3_701_853, 3_468, 3.2),
    2024: (125_256_490, 12_638_143, 3_510, 10.1),
    2025: (112_766_646, 11_146_577, 3_544, 9.9),
}
DDL = """CREATE TABLE fato_mercado_salas_anual (
    ano INTEGER PRIMARY KEY, publico_total INTEGER NOT NULL, publico_brasileiro INTEGER NOT NULL,
    salas INTEGER NOT NULL, fonte TEXT NOT NULL)"""


def conferir(serie: dict[int, tuple]) -> None:
    """Protege contra erro de transcrição: a divisão tem de dar o percentual impresso."""
    for ano, (total, brasil, _salas, impresso) in serie.items():
        if abs(brasil / total * 100 - impresso) > 0.0501:
            raise ValueError(f"{ano}: {brasil / total * 100:.2f}% calculado, {impresso}% impresso")


def aplicar(con: sqlite3.Connection) -> int:
    conferir(SERIE)
    with con:
        con.execute("DROP TABLE IF EXISTS fato_mercado_salas_anual")
        con.execute(DDL)
        con.executemany("INSERT INTO fato_mercado_salas_anual VALUES (?,?,?,?,?)", [
            (a, t, b, s, ANUARIO_2018 if a <= 2015 else ANUARIO_2025) for a, (t, b, s, _) in SERIE.items()])
        con.execute("DELETE FROM meta_tabela WHERE tabela = 'fato_mercado_salas_anual'")
        con.execute("INSERT INTO meta_tabela (tabela, descricao, fonte, cobertura) VALUES (?,?,?,?)", (
            "fato_mercado_salas_anual",
            "Público total, público dos títulos brasileiros e salas em funcionamento no país, por ano de exibição, "
            "como publicados pelo OCA/ANCINE.",
            f"{ANUARIO_2018}, até 2015; {ANUARIO_2025}, de 2016 em diante",
            f"{min(SERIE)}–{max(SERIE)}, granularidade: ano"))
        meta = [
            ("publico_total", "Espectadores em salas no ano cinematográfico.",
             "Até 2020 a ANCINE usa o SADIS (distribuidoras); desde 2021, o SCB (exibidores)."),
            ("salas", "Salas em funcionamento no país.",
             "Em 2020 a ANCINE registra 1.860 salas, efeito do fechamento na pandemia."),
        ]
        con.execute("DELETE FROM meta_coluna WHERE tabela = 'fato_mercado_salas_anual'")
        con.executemany("INSERT INTO meta_coluna (tabela, coluna, descricao, ressalva) "
                        "VALUES ('fato_mercado_salas_anual',?,?,?)", meta)
    return len(SERIE)


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--db", default="data/fsa.db")
    con = sqlite3.connect(ap.parse_args(argv).db)
    try:
        print(f"[séries OCA] {aplicar(con)} anos gravados")
    finally:
        con.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())

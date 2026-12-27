#!/usr/bin/env python3
"""Gera docs/data_dictionary.md a partir de meta_tabela e meta_coluna da fsa.db.

Uso: $ python3 gerar_dicionario.py [--db data/fsa.db]   (rodar a cada nova versão da base)
"""
from __future__ import annotations

import argparse
import pathlib
import sqlite3

SAIDA = pathlib.Path(__file__).resolve().parent / "docs" / "data_dictionary.md"


def gerar(con: sqlite3.Connection) -> str:
    """Uma seção por tabela descrita, em ordem alfabética, com fonte, cobertura e colunas."""
    partes = ["# Dicionário de Dados — FSA / Sonda\n",
              "*Gerado por `gerar_dicionario.py` a partir dos metadados da base. Cada tabela traz sua fonte, cobertura e as "
              "colunas que exigem interpretação cuidadosa.*\n"]
    for tabela, descricao, fonte, cobertura in con.execute(
            "SELECT tabela, descricao, fonte, cobertura FROM meta_tabela ORDER BY tabela").fetchall():
        n = con.execute(f'SELECT COUNT(*) FROM "{tabela}"').fetchone()[0]
        partes.append(f"## `{tabela}`  ({n:,} registros)\n".replace(",", "."))
        partes.append(f"{descricao}\n\n- **Fonte:** {fonte}\n- **Cobertura:** {cobertura}\n")
        colunas = con.execute("SELECT coluna, descricao, ressalva FROM meta_coluna WHERE tabela = ? ORDER BY coluna", (tabela,)).fetchall()
        if colunas:
            partes.append("| Coluna | Descrição | Ressalva |\n|---|---|---|\n"
                          + "\n".join(f"| `{c}` | {d or ''} | {r or ''} |" for c, d, r in colunas) + "\n")
    return "\n".join(partes)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--db", default="data/fsa.db")
    SAIDA.write_text(gerar(sqlite3.connect(ap.parse_args().db)), encoding="utf-8")

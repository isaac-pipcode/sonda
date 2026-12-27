#!/usr/bin/env python3
"""Refaz a população de fato_exibicao_municipio e fato_exibicao_uf pelo código do IBGE.

Por que existe: a versão anterior ligou a população só pelo nome do município, sem a UF, e 20
municípios ficaram com a população de um homônimo de outro estado (ex.: Santo André/SP com os
2.708 habitantes de Santo André/PB). Aqui a chave é município + UF, que é única no país, e o
código do IBGE fica gravado em `codigo_ibge` para as próximas atualizações.

Fonte: IBGE, Estimativas da População, tabela 6579 do SIDRA (população residente estimada).

Uso:
  $ python3 importar_populacao_ibge.py [--ano 2025] [--db data/fsa.db]
  $ python3 importar_populacao_ibge.py --municipios M.json --ufs U.json   # respostas já baixadas
"""
from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
import unicodedata
import urllib.request
from typing import Optional

URL = "https://apisidra.ibge.gov.br/values/t/6579/{nivel}/all/v/9324/p/{ano}"
UF_POR_CODIGO = dict(zip(
    (11, 12, 13, 14, 15, 16, 17, 21, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 35, 41, 42, 43, 50, 51, 52, 53),
    "RO AC AM RR PA AP TO MA PI CE RN PB PE AL SE BA MG ES RJ SP PR SC RS MS MT GO DF".split()))
# grafia do cadastro da ANCINE → grafia do IBGE
GRAFIAS: dict[tuple[str, str], str] = {}


def chave(nome: str) -> str:
    """Só letras, sem acento: 'Santa Bárbara d'Oeste' e 'SANTA BARBARA D OESTE' coincidem."""
    s = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z]", "", s)


def ler_sidra(linhas: list[dict]) -> dict[int, tuple[str, int]]:
    """Código IBGE → (nome sem a UF, população). A primeira linha do SIDRA é o cabeçalho."""
    out = {}
    for r in linhas[1:]:
        if str(r["V"]).isdigit():
            out[int(r["D1C"])] = (re.sub(r"\s*(\([A-Z]{2}\)|- [A-Z]{2})$", "", r["D1N"]), int(r["V"]))
    return out


def aplicar(con: sqlite3.Connection, municipios: dict[int, tuple[str, int]], ufs: dict[int, tuple[str, int]], rotulo: str) -> dict:
    """Atualiza as duas tabelas numa transação; recusa a carga se algum município ficar sem par."""
    por_nome = {(UF_POR_CODIGO[c // 100000], chave(n)): (c, p) for c, (n, p) in municipios.items()}
    atuais = con.execute("SELECT id, uf, municipio, populacao FROM fato_exibicao_municipio").fetchall()
    pares = {r[0]: por_nome.get((r[1], chave(GRAFIAS.get((r[1], r[2]), r[2])))) for r in atuais}
    sem_par = [(r[1], r[2]) for r in atuais if not pares[r[0]]]
    if sem_par:
        raise ValueError(f"municípios sem par no IBGE (acrescente a GRAFIAS): {sem_par}")
    mudou = [(r[1], r[2], r[3], pares[r[0]][1]) for r in atuais if r[3] != pares[r[0]][1]]
    with con:
        if "codigo_ibge" not in [r[1] for r in con.execute("PRAGMA table_info(fato_exibicao_municipio)")]:
            con.execute("ALTER TABLE fato_exibicao_municipio ADD COLUMN codigo_ibge INTEGER")
        con.executemany(
            "UPDATE fato_exibicao_municipio SET codigo_ibge = ?1, populacao = ?2, pessoa_por_assento = ?2 * 1.0 / NULLIF(assentos, 0), "
            "populacao_por_sala = ?2 * 1.0 / NULLIF(salas, 0), salas_por_100mil_hab = salas * 100000.0 / ?2 WHERE id = ?3",
            [(c, p, i) for i, (c, p) in pares.items()])
        con.executemany("UPDATE fato_exibicao_uf SET populacao = ?1, salas_por_100mil_hab = salas * 100000.0 / ?1 WHERE uf = ?2",
                        [(p, UF_POR_CODIGO[c]) for c, (_, p) in ufs.items()])
        con.execute("UPDATE meta_tabela SET fonte = ? WHERE tabela IN ('fato_exibicao_municipio', 'fato_exibicao_uf')",
                    (f"ANCINE (salas registradas; data de extração não documentada) + {rotulo}",))
        con.execute("DELETE FROM meta_coluna WHERE tabela = 'fato_exibicao_municipio' AND coluna = 'codigo_ibge'")
        con.execute("INSERT INTO meta_coluna (tabela, coluna, descricao, ressalva) VALUES "
                    "('fato_exibicao_municipio', 'codigo_ibge', 'Código do município no IBGE (7 dígitos).', NULL)")
    return {"municipios": len(atuais), "populacao_alterada": mudou}


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--ano", type=int, default=2025)
    ap.add_argument("--municipios", help="resposta do SIDRA por município, já baixada (JSON)")
    ap.add_argument("--ufs", help="resposta do SIDRA por UF, já baixada (JSON)")
    ap.add_argument("--db", default="data/fsa.db")
    a = ap.parse_args(argv)

    def ler(arquivo: Optional[str], nivel: str) -> dict[int, tuple[str, int]]:
        if arquivo:
            with open(arquivo, encoding="utf-8") as f:
                return ler_sidra(json.load(f))
        with urllib.request.urlopen(URL.format(nivel=nivel, ano=a.ano), timeout=120) as r:  # noqa: S310 (URL fixa https)
            return ler_sidra(json.load(r))

    con = sqlite3.connect(a.db)
    try:
        res = aplicar(con, ler(a.municipios, "n6"), ler(a.ufs, "n3"), f"IBGE, Estimativas da População {a.ano} (SIDRA, tabela 6579)")
    finally:
        con.close()
    print(f"  municípios: {res['municipios']}; população alterada em {len(res['populacao_alterada'])}")
    for uf, m, antes, depois in res["populacao_alterada"]:
        print(f"    {m}/{uf}: {antes} → {depois}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

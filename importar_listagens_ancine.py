#!/usr/bin/env python3
"""Acrescenta à fsa.db duas listagens da ANCINE sobre obras brasileiras em salas.

1. Listagem de filmes brasileiros lançados, 1995 a 2025 (OCA/ANCINE, planilha pública):
   ano, CPB, título, direção, gênero, produtoras e UF, distribuidora, máximo de salas,
   público e renda acumulados → `fato_lancamento_listagem`.
2. Longas brasileiros exibidos e declarados no Sistema de Controle de Bilheteria (SCB),
   04/01/2018 a 13/12/2026, obtida por LAI: CPB, título, gênero, ano da primeira exibição
   registrada, público, sessões e dias em exibição → `fato_exibicao_scb`.

As duas entram ao lado de fato_bilheteria, sem fusão: são três medidas de público, com
fontes, janelas e critérios próprios. `vw_publico_fontes` as põe lado a lado por CPB.

Uso:
  $ python3 importar_listagens_ancine.py --listagem A.xlsx --scb B.xlsx [--db data/fsa.db]
Depois: `sha256sum data/fsa.db > data/fsa.db.sha256` e publicar a nova release.
As planilhas não entram no git (regra do projeto). Requer openpyxl.
"""
from __future__ import annotations

import argparse
import hashlib
import pathlib
import re
import sqlite3
import sys
from typing import Iterable, Optional

from atualizar_bilheteria import titulo_norm

CPB_VALIDO = re.compile(r"^B\d{13}$")


def _texto(v: object) -> Optional[str]:
    s = " ".join(str(v if v is not None else "").split())
    return None if s in ("", "-", "ND") else s


def _numero(v: object) -> Optional[float]:
    """Número, ou None quando a planilha traz 'ND', '-' ou vazio."""
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def _inteiro(v: object) -> Optional[int]:
    n = _numero(v)
    return None if n is None else int(n)


def ler_xlsx(caminho: pathlib.Path, colunas: int) -> list[tuple]:
    from openpyxl import load_workbook
    ws = load_workbook(caminho, read_only=True, data_only=True).worksheets[0]
    ws.reset_dimensions()       # a planilha do SCB declara 16.384 colunas
    return [tuple(r) + (None,) * (colunas - len(r)) for r in ws.iter_rows(max_col=colunas, values_only=True)]


def linhas_listagem(linhas: Iterable[tuple]) -> list[dict]:
    """Linhas de filme: ano numérico na 1ª coluna e título na 3ª (o resto é cabeçalho e notas)."""
    out = []
    for r in linhas:
        if not isinstance(r[0], (int, float)) or not _texto(r[2]):
            continue
        bruto = _texto(r[1])
        out.append({
            "ano": int(r[0]), "cpb": bruto if bruto and CPB_VALIDO.match(bruto) else None, "cpb_fonte": bruto,
            "titulo": _texto(r[2]), "direcao": _texto(r[3]), "genero": _texto(r[4]), "produtora": _texto(r[5]),
            "uf": _texto(r[6]), "produtora_min": _texto(r[7]), "uf_min": _texto(r[8]), "distribuidora": _texto(r[9]),
            "salas": _inteiro(r[10]), "publico": _inteiro(r[11]), "renda": _numero(r[12])})
    return out


def linhas_scb(linhas: Iterable[tuple]) -> list[dict]:
    """Linhas de obra: CPB válido na 1ª coluna e título na 2ª (as notas finais citam CPBs soltos)."""
    return [{"cpb": str(r[0]).strip(), "titulo": _texto(r[1]), "genero": _texto(r[2]), "ano": _inteiro(r[3]),
             "publico": _inteiro(r[4]), "sessoes": _inteiro(r[5]), "dias": _inteiro(r[6])}
            for r in linhas if r[0] and CPB_VALIDO.match(str(r[0]).strip()) and _texto(r[1])]


VW_PUBLICO_FONTES = """CREATE VIEW vw_publico_fontes AS
WITH chaves AS (SELECT cpb FROM fato_bilheteria UNION SELECT cpb FROM fato_lancamento_listagem WHERE cpb IS NOT NULL
                UNION SELECT cpb FROM fato_exibicao_scb)
SELECT c.cpb, COALESCE(b.titulo, l.titulo, s.titulo) AS titulo,
       b.ano_lancamento AS ano_distribuidoras, l.ano_lancamento AS ano_listagem, s.ano_primeira_exibicao AS ano_scb,
       b.publico AS publico_distribuidoras, l.publico AS publico_listagem, s.publico AS publico_scb_2018_2026,
       b.renda AS renda_distribuidoras, l.renda AS renda_listagem, l.max_salas, s.sessoes, s.dias_exibicao
FROM chaves c LEFT JOIN fato_bilheteria b ON b.cpb = c.cpb
LEFT JOIN fato_lancamento_listagem l ON l.cpb = c.cpb LEFT JOIN fato_exibicao_scb s ON s.cpb = c.cpb"""


def aplicar(con: sqlite3.Connection, listagem: list[dict], scb: list[dict], rot_listagem: str, rot_scb: str) -> dict:
    """Recria as duas tabelas e a visão, numa transação, com metadados."""
    with con:
        con.execute("DROP VIEW IF EXISTS vw_publico_fontes")
        con.execute("DROP TABLE IF EXISTS fato_lancamento_listagem")
        con.execute("DROP TABLE IF EXISTS fato_exibicao_scb")
        con.execute("""CREATE TABLE fato_lancamento_listagem (
            id INTEGER PRIMARY KEY, ano_lancamento INTEGER NOT NULL, cpb TEXT UNIQUE, cpb_fonte TEXT, titulo TEXT NOT NULL,
            titulo_norm TEXT, direcao TEXT, genero TEXT, produtora_majoritaria TEXT, uf_majoritaria TEXT,
            produtora_minoritaria TEXT, uf_minoritaria TEXT, distribuidora TEXT, max_salas INTEGER, publico INTEGER,
            renda REAL, fonte TEXT)""")
        con.executemany(
            "INSERT INTO fato_lancamento_listagem (ano_lancamento, cpb, cpb_fonte, titulo, titulo_norm, direcao, genero, "
            "produtora_majoritaria, uf_majoritaria, produtora_minoritaria, uf_minoritaria, distribuidora, max_salas, publico, renda, "
            f"fonte) VALUES ({','.join('?' * 16)})",
            [(r["ano"], r["cpb"], r["cpb_fonte"], r["titulo"], titulo_norm(r["titulo"]), r["direcao"], r["genero"], r["produtora"],
              r["uf"], r["produtora_min"], r["uf_min"], r["distribuidora"], r["salas"], r["publico"], r["renda"], rot_listagem)
             for r in listagem])
        con.execute("""CREATE TABLE fato_exibicao_scb (
            cpb TEXT PRIMARY KEY, titulo TEXT NOT NULL, genero TEXT, ano_primeira_exibicao INTEGER, publico INTEGER,
            sessoes INTEGER, dias_exibicao INTEGER, fonte TEXT)""")
        con.executemany("INSERT INTO fato_exibicao_scb VALUES (?,?,?,?,?,?,?,?)", [
            (r["cpb"], r["titulo"], r["genero"], r["ano"], r["publico"], r["sessoes"], r["dias"], rot_scb) for r in scb])
        con.execute(VW_PUBLICO_FONTES)

        nomes = ("fato_lancamento_listagem", "fato_exibicao_scb", "vw_publico_fontes")
        for tabela in ("meta_tabela", "meta_coluna"):
            con.execute(f"DELETE FROM {tabela} WHERE tabela IN (?,?,?)", nomes)
        con.executemany("INSERT INTO meta_tabela (tabela, descricao, fonte, cobertura) VALUES (?,?,?,?)", [
            (nomes[0], "Filmes brasileiros lançados comercialmente em salas: direção, gênero, produtoras, UF, distribuidora, máximo de "
             "salas, público e renda.", f"OCA/ANCINE — {rot_listagem}", "1995–2025, granularidade: filme lançado"),
            (nomes[1], "Longas brasileiros exibidos em salas e declarados no Sistema de Controle de Bilheteria (SCB): público, sessões e "
             "dias em exibição.", f"ANCINE/SCB, obtida por LAI — {rot_scb}", "04/01/2018–13/12/2026, granularidade: obra (CPB)"),
            (nomes[2], "Público de cada obra segundo as três fontes, lado a lado, sem soma nem correção.",
             "fato_bilheteria + fato_lancamento_listagem + fato_exibicao_scb", "granularidade: obra (CPB)"),
        ])
        con.executemany("INSERT INTO meta_coluna (tabela, coluna, descricao, ressalva) VALUES (?,?,?,?)", [
            (nomes[0], "cpb", "Certificado de Produto Brasileiro.",
             "Nulo quando a planilha não traz um CPB único e válido; cpb_fonte guarda o texto original."),
            (nomes[0], "publico", "Público acumulado no lançamento comercial.",
             "Lançamentos de fim de ano podem ter só parte do público (ex.: O Agente Secreto, 2025). 'ND' na planilha = nulo."),
            (nomes[0], "max_salas", "Maior número de salas em que o filme esteve em cartaz.", "'ND' na planilha = nulo."),
            (nomes[0], "uf_majoritaria", "UF da(s) produtora(s) majoritária(s), pelo endereço fiscal.",
             "Mais de uma produtora: UFs separadas por barra, na ordem dos nomes."),
            (nomes[1], "publico", "Público das sessões de 04/01/2018 a 13/12/2026.",
             "Só sessões públicas com cobrança de ingresso, de longas (> 70 min). Obra lançada antes de 2018 traz só o público da "
             "janela, não o total da carreira."),
            (nomes[1], "ano_primeira_exibicao", "Ano da primeira exibição registrada na janela.",
             "Ano cinematográfico, e não o ano de lançamento: filme antigo reexibido aparece com o ano da reexibição."),
            (nomes[1], "dias_exibicao", "Dias com ao menos uma sessão na janela.", None),
        ])
    return {"listagem": len(listagem), "listagem_sem_cpb": sum(1 for r in listagem if not r["cpb"]), "scb": len(scb)}


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--listagem", required=True, type=pathlib.Path)
    ap.add_argument("--scb", required=True, type=pathlib.Path)
    ap.add_argument("--db", default="data/fsa.db")
    a = ap.parse_args(argv)
    sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()[:16]  # noqa: E731
    con = sqlite3.connect(a.db)
    try:
        res = aplicar(con, linhas_listagem(ler_xlsx(a.listagem, 13)), linhas_scb(ler_xlsx(a.scb, 8)),
                      f"Listagem de filmes brasileiros lançados 1995 a 2025, publicada em 03/06/2026 · sha256 {sha(a.listagem)}",
                      f"Longas-metragens brasileiros exibidos e declarados no SCB, atualização de 14/12/2026 · sha256 {sha(a.scb)}")
        con.execute("VACUUM")
    finally:
        con.close()
    for k, v in res.items():
        print(f"  {k}: {v}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

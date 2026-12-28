#!/usr/bin/env python3
"""Compõe o público principal de cada obra (`fato_bilheteria`) a partir das três fontes da ANCINE.

Regra decidida em 25/12/2026: a fonte tem origem na própria ANCINE; quando um dado obtido por
LAI e um dado público do OCA medem a mesma coisa, vale o do OCA. Na prática, por obra (CPB):

  1. listagem de filmes lançados, 1995–2025 (OCA/ANCINE, pública);
  2. lançamento de 2026, que a listagem não cobre: SCB (ANCINE, por LAI), porque o arquivo por
     distribuidora ainda traz só parte do público do ano (ex.: Os Farofeiros 3, 301 × 1,06 milhão);
  3. arquivo de lançamentos por distribuidora (ANCINE, dados abertos), quando faltam as anteriores.

Exceção nominal, decidida em 28/12/2026 (`EXCECOES`): O Agente Secreto usa o arquivo por distribuidora
(2.477.348), porque a listagem do OCA traz só parte do público (1.063.684) e o SCB (2.461.075) confirma o maior.

Público, renda e ano de lançamento vêm sempre da MESMA fonte, gravada em `fonte_publico`. O SCB não
informa renda: nessas obras a renda fica nula (não se usa a renda parcial de outra fonte ao lado do
público do SCB). Obra que só o SCB traz fica fora, porque ele registra exibição, e não lançamento:
um filme antigo reexibido apareceria como estreia. As três medidas seguem em `vw_publico_fontes`.

Uso (depois de atualizar_bilheteria.py e importar_listagens_ancine.py, que já o chamam):
  $ python3 compor_publico.py [--db data/fsa.db]
"""
from __future__ import annotations

import argparse
import sqlite3
import sys
from collections import Counter
from typing import Optional

from atualizar_bilheteria import titulo_norm

FONTE_DISTRIBUIDORAS = "Lançamentos por distribuidora (ANCINE conj. 28)"
FONTE_LISTAGEM = "Listagem de filmes lançados, 1995–2025 (OCA/ANCINE)"
FONTE_SCB = "SCB, sessões de 2018 a 2026 (ANCINE, por LAI)"
ANO_SCB = 2026
# Obras (CPB) em que a listagem do OCA cede a outra fonte da ANCINE. Só entra aqui caso decidido e justificado no cabeçalho.
EXCECOES = {"B2500325300000": FONTE_DISTRIBUIDORAS}
FONTES_NECESSARIAS = ("fato_bilheteria_distribuidora", "fato_lancamento_listagem", "fato_exibicao_scb")

VW_PUBLICO_FONTES = """CREATE VIEW vw_publico_fontes AS
WITH d AS (SELECT * FROM fato_bilheteria_distribuidora WHERE principal = 1),
chaves AS (SELECT cpb FROM d UNION SELECT cpb FROM fato_lancamento_listagem WHERE cpb IS NOT NULL
           UNION SELECT cpb FROM fato_exibicao_scb)
SELECT c.cpb, COALESCE(d.titulo, l.titulo, s.titulo) AS titulo,
       d.ano_lancamento AS ano_distribuidoras, l.ano_lancamento AS ano_listagem, s.ano_primeira_exibicao AS ano_scb,
       d.publico AS publico_distribuidoras, l.publico AS publico_listagem, s.publico AS publico_scb_2018_2026,
       d.renda AS renda_distribuidoras, l.renda AS renda_listagem, l.max_salas, s.sessoes, s.dias_exibicao,
       b.fonte_publico
FROM chaves c LEFT JOIN d ON d.cpb = c.cpb
LEFT JOIN fato_lancamento_listagem l ON l.cpb = c.cpb LEFT JOIN fato_exibicao_scb s ON s.cpb = c.cpb
LEFT JOIN fato_bilheteria b ON b.cpb = c.cpb"""


def _tipo(genero: Optional[str]) -> Optional[str]:
    """Gênero da listagem na grafia do arquivo por distribuidora."""
    g = (genero or "").upper() or None
    return "VÍDEOMUSICAL" if g == "VIDEOMUSICAL" else g


def escolher(dist: Optional[dict], lst: Optional[dict], scb: Optional[dict], cpb: Optional[str] = None) -> tuple[str, dict]:
    """(fonte, {ano, publico, renda}) da obra, pela ordem do cabeçalho; EXCECOES vem antes."""
    if EXCECOES.get(cpb) == FONTE_DISTRIBUIDORAS and dist and dist["publico"] is not None:
        return FONTE_DISTRIBUIDORAS, dist
    if lst and lst["publico"] is not None:
        return FONTE_LISTAGEM, lst
    if dist and dist["ano"] == ANO_SCB and scb and scb["publico"] is not None:
        return FONTE_SCB, {"ano": dist["ano"], "publico": scb["publico"], "renda": None}
    if dist:
        return FONTE_DISTRIBUIDORAS, dist
    return FONTE_LISTAGEM, lst or {"ano": None, "publico": None, "renda": None}


def pronta(con: sqlite3.Connection) -> bool:
    """A base já tem as três fontes?"""
    nomes = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    return set(FONTES_NECESSARIAS) <= nomes


def aplicar(con: sqlite3.Connection) -> dict:
    """Reescreve fato_bilheteria e vw_publico_fontes, numa transação, com metadados."""
    dist = {r[0]: dict(zip(("titulo", "data", "ano", "tipo", "publico", "renda", "distribuidora", "cnpj", "fonte", "n"), r[1:]))
            for r in con.execute(
                "SELECT cpb, titulo, data_lancamento, ano_lancamento, tipo_obra, publico, renda, distribuidora, cnpj_distribuidora, "
                "fonte, (SELECT COUNT(*) FROM fato_bilheteria_distribuidora x WHERE x.cpb = d.cpb) "
                "FROM fato_bilheteria_distribuidora d WHERE principal = 1")}
    lst = {r[0]: dict(zip(("titulo", "ano", "genero", "distribuidora", "publico", "renda", "fonte"), r[1:])) for r in con.execute(
        "SELECT cpb, titulo, ano_lancamento, genero, distribuidora, publico, renda, fonte "
        "FROM fato_lancamento_listagem WHERE cpb IS NOT NULL")}
    scb = {r[0]: {"publico": r[1], "fonte": r[2]} for r in con.execute("SELECT cpb, publico, fonte FROM fato_exibicao_scb")}

    linhas, conta = [], Counter()
    for cpb in sorted(dist.keys() | lst.keys()):
        d, l, s = dist.get(cpb), lst.get(cpb), scb.get(cpb)
        fonte, v = escolher(d, l, s, cpb)
        conta[fonte] += 1
        titulo = d["titulo"] if d else l["titulo"].upper()
        origem = {FONTE_LISTAGEM: l, FONTE_SCB: s, FONTE_DISTRIBUIDORAS: d}[fonte]
        linhas.append((cpb, titulo, titulo_norm(titulo), d["data"] if d and d["ano"] == v["ano"] else None, v["ano"],
                       (d and d["tipo"]) or _tipo(l["genero"] if l else None), v["publico"], v["renda"],
                       (d and d["distribuidora"]) or (l and l["distribuidora"]), d and d["cnpj"], origem["fonte"],
                       d and d["n"], fonte))

    with con:
        if "fonte_publico" not in [r[1] for r in con.execute("PRAGMA table_info(fato_bilheteria)")]:
            con.execute("ALTER TABLE fato_bilheteria ADD COLUMN fonte_publico TEXT")
        con.execute("DELETE FROM fato_bilheteria")
        con.executemany(
            "INSERT INTO fato_bilheteria (cpb, titulo, titulo_norm, data_lancamento, ano_lancamento, tipo_obra, publico, renda, "
            f"distribuidora, cnpj_distribuidora, fonte, n_distribuidoras, fonte_publico) VALUES ({','.join('?' * 13)})", linhas)
        con.execute("DROP VIEW IF EXISTS vw_publico_fontes")
        con.execute(VW_PUBLICO_FONTES)

        anos = [r[4] for r in linhas if r[4]]
        con.execute("DELETE FROM meta_tabela WHERE tabela IN ('fato_bilheteria', 'vw_publico_fontes')")
        con.executemany("INSERT INTO meta_tabela (tabela, descricao, fonte, cobertura) VALUES (?,?,?,?)", [
            ("fato_bilheteria",
             "Público, renda e ano de lançamento das obras brasileiras em salas, uma linha por obra. Vale a listagem pública do "
             "OCA/ANCINE (1995–2025); nos lançamentos de 2026, o SCB; na falta de ambos, o arquivo por distribuidora. "
             "Exceção: O Agente Secreto usa o arquivo por distribuidora.",
             "fato_lancamento_listagem + fato_exibicao_scb + fato_bilheteria_distribuidora",
             f"{min(anos)}–{max(anos)}, granularidade: obra (CPB)"),
            ("vw_publico_fontes", "Público de cada obra segundo as três fontes, lado a lado, sem soma nem correção; fonte_publico "
             "indica a usada como principal.",
             "fato_bilheteria_distribuidora + fato_lancamento_listagem + fato_exibicao_scb", "granularidade: obra (CPB)"),
        ])
        meta = [
            ("fato_bilheteria", "fonte_publico", "Fonte de onde vêm público, renda e ano de lançamento da obra.",
             "As fontes divergem em parte das obras: ver vw_publico_fontes."),
            ("fato_bilheteria", "publico", "Público em salas, segundo fonte_publico.",
             "Só cinema: obras de TV/VoD não aparecem aqui. Na listagem, lançamentos do fim de 2025 podem ter só parte do público; "
             "por isso O Agente Secreto usa o arquivo por distribuidora (2.477.348; na listagem, 1.063.684)."),
            ("fato_bilheteria", "renda", "Renda bruta em salas (R$ correntes), segundo fonte_publico.",
             "Nula quando o público vem do SCB, que não informa renda."),
            ("fato_bilheteria", "n_distribuidoras", "Quantas distribuidoras o arquivo por distribuidora registra para a obra.",
             "O detalhe está em fato_bilheteria_distribuidora, em que `principal` marca a de maior público."),
        ]
        con.executemany("DELETE FROM meta_coluna WHERE tabela = ? AND coluna = ?", [m[:2] for m in meta])
        con.executemany("INSERT INTO meta_coluna (tabela, coluna, descricao, ressalva) VALUES (?,?,?,?)", meta)
    return {"obras": len(linhas), "por_fonte": dict(conta), "publico": sum(r[6] or 0 for r in linhas)}


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--db", default="data/fsa.db")
    a = ap.parse_args(argv)
    con = sqlite3.connect(a.db)
    try:
        if not pronta(con):
            print("[público] faltam tabelas de origem: " + ", ".join(FONTES_NECESSARIAS), file=sys.stderr)
            return 1
        for k, v in aplicar(con).items():
            print(f"  {k}: {v}")
    finally:
        con.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""Atualiza as duas pontes da ANCINE entre fomento e obra (CPB), pelos arquivos abertos atuais.

  · ponte_contrato_cpb      — nº do contrato do FSA × CPB (conj. 11):
      https://dados.ancine.gov.br/dados-abertos/obras-nao-pub-brasileiras-investimento-fsa.csv
  · fato_fomento_indireto   — nº SALIC × CPB (conj. 10):
      https://dados.ancine.gov.br/dados-abertos/obras-nao-pub-brasileiras-fomento-indireto.csv

As tabelas são refeitas: par que a ANCINE deixou de publicar sai. Nada é corrigido aqui; os vínculos
suspeitos que vêm do próprio arquivo (ex.: PR-02.205 → A Queda) permanecem e estão no relatório da
auditoria.

Uso:
  $ python3 importar_pontes_ancine.py                       # baixa os dois CSV
  $ python3 importar_pontes_ancine.py --fsa A.csv --indireto B.csv
Depois, para os contratos seguirem a ponte nova: `python3 importar_contratos_fsa.py`.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import sqlite3
import sys
import urllib.request
from typing import Optional

from importar_contratos_fsa import BASE, _csv
from importar_retorno_lai import contrato_norm

ARQUIVOS = {"fsa": "obras-nao-pub-brasileiras-investimento-fsa.csv",
            "indireto": "obras-nao-pub-brasileiras-fomento-indireto.csv"}
MINIMO = 3_000      # arquivo truncado não substitui a tabela


def _titulo(t: str) -> str:
    return " ".join(t.replace('"', " ").split())


def ler(texto: str, coluna: str) -> list[tuple[str, str, str]]:
    """(número, CPB, título), sem par repetido, na ordem do arquivo."""
    pares: dict[tuple[str, str], str] = {}
    for r in _csv(texto):
        n, cpb = (r[coluna] or "").strip(), (r["CPB"] or "").strip()
        if n and cpb:
            pares.setdefault((n, cpb), _titulo(r["TITULO_ORIGINAL"]))
    return [(n, cpb, t) for (n, cpb), t in pares.items()]


def aplicar(con: sqlite3.Connection, textos: dict[str, str], rotulos: dict[str, str], minimo: int = MINIMO) -> dict:
    fsa, ind = ler(textos["fsa"], "NUMERO_CONTRATO_FSA"), ler(textos["indireto"], "NUMERO_SALIC")
    if min(len(fsa), len(ind)) < minimo:
        raise ValueError(f"arquivo incompleto: {len(fsa)} e {len(ind)} pares")
    antes_f = {tuple(r) for r in con.execute("SELECT n_contrato_norm, cpb FROM ponte_contrato_cpb")}
    antes_i = {tuple(r) for r in con.execute("SELECT numero_salic, cpb FROM fato_fomento_indireto")}
    with con:
        con.execute("DELETE FROM ponte_contrato_cpb")
        con.executemany("INSERT INTO ponte_contrato_cpb (ponte_id, n_contrato_norm, n_contrato_fonte, cpb, titulo_obra_fonte, fonte) "
                        "VALUES (?,?,?,?,?,?)",
                        [(i, contrato_norm(n), n, cpb, t, rotulos["fsa"]) for i, (n, cpb, t) in enumerate(fsa, 1)])
        con.execute("DELETE FROM fato_fomento_indireto")
        con.executemany("INSERT INTO fato_fomento_indireto (id, cpb, titulo, numero_salic, mecanismo, valor, fonte) "
                        "VALUES (?,?,?,?,NULL,NULL,?)",
                        [(i, cpb, t, n, rotulos["indireto"]) for i, (n, cpb, t) in enumerate(ind, 1)])
        for tabela, k in (("ponte_contrato_cpb", "fsa"), ("fato_fomento_indireto", "indireto")):
            con.execute("UPDATE meta_tabela SET fonte = ? WHERE tabela = ?", (f"Dados Abertos ANCINE — {rotulos[k]}", tabela))
    novo_f, novo_i = {(contrato_norm(n), c) for n, c, _ in fsa}, {(n, c) for n, c, _ in ind}
    return {"contrato_cpb": len(fsa), "contrato_novos": len(novo_f - antes_f), "contrato_retirados": len(antes_f - novo_f),
            "salic_cpb": len(ind), "salic_novos": len(novo_i - antes_i), "salic_retirados": len(antes_i - novo_i)}


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    for k, nome in ARQUIVOS.items():
        ap.add_argument(f"--{k}", help=f"{nome} já baixado (padrão: baixar da ANCINE)")
    ap.add_argument("--db", default="data/fsa.db")
    a = ap.parse_args(argv)
    textos, rotulos = {}, {}
    for k, nome in ARQUIVOS.items():
        quando = dt.date.today().isoformat()
        if getattr(a, k):
            with open(getattr(a, k), "rb") as f:
                bruto = f.read()
        else:
            with urllib.request.urlopen(BASE + nome, timeout=120) as r:  # noqa: S310 (URL fixa https)
                bruto, lm = r.read(), r.headers.get("Last-Modified")
            if lm:
                quando = dt.datetime.strptime(lm, "%a, %d %b %Y %H:%M:%S %Z").date().isoformat()
        textos[k] = bruto.decode("utf-8-sig")
        rotulos[k] = f"{nome} · sha256 {hashlib.sha256(bruto).hexdigest()[:16]} · {quando}"
    con = sqlite3.connect(a.db)
    try:
        for k, v in aplicar(con, textos, rotulos).items():
            print(f"  {k}: {v}")
    finally:
        con.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())

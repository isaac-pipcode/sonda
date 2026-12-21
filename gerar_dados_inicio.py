"""Gera inicio_dados.json: os dados (agregados e públicos) que desenham as imagens da
página inicial. Lê data/fsa.db; não grava nada na base.

A página inicial apresenta a Sonda como agregadora: as imagens mostram as bases e o que
as liga, não uma base em particular. Saída:
  rede    — contagens de registros por base e de correspondências por chave
  fios    — amostra de ligações reais entre bases vizinhas, [posição na base A, posição na base B]
            (posições de 0 a 1 segundo a ordem própria de cada base)
  camadas — por base datada, a lista de anos dos registros (para a faixa de cobertura)
"""
from __future__ import annotations

import json
import random
import sqlite3
from pathlib import Path

BASE = Path(__file__).parent / "data" / "fsa.db"
SAIDA = Path(__file__).parent / "inicio_dados.json"
AMOSTRA = 420  # ligações desenhadas por par de bases


def um(con: sqlite3.Connection, sql: str) -> int:
    return int(con.execute(sql).fetchone()[0])


def posicoes(con: sqlite3.Connection, sql: str) -> dict[str, float]:
    """chave -> posição relativa (0–1) na ordem dada pela consulta."""
    ch = [r[0] for r in con.execute(sql)]
    n = max(len(ch) - 1, 1)
    return {k: i / n for i, k in enumerate(ch)}


def amostra(pares: list[tuple[float, float]], rng: random.Random) -> list[list[float]]:
    rng.shuffle(pares)
    return [[round(a, 4), round(b, 4)] for a, b in pares[:AMOSTRA]]


def main() -> None:
    con = sqlite3.connect(BASE)
    rng = random.Random(22)  # amostra estável entre execuções

    rede = {
        "bases": {
            "obras": um(con, "select count(*) from fato_bilheteria"),
            "agentes": um(con, "select count(*) from dim_produtora_oca"),
            "contratos": um(con, "select count(*) from fato_contrato_serie"),
            "incentivo": um(con, "select count(*) from fato_fomento_indireto"),
            "municipios": um(con, "select count(*) from fato_exibicao_municipio"),
            "salas": um(con, "select sum(salas) from fato_exibicao_municipio"),
            "retorno": um(con, "select count(*) from fato_retorno_fsa_contrato"),
            "receitas": um(con, "select count(*) from fato_receita"),
        },
        "ligacoes": {
            "obras_incentivo": um(con, "select count(distinct cpb) from fato_fomento_indireto where cpb in (select cpb from fato_bilheteria)"),
            "obras_contratos": um(con, "select count(distinct cpb) from ponte_contrato_cpb where cpb in (select cpb from fato_bilheteria)"),
            "obras_retorno": um(con, "select count(distinct cpb_resolvido) from fato_retorno_fsa_contrato where cpb_resolvido in (select cpb from fato_bilheteria)"),
            "contratos_agentes": um(con, "select count(*) from fato_contrato_serie where cnpj_produtora in (select cnpj from dim_produtora_oca)"),
            "agentes_municipios": um(con, """select count(distinct upper(m.municipio)||m.uf) from fato_exibicao_municipio m
                                              where exists (select 1 from dim_produtora_oca o where upper(o.municipio)=upper(m.municipio) and o.uf=m.uf)"""),
        },
    }

    # ——— fios: municípios | agentes | contratos | obras | incentivo ———
    p_mun = posicoes(con, "select upper(municipio)||'|'||uf from fato_exibicao_municipio order by uf, municipio")
    p_age = posicoes(con, "select cnpj from dim_produtora_oca order by razao")
    p_con = posicoes(con, "select contrato_serie_id from fato_contrato_serie order by data_dou")
    p_obr = posicoes(con, "select cpb from fato_bilheteria order by data_lancamento")
    p_inc = posicoes(con, "select id from fato_fomento_indireto order by numero_salic")
    f1 = [(p_mun[upper], p_age[c]) for c, upper in con.execute(
        "select cnpj, upper(municipio)||'|'||uf from dim_produtora_oca") if upper in p_mun]
    f2 = [(p_age[c], p_con[i]) for i, c in con.execute(
        "select contrato_serie_id, cnpj_produtora from fato_contrato_serie") if c in p_age]
    f3 = [(p_con[i], p_obr[b]) for i, b in con.execute(
        "select s.contrato_serie_id, b.cpb from fato_contrato_serie s join fato_bilheteria b on b.titulo_norm = s.titulo_norm")]
    f4 = [(p_obr[b], p_inc[i]) for i, b in con.execute(
        "select id, cpb from fato_fomento_indireto") if b in p_obr]
    fios = {"colunas": [len(p_mun), len(p_age), len(p_con), len(p_obr), len(p_inc)],
            "pares": [amostra(f, rng) for f in (f1, f2, f3, f4)],
            "totais": [len(f1), len(f2), len(f3), len(f4)]}

    # ——— camadas: anos de cada base datada ———
    camadas = {
        "obras": [r[0] for r in con.execute("select ano_lancamento from fato_bilheteria where ano_lancamento <= 2025")],
        "contratos": [r[0] for r in con.execute("select ano_contrato from fato_contrato_serie")],
        # o ano do incentivo vem do CPB da obra (B + dois dígitos do ano de emissão)
        "incentivo": [2000 + int(r[0][1:3]) for r in con.execute(
            "select cpb from fato_fomento_indireto where cpb like 'B__%'") if r[0][1:3].isdigit()],
        "retorno": [int(r[0][:4]) for r in con.execute("select data_exibicao from fato_retorno_fsa_contrato where data_exibicao is not null")],
        "receitas": [r[0] for r in con.execute("select ano from fato_receita")],
    }
    SAIDA.write_text(json.dumps({"rede": rede, "fios": fios, "camadas": camadas}, ensure_ascii=False, separators=(",", ":")))
    print(json.dumps(rede, ensure_ascii=False), fios["colunas"], fios["totais"], SAIDA.stat().st_size)
    print({k: (min(v), max(v), len(v)) for k, v in camadas.items()})


if __name__ == "__main__":
    main()

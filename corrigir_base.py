#!/usr/bin/env python3
"""Aplica à fsa.db as correções da auditoria de 25/12/2026. Pode rodar mais de uma vez.

  · fato_receita           — inclui a Condecine-Remessa de 2022, negativa (devolução), que faltava;
  · fato_agregado_anual    — Bahia estava um ano antes do devido; Paraná/2015 com um dígito trocado
                             (Tabela 16 do Relatório de Gestão de 2015, p. 19);
  · fato_exibicao_uf       — populações de Rondônia e Roraima estavam trocadas;
  · fato_contrato_serie    — desfaz os vínculos com curtas homônimos (VINCULOS_RECUSADOS);
  · visões e metadados     — funil sem vínculo inseguro nem contrato repetido; coberturas corretas;
  · fato_contrato_oca      — versão de junho/2024, sem uso, substituída por fato_contrato_serie: sai.

A população dos municípios é refeita à parte, pelo código do IBGE: importar_populacao_ibge.py.

Uso: $ python3 corrigir_base.py [--db data/fsa.db]
Depois: `sha256sum data/fsa.db > data/fsa.db.sha256` e publicar a nova release.
"""
from __future__ import annotations

import argparse
import sqlite3
import sys
from typing import Optional

from importar_contratos_fsa import VINCULOS_RECUSADOS

REMESSA_2022 = -6_214_150.62
# Tabela 16 do Relatório de Gestão do FSA de 2015, valor selecionado (R$)
BAHIA = {2010: 300_000.0, 2011: 1_363_000.0, 2013: 2_397_355.0, 2014: 11_054_959.0, 2015: 7_468_708.0}
PARANA_2015 = 8_032_336.0
TOTAL_TABELA_16 = 923_982_648.0

VISOES = {
    "vw_funil_fomento": """CREATE VIEW vw_funil_fomento AS
SELECT ano, SUM(valor) AS selecionado FROM fato_agregado_anual WHERE metrica = 'valor_selecionado' GROUP BY ano ORDER BY ano""",
    "vw_funil_fomento_mercado": """CREATE VIEW vw_funil_fomento_mercado AS
WITH elo AS (  -- um CPB por contrato: o que tem bilheteria, se houver
    SELECT pc.n_contrato_norm, COALESCE(MIN(b.cpb), MIN(pc.cpb)) AS cpb
    FROM ponte_contrato_cpb pc LEFT JOIN fato_bilheteria b ON b.cpb = pc.cpb GROUP BY pc.n_contrato_norm)
SELECT COALESCE(la.linha_acao, 'N/I') AS linha_acao, c.n_contrato, c.valor_contratado,
       CASE WHEN e.cpb IS NULL THEN 'sem_CPB' WHEN b.cpb IS NULL THEN 'CPB_sem_sala' ELSE 'em_cartaz' END AS estagio,
       b.publico, b.renda
FROM fato_contrato c
LEFT JOIN dim_linha_acao la ON la.linha_acao_id = c.linha_acao_id
LEFT JOIN elo e ON e.n_contrato_norm = c.n_contrato_norm
LEFT JOIN fato_bilheteria b ON b.cpb = e.cpb""",
    "vw_serie_funil": """CREATE VIEW vw_serie_funil AS
SELECT s.ano_contrato, s.chamada_publica,
       CASE WHEN s.chamada_publica LIKE '%PRODECINE%' THEN 'PRODECINE (cinema)'
            WHEN s.chamada_publica LIKE '%PRODAV%' THEN 'PRODAV (TV/VoD)'
            WHEN s.chamada_publica LIKE '%PROINFRA%' THEN 'PROINFRA' ELSE 'outras' END AS programa,
       CASE WHEN s.cpb IS NULL OR s.cpb_score < 0.95 THEN 'sem_CPB'
            WHEN b.cpb IS NULL THEN 'CPB_sem_sala' ELSE 'em_cartaz' END AS estagio,
       s.valor_contratado, s.valor_liberado, b.publico, b.renda
FROM fato_contrato_serie s
LEFT JOIN fato_bilheteria b ON b.cpb = s.cpb AND s.cpb_score >= 0.95""",
}


def aplicar(con: sqlite3.Connection) -> dict:
    """Todas as correções, numa transação; falha se a tabela de 2015 não fechar com o total impresso."""
    with con:
        rel = con.execute("SELECT relatorio_id FROM dim_relatorio WHERE ano_exercicio = 2022").fetchone()[0]
        con.execute("DELETE FROM fato_receita WHERE ano = 2022 AND fonte_receita = 'condecine - remessa'")
        con.execute("INSERT INTO fato_receita (relatorio_id, ano, fonte_receita, valor) VALUES (?, 2022, 'condecine - remessa', ?)",
                    (rel, REMESSA_2022))

        rel = con.execute("SELECT relatorio_id FROM dim_relatorio WHERE ano_exercicio = 2015").fetchone()[0]
        con.execute("DELETE FROM fato_agregado_anual WHERE uf = 'BA'")
        con.executemany("INSERT INTO fato_agregado_anual (relatorio_id, ano, uf, metrica, valor) VALUES (?,?,'BA','valor_selecionado',?)",
                        [(rel, a, v) for a, v in BAHIA.items()])
        con.execute("UPDATE fato_agregado_anual SET valor = ? WHERE uf = 'PR' AND ano = 2015", (PARANA_2015,))
        total = con.execute("SELECT SUM(valor) FROM fato_agregado_anual").fetchone()[0]
        if abs(total - TOTAL_TABELA_16) > 0.5:
            raise ValueError(f"Tabela 16: soma {total:.2f}, esperado {TOTAL_TABELA_16:.2f}")
        con.execute("UPDATE dim_relatorio SET observacoes = 'Tabela 16 (distribuição por UF, 2009–2015), lida por OCR e conferida na "
                    "imagem da p. 19 em 25/12/2026: a soma das UFs fecha com o total impresso.' WHERE ano_exercicio = 2015")

        pop = dict(con.execute("SELECT uf, populacao FROM fato_exibicao_uf WHERE uf IN ('RO', 'RR')"))
        if pop["RO"] < pop["RR"]:       # Rondônia tem mais que o dobro da população de Roraima
            for uf, p in (("RO", pop["RR"]), ("RR", pop["RO"])):
                con.execute("UPDATE fato_exibicao_uf SET populacao = ?, salas_por_100mil_hab = salas * 100000.0 / ? WHERE uf = ?",
                            (p, p, uf))

        n = sum(con.execute("UPDATE fato_contrato_serie SET cpb = NULL, cpb_metodo = NULL, cpb_score = 0.0 "
                            "WHERE n_contrato = ? AND cpb = ?", (c, cpb)).rowcount for (c, cpb) in VINCULOS_RECUSADOS)

        con.execute("DROP TABLE IF EXISTS fato_contrato_oca")
        for nome, ddl in VISOES.items():
            con.execute(f"DROP VIEW IF EXISTS {nome}")
            con.execute(ddl)

        con.execute("UPDATE meta_tabela SET fonte = 'Relatórios de Gestão do FSA (texto nativo de 2019 a 2022; OCR em 2023 e 2024)', "
                    "cobertura = '2019–2024, granularidade: ano × fonte' WHERE tabela = 'fato_receita'")
        meta = [("fato_receita", "valor", "Valor da receita no ano (R$ correntes).",
                 "Pode ser negativo quando houve devolução (Condecine-Remessa em 2022). A remuneração de depósitos de 2020 reúne "
                 "recolhimentos acumulados de vários exercícios (Resolução CGFSA 205/2020)."),
                ("vw_serie_funil", "publico", "Público da obra ligada ao contrato (vínculo ≥ 0,95).",
                 "Repete-se em cada contrato da mesma obra: não somar.")]
        con.executemany("DELETE FROM meta_coluna WHERE tabela = ? AND coluna = ?", [m[:2] for m in meta])
        con.executemany("INSERT INTO meta_coluna (tabela, coluna, descricao, ressalva) VALUES (?,?,?,?)", meta)
    return {"receita_2022": round(con.execute("SELECT SUM(valor) FROM fato_receita WHERE ano = 2022").fetchone()[0], 2),
            "tabela_16": total, "vinculos_desfeitos": n}


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--db", default="data/fsa.db")
    a = ap.parse_args(argv)
    con = sqlite3.connect(a.db)
    try:
        for k, v in aplicar(con).items():
            print(f"  {k}: {v}")
        con.execute("VACUUM")
    finally:
        con.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Testes offline dos importadores das séries do OCA e das pontes da ANCINE."""
import sqlite3

import pytest

import importar_pontes_ancine as pontes
import importar_series_oca as oca


def _metas(con):
    con.execute("CREATE TABLE meta_tabela (tabela TEXT, descricao TEXT, fonte TEXT, cobertura TEXT)")
    con.execute("CREATE TABLE meta_coluna (tabela TEXT, coluna TEXT, descricao TEXT, ressalva TEXT)")


def test_series_do_oca_conferem_com_o_percentual_impresso_e_podem_ser_regravadas():
    con = sqlite3.connect(":memory:")
    _metas(con)
    assert oca.aplicar(con) == oca.aplicar(con) == 17
    assert con.execute("SELECT publico_total, salas FROM fato_mercado_salas_anual WHERE ano = 2025").fetchone() == (112_766_646, 3544)
    assert con.execute("SELECT COUNT(*) FROM meta_tabela").fetchone() == (1,)


def test_erro_de_transcricao_e_recusado():
    with pytest.raises(ValueError, match="2019"):
        oca.conferir({2019: (177_719_156, 25_052_777, 3507, 13.5)})


def _base():
    con = sqlite3.connect(":memory:")
    _metas(con)
    con.execute("CREATE TABLE ponte_contrato_cpb (ponte_id, n_contrato_norm, n_contrato_fonte, cpb, titulo_obra_fonte, fonte)")
    con.execute("CREATE TABLE fato_fomento_indireto (id, cpb, titulo, numero_salic, mecanismo, valor, fonte)")
    con.execute("INSERT INTO ponte_contrato_cpb VALUES (1, '1237', '1237', 'B1', 'X', 'antiga')")
    con.execute("INSERT INTO fato_fomento_indireto VALUES (1, 'B9', 'Y', '000001', NULL, NULL, 'antiga')")
    return con


TEXTOS = {"fsa": '\ufeffTITULO_ORIGINAL;CPB;NUMERO_CONTRATO_FSA\n"""X""";B1;01237\nY;B2;02025\nY;B2;02025\n',
          "indireto": "TITULO_ORIGINAL;CPB;NUMERO_SALIC\nZ;B3;030147\n"}


def test_pontes_sao_refeitas_e_contam_o_que_mudou():
    con = _base()
    r = pontes.aplicar(con, TEXTOS, {"fsa": "f", "indireto": "i"}, minimo=1)
    assert r == {"contrato_cpb": 2, "contrato_novos": 1, "contrato_retirados": 0,
                 "salic_cpb": 1, "salic_novos": 1, "salic_retirados": 1}
    assert con.execute("SELECT n_contrato_norm, titulo_obra_fonte FROM ponte_contrato_cpb ORDER BY 1").fetchall() == [("1237", "X"), ("2025", "Y")]
    assert con.execute("SELECT numero_salic FROM fato_fomento_indireto").fetchall() == [("030147",)]   # zero à esquerda mantido


def test_arquivo_truncado_nao_apaga_a_tabela():
    con = _base()
    with pytest.raises(ValueError, match="incompleto"):
        pontes.aplicar(con, TEXTOS, {"fsa": "f", "indireto": "i"})
    assert con.execute("SELECT COUNT(*) FROM ponte_contrato_cpb").fetchone() == (1,)

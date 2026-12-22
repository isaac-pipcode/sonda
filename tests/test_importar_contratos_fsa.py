"""Contratos do FSA com número: leitura, agrupamento por contrato e regra de vínculo à obra."""
import sqlite3

import pytest

import importar_contratos_fsa as imp
import importar_listagens_ancine as lst
from sonda import fsa

CAB = ("NUM_CONTRATO;TITULO_PROJETO;CHAMADA_PUBLICA;ANO_EDITAL;CNPJ_PROPONENTE;RAZAO_SOCIAL_PROPONENTE;CNPJ_PRODUTORA;"
       "RAZAO_SOCIAL_PRODUTORA;CNPJ_PROGRAMADORA;RAZAO_SOCIAL_PROGRAMADORA;DATA_EXTRATO_CONTRATO_DOU;VALOR_CONTRATO_DOU;"
       "DATA_PRIMEIRO_DESEMBOLSO;VALOR_TOTAL_LIBERADO")


def _linha(n, titulo, valor, chamada="PRODAV 01", cnpj="11.111.111/0001-11"):
    return f'{n};{titulo};{chamada};2018;{cnpj};P;{cnpj};P;00.000.000/0000-0-;-;14/03/2018;R$ {valor};;R$ {valor}'


def test_uma_linha_por_contrato_com_valores_somados():
    linhas = imp.ler_contratos("\n".join([CAB, _linha("PR-1", "A", "1.000,50"), _linha("PR-1", "A", "3.000,00", "SUPORTE"),
                                          _linha("-", "SEM NÚMERO", "10,00"), _linha("-", "OUTRO", "20,00")]))
    c = imp.agrupar(linhas)
    assert len(c) == 3
    assert c[0]["contratado"] == pytest.approx(4000.5) and c[0]["n_parcelas"] == 2
    assert c[0]["chamada"] == "SUPORTE"                 # a chamada é a de maior valor
    assert c[0]["cnpj_programadora"] is None and c[1]["n_contrato"] is None


def _contrato(n, titulo, cnpj="11111111000111"):
    return {"n_contrato_norm": n, "titulo": titulo, "cnpj_produtora": cnpj, "cnpj_proponente": cnpj}


def test_regra_de_vinculo_da_mais_a_menos_segura():
    ponte = {"1": [("B1", "Nome Final Da Obra")], "2": [("B2", "Série Um"), ("B3", "Série Dois")], "3": [("B4", "X"), ("B5", "Y")]}
    raizes = {"B6": {"11111111"}, "B7": {"22222222"}, "B8": {"11111111"}, "B9": {"99999999"}}
    titulos = {"arabia": {"B8"}, "homonimo": {"B9"}}
    cs = [_contrato("1", "Título de trabalho"), _contrato("2", "Série Dois"), _contrato("3", "Z"), _contrato("4", "W"),
          _contrato("5", "V"), _contrato("6", "Arábia"), _contrato("7", "Homônimo"), _contrato(None, "Nada")]
    imp.ligar(cs, ponte, {"4": ("B6", 1.0), "5": ("B7", 0.8)}, raizes, titulos)
    assert [(c["cpb"], c["cpb_metodo"], c["cpb_score"]) for c in cs] == [
        ("B1", "num_contrato", 1.0),            # o número vale mesmo com o título mudado
        ("B3", "num_contrato", 1.0),            # vários CPBs: o de mesmo título
        ("B4", "ambiguo", 0.6),
        ("B6", "num_contrato_lai", 1.0),
        (None, None, 0.0),                      # CPB da LAI é de outra produtora
        ("B8", "titulo_cnpj", 0.95),
        ("B9", "titulo_sem_cnpj", 0.6),         # homônimo de outra produtora fica fora das análises
        (None, None, 0.0)]


def test_listagem_ignora_cabecalho_e_notas_e_nao_inventa_cpb():
    L = lst.linhas_listagem([("Listagem",) + (None,) * 12, ("Ano",) + ("x",) * 12,
                             (1995, "-", "Sem Cpb", "D", "Ficção", "P", "RJ", "-", "-", "R", "ND", 10, 5.5),
                             (2018, "B1700085300000", "Arábia", "D", "Ficção", "P", "MG", "-", "-", "E", 7, 11565, 1.0),
                             ("1. Nota",) + (None,) * 12])
    assert [r["cpb"] for r in L] == [None, "B1700085300000"]
    assert L[0]["salas"] is None and L[1]["salas"] == 7


def test_scb_ignora_cpbs_soltos_nas_notas():
    assert len(lst.linhas_scb([("CPB / ROE", "Título") + (None,) * 6,
                               ("B1900576900000", "MINHA MÃE", "FICÇÃO", 2019, 10, 2, 1, 5.0), ("B2000202000000",) + (None,) * 7])) == 1


@pytest.fixture(scope="module")
def con():
    if not fsa.disponivel():
        pytest.skip("fsa.db ausente")
    c = fsa._conn_sqlite()
    yield c
    c.close()


def test_base_preserva_os_totais_do_arquivo_oficial(con):
    a = con.execute("SELECT SUM(valor_contratado), SUM(valor_liberado) FROM fato_contrato_fsa_linha").fetchone()
    b = con.execute("SELECT SUM(valor_contratado), SUM(valor_liberado) FROM fato_contrato_serie").fetchone()
    assert tuple(a) == pytest.approx(tuple(b))


def test_todo_contrato_da_lai_existe_na_serie(con):
    assert con.execute("SELECT COUNT(*) FROM vw_retorno_contrato").fetchone()[0] == \
        con.execute("SELECT COUNT(*) FROM fato_retorno_fsa_contrato").fetchone()[0] == 717


def test_arabia_tem_investimento_e_retorno_do_mesmo_contrato(con):
    r = con.execute("SELECT cpb, valor_liberado, taxa_retorno FROM vw_retorno_contrato WHERE n_contrato = 'PR-01.948'").fetchone()
    assert tuple(r)[:2] == ("B1700085300000", 184000.0) and r["taxa_retorno"] == pytest.approx(0.3429, abs=1e-4)


def test_nenhuma_obra_devolve_mais_que_o_liberado_por_falta_de_vinculo(con):
    """Taxas acima de 100% na base anterior vinham de contratos sem obra."""
    assert con.execute("SELECT COUNT(*) FROM vw_retorno_obra WHERE taxa_retorno > 1 AND investimento_incompleto = 1").fetchone()[0] == 0

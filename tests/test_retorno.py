"""Retorno ao FSA por obra (LAI 01481.000708/2026-13): importador, vínculo e hipótese.

Os testes do importador usam uma base SQLite mínima em memória; os da hipótese e da
rota leem a fsa.db real e são pulados quando ela ainda não traz a tabela da LAI.
"""
import sqlite3

import pytest
from fastapi.testclient import TestClient

import importar_retorno_lai as imp
from sonda import fsa, retorno


def test_contrato_norm_tira_prefixo_e_zeros():
    assert imp.contrato_norm("PR-02.575") == "2575"
    assert imp.contrato_norm("DG-0123") == "123"


def test_normalizar_comeca_no_cabecalho_e_ignora_linhas_vazias():
    linhas = [["Resposta ao pedido"], [], ["Nº CONTRATO", "CPB", "TÍTULO"],
              ["PR-1", "B1", "FILME UM", "Ficção", "Longa", "Salas", "2018-05-01", "1.234,50"],
              [None, None], ["PR-2", None, "SEM CPB"]]
    out = imp.normalizar(linhas)
    assert [r["n_contrato"] for r in out] == ["PR-1"]
    assert out[0]["retorno"] == pytest.approx(1234.5)


def _base_minima() -> sqlite3.Connection:
    con = sqlite3.connect(":memory:")
    con.executescript("""
        CREATE TABLE fato_bilheteria (cpb TEXT, titulo TEXT, ano_lancamento INT, tipo_obra TEXT, publico REAL, renda REAL, distribuidora TEXT);
        CREATE TABLE ponte_contrato_cpb (n_contrato_norm TEXT, cpb TEXT, titulo_obra_fonte TEXT);
        CREATE TABLE fato_contrato_serie (cpb TEXT, cpb_score REAL, valor_contratado REAL, valor_liberado REAL, ano_contrato INT,
                                          uf_proponente TEXT, razao_proponente TEXT);
        CREATE TABLE meta_tabela (tabela TEXT, descricao TEXT, fonte TEXT, cobertura TEXT);
        CREATE TABLE meta_coluna (tabela TEXT, coluna TEXT, descricao TEXT, ressalva TEXT);
        INSERT INTO fato_bilheteria VALUES ('B1','FILME UM',2018,'Ficção',100000,1500000,'D'), ('B9','OUTRO NOME',2019,'Ficção',500,7000,'D'),
                                           ('B5','A OBRA CERTA',2020,'Doc',2000,30000,'D');
        INSERT INTO ponte_contrato_cpb VALUES ('3','B5','A OBRA CERTA');
        INSERT INTO fato_contrato_serie VALUES ('B1',1.0,1000000,1000000,2016,'RJ','P'), ('B5',1.0,200000,200000,2017,'SP','Q');
    """)
    return con


def test_vinculo_titulo_ponte_e_coringa():
    linhas = [
        {"n_contrato": "PR-1", "n_contrato_norm": "1", "cpb": "B1", "titulo": "Filme Um", "retorno": 100.0},
        # CPB coringa (3 títulos distintos); o nº do contrato leva à obra certa pela ponte
        {"n_contrato": "PR-3", "n_contrato_norm": "3", "cpb": "BX", "titulo": "A Obra Certa", "retorno": 50.0},
        {"n_contrato": "PR-4", "n_contrato_norm": "4", "cpb": "BX", "titulo": "Outro Projeto", "retorno": 10.0},
        {"n_contrato": "PR-5", "n_contrato_norm": "5", "cpb": "BX", "titulo": "Terceiro", "retorno": 10.0},
        # CPB conhecido, título diferente: fica, com confiança menor
        {"n_contrato": "PR-6", "n_contrato_norm": "6", "cpb": "B9", "titulo": "Título De Trabalho", "retorno": 5.0},
    ]
    c = imp.resolver_obras(_base_minima(), linhas)
    por = {r["n_contrato"]: r for r in linhas}
    assert por["PR-1"]["metodo_vinculo"] == "lai_titulo_confere" and por["PR-1"]["cpb_resolvido"] == "B1"
    assert por["PR-3"]["metodo_vinculo"] == "ponte_contrato" and por["PR-3"]["cpb_resolvido"] == "B5"
    assert por["PR-4"]["cpb_resolvido"] is None and por["PR-4"]["cpb_coringa"] == 1
    assert por["PR-6"]["metodo_vinculo"] == "lai_cpb_titulo_difere" and por["PR-6"]["confianca"] == 0.8
    assert sum(c.values()) == len(linhas)


def test_aplicar_cria_visao_por_obra_com_taxa_e_marca_incompleto():
    con = _base_minima()
    linhas = [{"n_contrato": f"PR-{i}", "n_contrato_norm": str(i), "cpb": "B1", "titulo": "FILME UM", "tipo_obra": None, "formato": None,
               "destinacao": None, "data_exibicao": None, "retorno": 60000.0} for i in (1, 2)]
    res = imp.aplicar(con, linhas, "teste")
    assert res["obras"] == 1
    o = dict(zip([d[0] for d in con.execute("SELECT * FROM vw_retorno_obra").description], con.execute("SELECT * FROM vw_retorno_obra").fetchone()))
    assert o["retorno_fsa"] == 120000 and o["taxa_retorno"] == pytest.approx(0.12)
    assert o["retorno_por_espectador"] == pytest.approx(1.2)
    assert o["investimento_incompleto"] == 1          # 2 contratos com retorno, 1 ligado na série


def test_spearman():
    assert retorno.spearman([1, 2, 3, 4], [10, 20, 30, 40]) == 1.0
    assert retorno.spearman([1, 2, 3, 4], [4, 3, 2, 1]) == -1.0
    assert retorno.spearman([1, 2], [1, 2]) is None


com_lai = pytest.mark.skipif(not (fsa.disponivel() and retorno.disponivel()), reason="fsa.db sem a tabela da LAI")


@com_lai
def test_hipotese_na_base_real():
    h = retorno.hipotese()
    p = h["principal"]
    assert h["universo"]["obras_no_teste"] == p["n"] > 200
    q = p["quadrantes"]
    assert sum(g["n"] for g in q.values()) == p["n"]
    # o achado central: FSA liberado e público acima das medianas retornam, em proporção, mais que ambos até as medianas
    assert q["liberado_acima_publico_acima"]["taxa_agregada"] > q["liberado_ate_publico_ate"]["taxa_agregada"]
    assert p["spearman_taxa_x_publico"] > p["spearman_taxa_x_investimento"]
    assert len(p["matriz_investimento_x_publico"]) == 4
    assert h["sensibilidade_ausentes_zero"]["n"] > p["n"]
    assert not any(o.get("investimento_incompleto") for o in retorno.obras() if retorno._no_teste(o))


@com_lai
def test_rota_retorno():
    from sonda.api import app
    r = TestClient(app).get("/api/retorno")
    assert r.status_code == 200
    d = r.json()["dados"]
    assert len(d["obras"]) > 400 and "no_teste" in d["obras"][0]
    assert d["hipotese"]["ressalvas"] == r.json()["avisos"]

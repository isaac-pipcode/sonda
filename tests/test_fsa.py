"""Testes da base FSA (leitura in-place). Sem Postgres, sem rede.

Usam o fallback sqlite3 quando o sqlite_scanner do DuckDB não está disponível.
"""
import pytest

from sonda import fsa

pytestmark = pytest.mark.skipif(not fsa.disponivel(), reason="data/fsa.db ausente")


def test_inventario_lista_tabelas_e_visoes():
    inv = fsa.inventario()["itens"]
    nomes = {i["nome"] for i in inv}
    # núcleos esperados da base
    assert "fato_contrato_serie" in nomes
    assert "vw_serie_fomento_mercado" in nomes
    # a visão pareada tem 770 obras na base de 2026-12-09 (749 na de 2026-10), 1.156 na de 2026-12-22 e
    # 1.181 na de 2026-12-25, com as obras que só a listagem do OCA traz e a ponte contrato–obra atualizada
    vw = next(i for i in inv if i["nome"] == "vw_serie_fomento_mercado")
    assert vw["registros"] == 1181


def test_publico_principal_segue_a_regra_das_fontes():
    """OCA até 2025; SCB (sem renda) em 2026; a linha principal da distribuidora segue registrada à parte."""
    con = fsa._conn_sqlite()
    try:
        obra = lambda cpb: tuple(con.execute("SELECT publico, ano_lancamento, renda IS NULL FROM fato_bilheteria WHERE cpb = ?",  # noqa: E731
                                             (cpb,)).fetchone())
        titulo = lambda t: con.execute("SELECT cpb FROM fato_bilheteria WHERE titulo = ?", (t,)).fetchone()[0]  # noqa: E731
        assert obra("B2400324700000") == (5710893, 2024, 0)                  # Ainda Estou Aqui
        assert obra(titulo("O QUATRILHO"))[:2] == (1117644, 1995)            # antes: 512, do relançamento de 2025
        assert obra(titulo("OS FAROFEIROS 3")) == (1063012, 2026, 1)         # antes: 301
        dist = [r[0] for r in con.execute("SELECT publico FROM fato_bilheteria_distribuidora WHERE cpb = 'B2400324700000' "
                                          "ORDER BY principal DESC")]
        assert dist == [5856874, 738]
    finally:
        con.close()


def test_correcoes_da_auditoria_de_dezembro():
    con = fsa._conn_sqlite()
    try:
        um = lambda sql: con.execute(sql).fetchone()[0]  # noqa: E731
        assert um("SELECT SUM(valor) FROM fato_receita WHERE ano = 2022") == pytest.approx(1075804543.12)
        assert um("SELECT SUM(valor) FROM fato_agregado_anual") == 923982648
        assert um("SELECT valor FROM fato_agregado_anual WHERE uf = 'BA' AND ano = 2015") == 7468708
        assert um("SELECT populacao FROM fato_exibicao_uf WHERE uf = 'RO'") > 2 * um("SELECT populacao FROM fato_exibicao_uf WHERE uf = 'RR'")
        assert um("SELECT COUNT(*) FROM fato_contrato_serie WHERE n_contrato IN ('PR-04.948', 'PR-05.714', 'PR-05.042', 'DG-01.537') "
                  "AND cpb IS NOT NULL") == 0
    finally:
        con.close()


def test_dicionario_traz_ressalvas():
    dic = fsa.dicionario()
    assert any(t["tabela"] == "fato_contrato_serie" for t in dic["tabelas"])
    # valor_contratado carrega a ressalva do IPCA (asterisco)
    vc = next(c for c in dic["colunas"]
              if c["tabela"] == "fato_contrato_serie" and c["coluna"] == "valor_contratado")
    assert "IPCA" in (vc["ressalva"] or "")


def test_consulta_anexa_asteriscos_das_colunas():
    res = fsa.consultar("fato_contrato_serie", limite=5)
    assert len(res["linhas"]) == 5
    # a consulta devolve as ressalvas das colunas retornadas
    assert "valor_contratado" in res["ressalvas"]
    assert "IPCA" in res["ressalvas"]["valor_contratado"]["ressalva"]


def test_consulta_recusa_nome_fora_da_whitelist():
    with pytest.raises(ValueError):
        fsa.consultar("sqlite_master; DROP TABLE x")

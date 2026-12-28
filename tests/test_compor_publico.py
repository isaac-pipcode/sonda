"""Regra do público principal: OCA, depois SCB (só lançamentos de 2026), depois distribuidora."""
import compor_publico as c

D = lambda ano, p=10: {"ano": ano, "publico": p, "renda": 100.0}  # noqa: E731
S = {"publico": 99}


def test_listagem_do_oca_prevalece_sobre_o_dado_da_lai():
    assert c.escolher(D(2025), D(1995, 50), S) == (c.FONTE_LISTAGEM, D(1995, 50))


def test_scb_so_em_2026_e_sem_renda():
    assert c.escolher(D(2026), None, S) == (c.FONTE_SCB, {"ano": 2026, "publico": 99, "renda": None})
    assert c.escolher(D(2024), None, S)[0] == c.FONTE_DISTRIBUIDORAS
    assert c.escolher(D(2026), None, None)[0] == c.FONTE_DISTRIBUIDORAS


def test_listagem_sem_publico_cede_ao_arquivo_por_distribuidora():
    assert c.escolher(D(2010), D(2010, None), None) == (c.FONTE_DISTRIBUIDORAS, D(2010))
    assert c.escolher(None, D(2010, None), None)[0] == c.FONTE_LISTAGEM


def test_excecao_nominal_usa_o_arquivo_por_distribuidora():
    cpb = "B2500325300000"  # O Agente Secreto
    assert c.escolher(D(2025, 2477348), D(2025, 1063684), S, cpb) == (c.FONTE_DISTRIBUIDORAS, D(2025, 2477348))
    assert c.escolher(None, D(2025), S, cpb)[0] == c.FONTE_LISTAGEM   # sem a fonte da exceção, vale a regra geral

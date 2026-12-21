"""Séries cruzadas: variáveis anuais da fsa.db alinhadas pelo ano."""
import pytest

from sonda import cruzar, fsa

pytestmark = pytest.mark.skipif(not fsa.disponivel(), reason="fsa.db ausente")


def test_series_alinhadas_pelo_ano_sem_zero_inventado():
    r = cruzar.calcular()
    ids = {v["id"] for v in r["variaveis"]}
    assert {"receita_total", "retorno_obras", "fsa_liberado", "publico_brasileiras"} <= ids
    por_ano = {l["ano"]: l for l in r["linhas"]}
    assert por_ano[2016]["receita_total"] is None          # receitas só de 2019 a 2024: nulo, não zero
    assert por_ano[2019]["receita_total"] > por_ano[2019]["retorno_obras"] > 0
    assert all(set(l) == ids | {"ano"} for l in r["linhas"])
    assert all(z["num"] in ids and z["den"] in ids for z in r["razoes"])

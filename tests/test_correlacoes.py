"""Correlações do retorno ao FSA: a estatística e as leituras que a tela afirma."""
import pytest
from fastapi.testclient import TestClient

from sonda import correlacoes as c
from sonda import fsa


def _obras(xs, ys, zs):
    return [{"cpb": str(i), "x": x, "y": y, "z": z} for i, (x, y, z) in enumerate(zip(xs, ys, zs))]


def test_correlacao_simples_e_intervalo():
    r = c.correlacao(_obras(range(20), [v ** 3 for v in range(20)], [0] * 20), "x", "y")
    assert (r["r"], r["de"], r["ate"], r["n"]) == (1.0, 1.0, 1.0, 20)
    ys = [3, 1, 4, 2, 6, 5, 9, 7, 8, 12, 10, 11]
    r = c.correlacao(_obras(range(12), ys, [0] * 12), "x", "y")
    # Spearman sem empates: 1 − 6Σd²/(n(n²−1))
    d2 = sum((i + 1 - y) ** 2 for i, y in enumerate(ys))
    assert r["r"] == pytest.approx(1 - 6 * d2 / (12 * 143), abs=1e-3)
    assert r["de"] < r["r"] < r["ate"] < 1


def test_correlacao_parcial_desconta_a_medida_comum():
    # x e y só se associam por meio de z: com z constante, o coeficiente cai
    ruido = [0.9, -1.4, 0.3, 1.2, -0.7, -0.2, 1.5, -1.1, 0.6, -0.9, 0.1, 1.3, -1.6, 0.8, -0.4]
    L = _obras([i + ruido[i] for i in range(15)], [i + ruido[(i * 7 + 3) % 15] for i in range(15)], range(15))
    simples, parcial = c.correlacao(L, "x", "y")["r"], c.correlacao(L, "x", "y", ("z",))["r"]
    assert simples > 0.8 and abs(parcial) < 0.5


def test_correlacao_ignora_ausentes_e_exige_minimo():
    L = _obras(range(12), range(12), range(12))
    L[0]["y"] = None
    assert c.correlacao(L, "x", "y")["n"] == 11
    assert c.correlacao(L[:5], "x", "y")["r"] is None


def test_pares_conta_so_menos_fsa_e_menos_publico():
    o = lambda f, p, t: {"fsa_liberado": f, "publico": p, "taxa_retorno": t}
    # (1,1)<(2,2): taxa maior; (3,0) não é comparável com as demais
    assert c.pares([o(1, 1, 0.5), o(2, 2, 0.1), o(3, 0, 0.9)]) == {"pares": 1, "taxa_maior": 1, "parte": 1.0}
    assert c.pares([o(1, 1, 0.5)])["parte"] is None


com_base = pytest.mark.skipif(not (fsa.disponivel() and c.disponivel()), reason="fsa.db sem a LAI ou a listagem")


@com_base
def test_leituras_da_tela_valem_na_base_real():
    """A prosa da tela afirma estes sentidos: se a base mudar e um deles cair, o texto precisa mudar."""
    d = c.calcular()
    v, p = d["variantes"], d["variantes"]["principal"]
    fp, pf = "taxa_fsa_mantido_publico", "taxa_publico_mantido_fsa"
    assert d["universo"]["n"] == p["n"] == len(d["obras"])
    # o público se associa à taxa em todas as variantes
    assert all(x[k]["de"] > 0 for x in v.values() for k in ("taxa_publico", pf, "taxa_publico_mantidos_fsa_ano"))
    # o FSA, com público constante: negativo na principal e em 2016–2019; sem sinal definido em 2020–2023
    assert p[fp]["ate"] < 0 and v["lancadas_2016_2019"][fp]["ate"] < 0
    assert v["lancadas_2020_2023"][fp]["de"] < 0 < v["lancadas_2020_2023"][fp]["ate"]
    z = v["ausentes_zero"]["taxa_fsa_mantidos_publico_ano"]
    assert z["de"] < 0 < z["ate"]
    # mais FSA, mais retorno em reais (público constante)
    assert d["retorno_absoluto"]["fsa_mantido_publico"]["de"] > 0
    # pares: maioria em 2018, minoria no conjunto
    assert next(a for a in d["por_ano"] if a["ano"] == 2018)["parte"] > 0.5 > d["pares_mesmo_ano"]["parte"]
    ar, fa = (o["posicoes"] for o in d["caso"]["obras"])
    assert ar["taxa_retorno"] < fa["taxa_retorno"] and ar["retorno_fsa"] < fa["retorno_fsa"] and ar["publico"] > fa["publico"]


@com_base
def test_rota_correlacoes():
    from sonda.api import app
    r = TestClient(app).get("/api/retorno/correlacoes")
    assert r.status_code == 200
    assert r.json()["avisos"] == r.json()["dados"]["ressalvas"]

"""Mesa de recorte: leitura sobre a fsa.db real (baixada pelo pin) e rotas da API.

As rotas que gravam (recortes salvos, pedidos, apoios) precisam do Postgres;
sem banco alcançável, esses testes são pulados.
"""
import psycopg
import pytest
from fastapi.testclient import TestClient

from sonda import fsa, mesa
from sonda.config import CONFIG

pytestmark = pytest.mark.skipif(not fsa.disponivel(), reason="fsa.db ausente")


@pytest.fixture(scope="module")
def D():
    return mesa.carregar()


@pytest.fixture(scope="module")
def cli():
    from sonda import db
    from sonda.api import app
    yield TestClient(app)
    if db._pool is not None:          # fecha o pool para não deixar threads penduradas
        db._pool.close()
        db._pool = None


def _banco_ok() -> bool:
    try:
        with psycopg.connect(CONFIG.database_url, connect_timeout=2):
            return True
    except Exception:
        return False


# obras com vínculo ≥ 0,95 e lançamento em salas em qualquer das fontes
N_FSA = 1181

precisa_banco = pytest.mark.skipif(not _banco_ok(), reason="Postgres indisponível")


# ── módulo ──────────────────────────────────────────────────────────────────

def test_entidades_tem_o_tamanho_das_tabelas(D):
    assert len(D.contratos) == 5474
    assert len(D.agentes) == 12086
    assert len(D.municipios) == 502
    assert len(D.obras) >= 2293


def test_retorno_por_obra_bate_com_a_visao_pareada(D):
    """As obras com FSA da mesa são as de vw_serie_fomento_mercado."""
    r = mesa.recorte("obras", {"fomento": "fsa"}, D=D)
    assert r["total"] == N_FSA
    assert r["titulo"] == "1.181 obras com fomento do FSA"
    faixas = {f["base"]: f for f in r["faixas"]}
    assert faixas["Contratos do FSA"]["pct"] == 100.0
    assert faixas["Público por município e ano"]["estado"] == "fora"
    ret = faixas["Retorno ao FSA por obra"]
    if D.tem_retorno:                                       # base com a tabela da LAI
        assert ret["estado"] == "factual" and 0 < ret["n"] < N_FSA
    else:
        assert ret["estado"] == "ausente" and "n" not in ret   # ausência não é zero


def test_filtro_e_grupo_do_retorno_lai(D):
    if not D.tem_retorno:
        pytest.skip("base sem a tabela da LAI")
    com = mesa.recorte("obras", {"fomento": "fsa", "retorno": "com"}, D=D)
    sem = mesa.recorte("obras", {"fomento": "fsa", "retorno": "sem"}, D=D)
    assert com["total"] + sem["total"] == N_FSA
    g = mesa.recorte("obras", {"fomento": "fsa", "retorno": "com"}, grupo="porte", medida="taxa_retorno", D=D)["grafico"]
    assert len(g["barras"]) == 4 and all(0 < b["valor"] < 1 for b in g["barras"])


def test_regimes_so_fsa_e_com_incentivo_particionam_o_recorte(D):
    so = mesa.recorte("obras", {"fomento": "so"}, D=D)["total"]
    ambos = mesa.recorte("obras", {"fomento": "ambos"}, D=D)["total"]
    assert so + ambos == N_FSA
    g = mesa.recorte("obras", {"fomento": "fsa"}, grupo="regime", medida="razao", D=D)["grafico"]
    regimes = {b["grupo"]: b for b in g["barras"]}
    assert set(regimes) == {"só FSA", "FSA + incentivo fiscal"}
    assert regimes["só FSA"]["valor"] < regimes["FSA + incentivo fiscal"]["valor"]


def test_vinculo_abaixo_do_limiar_nao_liga_contrato_a_obra(D):
    assert all(c["cpb"] is None for c in D.contratos if (c["score"] or 0) < mesa.LIMIAR_CPB)


def test_filtros_invalidos_sao_ignorados(D):
    f = mesa.limpar_filtros("municipios", {"uf": "XX", "fomento": "fsa", "ano_de": "abc", "texto": "rio"})
    assert f == {"texto": "rio"}


def test_ordenacao_poe_nulos_no_fim(D):
    L = mesa.recorte("obras", {}, ordem="razao", desc=False, D=D)
    assert L["linhas"][0]["razao"] is not None
    ult = mesa.ordenar(mesa.filtrar("obras", {}, D), "razao", False)
    assert ult[-1]["razao"] is None


def test_paginacao(D):
    r1 = mesa.recorte("agentes", {"uf": "RJ"}, pagina=1, D=D)
    r2 = mesa.recorte("agentes", {"uf": "RJ"}, pagina=2, D=D)
    assert len(r1["linhas"]) == mesa.POR_PAGINA
    assert r1["linhas"][0]["cnpj"] != r2["linhas"][0]["cnpj"]
    assert r1["paginas"] == -(-r1["total"] // mesa.POR_PAGINA)


def test_rondonia_tem_seis_municipios_com_sala(D):
    r = mesa.recorte("municipios", {"uf": "RO"}, D=D)
    assert r["titulo"] == "6 municípios em RO"
    assert all(m["uf"] == "RO" for m in r["linhas"])


def test_ficha_da_obra_declara_o_retorno(D):
    """Com a LAI, a ficha traz o devolvido; sem retorno informado, nulo (não zero)."""
    sem = next(o for o in D.obras if o["n_contratos"] and o.get("retorno_fsa") is None)
    f = mesa.ficha("obras", sem["cpb"], D=D)
    assert f["retorno"]["devolvido_ao_fsa"] is None
    assert len(f["ligacoes"]["contratos"]) == sem["n_contratos"]
    if not D.tem_retorno:
        assert any(e["estado"] == "ausente" and e["pedido"] == "retorno" for e in f["elos"])
        return
    com = next(o for o in D.obras if o["n_contratos"] and o.get("retorno_fsa"))
    fc = mesa.ficha("obras", com["cpb"], D=D)
    assert fc["retorno"]["devolvido_ao_fsa"] == pytest.approx(com["retorno_fsa"])


def test_ficha_inexistente(D):
    assert mesa.ficha("obras", "NAO-EXISTE", D=D) is None


def test_busca_acha_obra_sem_acento(D):
    res = mesa.buscar("ainda estou aqui", D=D)
    assert res[0]["entidade"] == "obras" and res[0]["rotulo"] == "AINDA ESTOU AQUI"
    assert mesa.buscar("ab", D=D) == []


def test_csv_tem_cabecalho_e_linha_de_fonte(D):
    txt = mesa.para_csv("municipios", {"uf": "AC"}, D=D).strip().splitlines()
    assert txt[0].startswith("Município,UF,Salas")
    assert txt[-1].startswith("Fonte: Sonda/UFF") and "recorte: 2 municípios em AC" in txt[-1]
    assert len(txt) == 4


# ── API (leitura) ───────────────────────────────────────────────────────────

def test_rota_recorte_com_envelope(cli):
    r = cli.get("/api/recorte", params={"entidade": "obras", "fomento": "fsa", "ordem": "fsa_contratado"})
    assert r.status_code == 200
    j = r.json()
    assert j["proveniencia"]["fixity"] == j["dados"]["versao_base"]
    assert j["dados"]["total"] == N_FSA
    assert j["avisos"]


def test_rota_recorte_entidade_desconhecida(cli):
    assert cli.get("/api/recorte", params={"entidade": "filmes"}).status_code == 422


def test_rota_mesa_ficha_busca_csv(cli):
    assert cli.get("/api/mesa").json()["dados"]["entidades"]["contratos"]["n"] == 5474
    assert cli.get("/api/ficha/municipios/2").json()["dados"]["registro"]["municipio"] == "RIO BRANCO"
    assert cli.get("/api/ficha/obras/NADA").status_code == 404
    assert cli.get("/api/busca", params={"q": "niteroi"}).json()["dados"]
    csv = cli.get("/api/recorte.csv", params={"entidade": "municipios", "uf": "AC"})
    assert csv.headers["content-type"].startswith("text/csv")
    assert "Fonte: Sonda/UFF" in csv.text


# ── API (gravação, com Postgres) ────────────────────────────────────────────

@precisa_banco
def test_salvar_e_reabrir_recorte(cli):
    from sonda.db import init_schema
    init_schema()
    r = cli.post("/api/recortes", json={"nome": "RO", "autor": "teste", "entidade": "municipios",
                                         "filtros": {"uf": "RO", "inventado": "x"}})
    assert r.status_code == 201
    rid = r.json()["dados"]["id"]
    g = cli.get(f"/api/recortes/{rid}").json()
    assert g["dados"]["filtros"] == {"uf": "RO"}
    assert g["dados"]["registros"] == 6
    assert g["avisos"] == []
    assert cli.get("/api/recortes/00000000-0000-0000-0000-000000000000").status_code == 404


@precisa_banco
def test_pedido_novo_e_apoio_sem_vazar_contato(cli):
    from sonda.db import init_schema
    init_schema()
    fila = cli.get("/api/pedidos").json()["dados"]
    ids = {p["id"] for p in fila}
    assert {"sala", "agentes-estado"} <= ids
    assert "retorno" not in ids                     # atendido pela LAI: sai da fila
    assert all(p["tipo"] in ("pedido", "oferta") for p in fila)
    oferta = cli.post("/api/pedidos", json={"tipo": "oferta", "pergunta": "Bilheteria por sala no Pará, 2015–2020",
                                            "entidade": "sala", "autor": "Pesquisa", "contato": "UFPA, a@b.br"})
    assert oferta.status_code == 201 and oferta.json()["dados"]["tipo"] == "oferta"
    assert cli.post("/api/pedidos", json={"tipo": "outro", "pergunta": "xxxxxxxxxxxx", "entidade": "s", "autor": "a",
                                          "contato": "abc"}).status_code == 422
    novo = cli.post("/api/pedidos", json={"pergunta": "Quanto cada sala de Rondônia recebeu do FSA?",
                                          "entidade": "sala", "autor": "Pesquisa", "contato": "UFF, x@y.br"})
    assert novo.status_code == 201
    p = novo.json()["dados"]
    assert p["apoios"] == 1 and "contato" not in p
    ap = cli.post(f"/api/pedidos/{p['id']}/apoio").json()["dados"]
    assert ap["apoios"] == 2
    assert all("contato" not in x for x in cli.get("/api/pedidos").json()["dados"])
    assert cli.post("/api/pedidos/nao-existe/apoio").status_code == 404


def test_obras_da_listagem_entram_com_a_fonte_declarada(D):
    antes_2009 = [o for o in D.obras if o["ano"] and o["ano"] < 2009]
    assert len(antes_2009) > 500 and {o["fonte_publico"] for o in antes_2009} == {mesa.FONTE_LISTAGEM}
    assert len({o["cpb"] for o in D.obras}) == len(D.obras)          # nenhuma obra entra duas vezes


def test_ficha_mostra_as_medidas_de_publico_lado_a_lado(D):
    m = {x["fonte"]: x["publico"] for x in mesa.ficha("obras", "B1700085300000", D=D)["registro"]["medidas_publico"]}
    assert m == {mesa.FONTE_DISTRIBUIDORAS: 11565, mesa.FONTE_LISTAGEM: 11780, mesa.FONTE_SCB: 8786}


def test_retorno_aparece_no_proprio_contrato(D):
    r = mesa.recorte("contratos", {"texto": "PR-01.948"}, D=D)["linhas"]
    assert len(r) == 1 and r[0]["retorno"] == pytest.approx(63095.56) and r[0]["cpb"] == "B1700085300000"


def test_populacao_do_municipio_e_a_do_proprio_estado(D):
    """Regressão: 24 municípios tinham a população de um homônimo de outro estado, e dois, zero."""
    pop = {(m["municipio"], m["uf"]): m["populacao"] for m in D.municipios}
    assert pop[("SANTO ANDRÉ", "SP")] == 782048 and pop[("CAMPO GRANDE", "MS")] == 962883
    assert min(pop.values()) > 1000

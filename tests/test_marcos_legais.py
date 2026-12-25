"""Marcos legais: integridade da curadoria e extração do texto das normas."""
import json
import pathlib

import pytest

pytest.importorskip("bs4")

import baixar_textos_legais as btl

BASE = json.loads(btl.BASE.read_text(encoding="utf-8"))


def test_curadoria_integra():
    normas = {n["id"] for n in BASE["normas"]}
    marcos = {m["id"] for m in BASE["marcos"]}
    periodos = {p["id"]: p for p in BASE["periodos"]}
    assert len(normas) == len(BASE["normas"]) and len(marcos) == len(BASE["marcos"])
    assert {i for m in BASE["marcos"] for i in m["normas"]} == normas
    assert {o["marco"] for o in BASE["orgaos"]} <= marcos
    anos = [m["ano"] for m in BASE["marcos"]]
    assert anos == sorted(anos)
    for m in BASE["marcos"]:
        assert periodos[m["periodo"]]["de"] <= m["ano"] <= periodos[m["periodo"]]["ate"]
        assert m["normas"] or (m["fontes"] and m["sem_norma"])  # todo marco dá acesso a uma fonte


def test_normas_com_texto_tem_arquivo_que_confere():
    for n in BASE["normas"]:
        assert n["fontes"]
        if n.get("texto"):
            doc = json.loads((btl.SAIDA / f"{n['id']}.json").read_text(encoding="utf-8"))
            assert doc["fonte"] in n["fontes"].values() and btl.confere(n, doc["paragrafos"])


def test_extrair_preserva_riscado_e_junta_quebra_simples():
    html = "<body><script>x</script><p>Art. 1º<br>\n Fica <strike>criado</strike> extinto.</p><p> </p><p style='text-decoration: line-through'>Art. 2º</p></body>"
    assert btl.extrair(html, "planalto") == [["Art. 1º Fica ", {"r": "criado"}, " extinto."], [{"r": "Art. 2º"}]]


def test_confere_rejeita_pagina_de_outra_norma():
    n = {"numero": "8.685", "data": "1993-07-20"}
    assert btl.confere(n, [["LEI Nº 8.685, DE 20 DE JULHO DE 1993." + "x" * 400]])
    assert not btl.confere(n, [["LEI Nº 18.685, DE 20 DE JULHO DE 1993." + "x" * 400]])
    assert not btl.confere(n, [["Página não encontrada"]])


def test_relacoes_versionadas_sao_as_do_texto():
    """O JSON publicado é o que o script gera hoje, sempre da norma posterior para a anterior."""
    import gerar_relacoes_normas as grn

    relacoes = grn.gerar()
    assert json.loads(grn.DESTINO.read_text(encoding="utf-8")) == relacoes
    data = {n["id"]: n["data"] for n in BASE["normas"]}
    assert all(data[r["de"]] >= data[r["para"]] and r["trecho"] for r in relacoes)
    tipo = {(r["de"], r["para"]): r["tipo"] for r in relacoes}
    assert tipo["lei-11437-2006", "mpv-2228-1-2001"] == "altera"
    assert tipo["lei-8029-1990", "mpv-151-1990"] == "converte"
    assert tipo["dec-11525-2023", "lcp-195-2022"] == "regulamenta"
    assert tipo["dec-77299-1976", "lei-6281-1975"] == "cita"


def test_mencao_nao_confunde_artigo_com_norma():
    import gerar_relacoes_normas as grn

    n = {"numero": "43", "data": "1966-11-18"}
    assert not list(grn.mencoes("Art. 43. Fica mantida a Biblioteca Nacional.", n))
    assert len(list(grn.mencoes("Revogado pelo Decreto-Lei nº 43, de 1966", n))) == 1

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

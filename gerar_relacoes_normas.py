#!/usr/bin/env python3
"""Extrai do texto das normas as relações entre elas (aba Marcos legais).

Lê `data/marcos_legais.json` e os textos em `web/public/normas/` e grava
`data/relacoes_normas.json`. Cada relação liga uma norma posterior (`de`) a uma
anterior (`para`), com o trecho que a comprova. Tipos, na ordem de precedência:

  converte     a página da medida provisória traz "Convertida na Lei nº …"
  regulamenta  a norma posterior diz "Regulamenta a …"
  altera       o texto da anterior traz a anotação "Redação dada pela", "Incluído
               pela" ou "Revogado pela" norma posterior, ou esta revoga a anterior
  cita         a norma posterior menciona a anterior, sem nenhum dos casos acima

Só conta a menção acompanhada do ano do ato, para não confundir "Decreto-lei nº 43"
com "Art. 43". Não usa rede.

  $ python3 gerar_relacoes_normas.py
"""
from __future__ import annotations

import json
import re
from typing import Any, Iterator

from baixar_textos_legais import BASE, RAIZ, SAIDA, texto_puro

DESTINO = RAIZ / "data" / "relacoes_normas.json"
ANOTACAO = re.compile(r"(Reda[çc][ãa]o dada|Inclu[íi]d[oa]s?|Revogad[oa]s?|Acrescid[oa]s?)\s+pel[oa]\s+[^()\n]{0,40}$", re.I)
CONVERSAO = re.compile(r"Convertida na [^()\n]{0,20}$", re.I)
REGULAMENTA = re.compile(r"\bRegulamenta a [^()\n]{0,30}$")
REVOGA = re.compile(r"(Revogam-se|Ficam revogad[oa]s)[^.]{0,120}$", re.I)
TAMANHO_TRECHO = 240


def mencoes(texto: str, norma: dict[str, Any]) -> Iterator[re.Match[str]]:
    """Menções à norma pelo número, seguidas do ano (inteiro ou em data abreviada)."""
    numero = re.escape(norma["numero"]).replace(r"\.", r"\s?\.?\s?")
    ano = norma["data"][:4]
    sem_ano = r"|" if "-" in norma["numero"] else ""  # 2.228-1 é inconfundível
    padrao = rf"(?<![\d.]){numero}(?![\d-]|\.\d)(?=[^\n]{{0,28}}?{ano}(?!\d){sem_ano})"
    return re.finditer(padrao, texto)


def trecho(texto: str, m: re.Match[str]) -> str:
    """O parágrafo da menção, cortado em palavras inteiras em torno dela."""
    ini = texto.rfind("\n", 0, m.start()) + 1
    if ini and texto[ini:m.start()].lstrip().startswith("("):
        # a anotação ocupa um parágrafo próprio: inclui o dispositivo a que se refere
        ini = texto.rfind("\n", 0, ini - 1) + 1
    fim = texto.find("\n", m.end())
    fim = len(texto) if fim < 0 else fim
    a, b = max(ini, m.start() - TAMANHO_TRECHO // 2), min(fim, m.end() + TAMANHO_TRECHO // 2)
    if a > ini:
        a = texto.index(" ", a) + 1
    if b < fim:
        b = texto.rindex(" ", 0, b)
    corpo = re.sub(r"\s+", " ", texto[a:b]).strip()
    return ("… " if a > ini else "") + corpo + (" …" if b < fim else "")


def relacionar(de: dict[str, Any], para: dict[str, Any], textos: dict[str, str]) -> dict[str, Any] | None:
    """A relação da norma posterior `de` com a anterior `para`, se houver."""
    posterior, anterior = textos[de["id"]], textos[para["id"]]
    no_anterior = [(m, anterior[max(0, m.start() - 160):m.start()]) for m in mencoes(anterior, de)]
    no_posterior = [(m, posterior[max(0, m.start() - 160):m.start()]) for m in mencoes(posterior, para)]

    def monta(tipo: str, onde: str, m: re.Match[str]) -> dict[str, Any]:
        texto = anterior if onde == para["id"] else posterior
        return {"de": de["id"], "para": para["id"], "tipo": tipo, "trecho": trecho(texto, m), "trecho_em": onde}

    for m, antes in no_anterior:
        if CONVERSAO.search(antes):
            return monta("converte", para["id"], m)
    for m, antes in no_posterior:
        if REGULAMENTA.search(antes):
            return monta("regulamenta", de["id"], m)
    for m, antes in no_anterior:
        if ANOTACAO.search(antes):
            return monta("altera", para["id"], m)
    for m, antes in no_posterior:
        if REVOGA.search(antes):
            return monta("altera", de["id"], m)
    return monta("cita", de["id"], no_posterior[0][0]) if no_posterior else None


def gerar() -> list[dict[str, Any]]:
    normas = [n for n in json.loads(BASE.read_text(encoding="utf-8"))["normas"] if n.get("texto")]
    normas.sort(key=lambda n: (n["data"], n["id"]))
    textos = {n["id"]: texto_puro(json.loads((SAIDA / f"{n['id']}.json").read_text(encoding="utf-8"))["paragrafos"]) for n in normas}
    return [r for i, de in enumerate(normas) for para in normas[:i] if (r := relacionar(de, para, textos))]


if __name__ == "__main__":
    relacoes = gerar()
    DESTINO.write_text(json.dumps(relacoes, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(relacoes)} relações gravadas em {DESTINO.relative_to(RAIZ)}")

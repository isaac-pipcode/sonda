#!/usr/bin/env python3
"""Traz o texto das normas da aba Marcos legais das fontes oficiais.

Lê a lista de normas em `data/marcos_legais.json`, baixa cada página do Planalto
(ou, quando a norma não está lá, da Câmara dos Deputados) e grava o texto em
`web/public/normas/{id}.json`, no formato que a tela de leitura consome:

    {"id", "portal", "fonte", "obtido_em", "paragrafos": [["texto", {"r": "trecho riscado"}], …]}

O riscado da fonte (dispositivo revogado ou alterado) é preservado. Leis e atos
oficiais não são objeto de direito autoral (Lei 9.610/1998, art. 8º, IV).

  $ python3 baixar_textos_legais.py             # todas as normas
  $ python3 baixar_textos_legais.py lei-8685-1993   # só as indicadas

Uma norma só é marcada com `"texto": true` se a página trouxer o número dela.
Requer: requests, beautifulsoup4, lxml.
"""
from __future__ import annotations

import datetime as dt
import json
import pathlib
import re
import sys
import time
from typing import Any

RAIZ = pathlib.Path(__file__).resolve().parent
BASE = RAIZ / "data" / "marcos_legais.json"
SAIDA = RAIZ / "web" / "public" / "normas"
PORTAIS = ("planalto", "camara")
BLOCOS = ["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "tr", "blockquote", "center", "div"]
RISCADO = ["strike", "s", "del"]


def decodificar(conteudo: bytes) -> str:
    """UTF-8 quando válido; senão windows-1252, usual nas páginas antigas do Planalto."""
    try:
        return conteudo.decode("utf-8")
    except UnicodeDecodeError:
        return conteudo.decode("cp1252", errors="replace")


def _riscado(no: Any) -> bool:
    return any(
        p.name in RISCADO or "line-through" in (p.get("style") or "").replace(" ", "").lower()
        for p in no.parents if p.name
    )


def extrair(html: str, portal: str) -> list[list[Any]]:
    """Parágrafos do corpo da página; cada um é uma lista de trechos, riscados ou não."""
    from bs4 import BeautifulSoup, Comment, Doctype

    sopa = BeautifulSoup(html, "lxml")
    corpo = sopa.body or sopa
    if portal == "camara":
        corpo = sopa.select_one(".textoNorma") or sopa.select_one("#content") or corpo
        # o título da norma fica num h1 fora do bloco do texto
        titulo = corpo.find_previous("h1")
        if titulo:
            corpo.insert(0, titulo.extract())
    for lixo in corpo(["script", "style", "noscript", "nav", "form", "iframe"]):
        lixo.decompose()
    paragrafos: list[list[Any]] = []
    atual: list[tuple[str, bool]] = []
    bloco_atual = None

    def fechar() -> None:
        nonlocal atual
        trechos: list[tuple[str, bool]] = []
        for texto, risco in atual:
            if trechos and trechos[-1][1] == risco:
                trechos[-1] = (trechos[-1][0] + texto, risco)
            else:
                trechos.append((texto, risco))
        limpos = [(re.sub(r"\s+", " ", t), r) for t, r in trechos]
        if limpos:
            limpos[0] = (limpos[0][0].lstrip(), limpos[0][1])
            limpos[-1] = (limpos[-1][0].rstrip(), limpos[-1][1])
        saida = [{"r": t} if r and t.strip() else t for t, r in limpos if t]
        if any((t["r"] if isinstance(t, dict) else t).strip() for t in saida):
            paragrafos.append(saida)
        atual = []

    for no in corpo.descendants:
        if getattr(no, "name", None) == "br":
            # quebra dupla separa parágrafos; a simples é só diagramação da fonte
            prox = no.next_sibling
            while isinstance(prox, str) and not prox.strip():
                prox = prox.next_sibling
            if getattr(prox, "name", None) == "br" or portal == "camara":
                fechar()
            else:
                atual.append((" ", False))
        elif isinstance(no, str) and not isinstance(no, (Comment, Doctype)):
            bloco = no.find_parent(BLOCOS)
            if bloco is not bloco_atual:
                fechar()
                bloco_atual = bloco
            atual.append((str(no), _riscado(no)))
    fechar()
    return paragrafos


def texto_puro(paragrafos: list[list[Any]]) -> str:
    return "\n".join("".join(t if isinstance(t, str) else t["r"] for t in p) for p in paragrafos)


def confere(norma: dict[str, Any], paragrafos: list[list[Any]]) -> bool:
    """A página é mesmo a da norma: traz o número (com ou sem ponto) e o ano do ato."""
    texto = texto_puro(paragrafos)
    if len(texto) < 400 or norma["data"][:4] not in texto:
        return False
    numero = norma["numero"]
    if not numero[0].isdigit():
        return True
    return re.search(rf"(?<!\d){re.escape(numero).replace(chr(92) + '.', '[. ]?')}(?!\d)", texto[:4000]) is not None


def baixar(norma: dict[str, Any], sessao: Any) -> dict[str, Any]:
    """Baixa a norma do primeiro portal que responder com a página certa."""
    falhas = []
    for portal in PORTAIS:
        url = norma["fontes"].get(portal)
        if not url:
            continue
        try:
            r = sessao.get(url, timeout=60)
            r.raise_for_status()
        except Exception as e:  # rede ou HTTP: tenta o próximo portal
            falhas.append(f"{portal}: {type(e).__name__} {e}")
            continue
        paragrafos = extrair(decodificar(r.content), portal)
        if confere(norma, paragrafos):
            return {"id": norma["id"], "portal": portal, "fonte": url,
                    "obtido_em": dt.date.today().isoformat(), "paragrafos": paragrafos}
        falhas.append(f"{portal}: a página não corresponde à norma")
    raise ValueError("; ".join(falhas) or "sem endereço para baixar")


def main(ids: list[str]) -> int:
    import requests

    base = json.loads(BASE.read_text(encoding="utf-8"))
    sessao = requests.Session()
    sessao.headers["User-Agent"] = "Mozilla/5.0 (compatible; coleta-de-normas)"
    SAIDA.mkdir(parents=True, exist_ok=True)
    falhas = 0
    for norma in base["normas"]:
        if ids and norma["id"] not in ids:
            continue
        time.sleep(1)  # os portais param de responder a rajadas de pedidos
        try:
            doc = baixar(norma, sessao)
        except ValueError as e:
            falhas += 1
            print(f"FALHOU  {norma['id']}: {e}", file=sys.stderr)
            continue
        (SAIDA / f"{norma['id']}.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        norma["texto"] = True
        print(f"ok      {norma['id']}: {len(doc['paragrafos'])} parágrafos ({doc['portal']})")
    BASE.write_text(json.dumps(base, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return 1 if falhas else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

#!/usr/bin/env python3
"""Refaz a série de contratos do FSA (fato_contrato_serie) com o número do contrato.

Fonte: Dados Abertos ANCINE, "Projetos de investimento contratados no âmbito do FSA"
  https://dados.ancine.gov.br/dados-abertos/projetos-fsa.csv

Por que existe: a versão anterior do arquivo não trazia o número do contrato. O vínculo
contrato → obra dependia do título e deixava contratos sem obra (ex.: "Arábia", PR-01.948)
ou os ligava a obras homônimas de outra produtora. A versão de dezembro de 2026 traz
NUM_CONTRATO, a programadora/distribuidora, e vai até 2026.

O arquivo tem uma linha por contrato × chamada: um contrato com recursos de duas chamadas
ocupa duas linhas. Aqui:
  · fato_contrato_fsa_linha — todas as linhas do arquivo, sem descarte;
  · fato_contrato_serie     — uma linha por contrato (valores somados; a chamada é a de
                              maior valor; n_parcelas diz quantas linhas foram somadas).

Regra de vínculo com a obra (CPB), da mais à menos segura:
  num_contrato      1,00  nº do contrato na ponte da ANCINE (conj. 11). Se o contrato
                          leva a mais de um CPB, vale o de mesmo título ou o indicado na LAI;
  num_contrato_lai  1,00  nº do contrato na resposta da LAI, quando a produtora do CPB é a
                          do contrato (CNPJ, 8 primeiros dígitos);
  titulo_cnpj       0,95  mesmo título E mesma produtora, com um só CPB possível;
  titulo_sem_cnpj   0,60  mesmo título, produtora diferente: provável homônimo;
  ambiguo           0,60  mais de um CPB possível.
Só os vínculos com 0,95 ou mais entram nas análises (como antes).

O retorno ao FSA (LAI) passa a seguir o mesmo contrato: retorno e investimento caem sempre
na mesma obra (ver `realinhar_retorno`).

Uso:
  $ python3 importar_contratos_fsa.py                       # baixa os três CSV da ANCINE
  $ python3 importar_contratos_fsa.py --contratos A.csv --produtores B.csv --agentes C.csv
Depois: `sha256sum data/fsa.db > data/fsa.db.sha256` e publicar a nova release.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import io
import re
import sqlite3
import sys
import urllib.request
from collections import Counter, defaultdict
from typing import Optional

from atualizar_bilheteria import _data_iso, _reais, titulo_norm
from importar_retorno_lai import VW_RETORNO_OBRA, contrato_norm, parece

BASE = "https://dados.ancine.gov.br/dados-abertos/"
ARQUIVOS = {"contratos": "projetos-fsa.csv",
            "produtores": "produtores-de-obras-nao-publicitarias-brasileiras.csv",
            "agentes": "agentes-economicos-regulares.csv"}
CONFIANCA = {"num_contrato": 1.0, "num_contrato_lai": 1.0, "titulo_cnpj": 0.95,
             "titulo_sem_cnpj": 0.6, "ambiguo": 0.6}
# O id do contrato deriva do seu número, para o endereço da ficha não mudar a cada carga.
# O deslocamento evita que um endereço antigo (1 a 4473) abra outro contrato.
DESLOCAMENTO_ID = 1_000_000


# ───────────────────────── leitura ─────────────────────────

def digitos(v: object) -> str:
    return re.sub(r"\D", "", str(v or ""))


def cnpj(v: object) -> Optional[str]:
    """CNPJ com 14 dígitos, ou None ('00.000.000/0000-0-' é como a ANCINE marca ausência)."""
    d = digitos(v)[-14:]
    return d if len(d) == 14 and set(d) != {"0"} else None


def _texto(v: object) -> Optional[str]:
    s = " ".join(str(v or "").split())
    return None if s in ("", "-") else s


def _csv(texto: str) -> list[dict]:
    return list(csv.DictReader(io.StringIO(texto.lstrip("\ufeff")), delimiter=";"))


def ler_contratos(texto: str) -> list[dict]:
    """As linhas do arquivo (contrato × chamada), normalizadas."""
    out = []
    for r in _csv(texto):
        n = _texto(r["NUM_CONTRATO"])
        data = _data_iso(r["DATA_EXTRATO_CONTRATO_DOU"])
        out.append({
            "n_contrato": n, "n_contrato_norm": contrato_norm(n) or None,
            "titulo": _texto(r["TITULO_PROJETO"]) or "(sem título)", "chamada": _texto(r["CHAMADA_PUBLICA"]),
            "ano_edital": int(r["ANO_EDITAL"]) if r["ANO_EDITAL"].isdigit() else None,
            "cnpj_proponente": cnpj(r["CNPJ_PROPONENTE"]), "razao_proponente": _texto(r["RAZAO_SOCIAL_PROPONENTE"]),
            "cnpj_produtora": cnpj(r["CNPJ_PRODUTORA"]), "razao_produtora": _texto(r["RAZAO_SOCIAL_PRODUTORA"]),
            "cnpj_programadora": cnpj(r["CNPJ_PROGRAMADORA"]), "razao_programadora": _texto(r["RAZAO_SOCIAL_PROGRAMADORA"]),
            "data_dou": data, "contratado": _reais(r["VALOR_CONTRATO_DOU"]) or 0.0,
            "data_desembolso": _data_iso(r["DATA_PRIMEIRO_DESEMBOLSO"]), "liberado": _reais(r["VALOR_TOTAL_LIBERADO"]) or 0.0,
        })
    return out


def agrupar(linhas: list[dict]) -> list[dict]:
    """Uma linha por contrato: soma os valores; os demais campos vêm da linha de maior valor.
    Linha sem número de contrato fica sozinha."""
    grupos: dict[object, list[dict]] = {}
    for i, r in enumerate(linhas):
        grupos.setdefault(r["n_contrato"] or ("sem número", i), []).append(r)
    out = []
    for rs in grupos.values():
        p = max(rs, key=lambda r: r["contratado"])
        out.append({**p, "contratado": round(sum(r["contratado"] for r in rs), 2),
                    "liberado": round(sum(r["liberado"] for r in rs), 2), "n_parcelas": len(rs)})
    return out


def ler_produtores(texto: str) -> tuple[dict[str, set[str]], dict[str, set[str]]]:
    """(CPB → raízes de CNPJ das produtoras, título normalizado → CPBs), do cadastro de CPB."""
    raizes: dict[str, set[str]] = defaultdict(set)
    titulos: dict[str, set[str]] = defaultdict(set)
    for r in _csv(texto):
        cpb = (r["CPB"] or "").strip()
        if not cpb:
            continue
        titulos[titulo_norm(r["TITULO_ORIGINAL"])].add(cpb)
        c = cnpj(r["CNPJ_PRODUTOR"])
        if c:
            raizes[cpb].add(c[:8])
    return raizes, titulos


# ───────────────────────── vínculo contrato → obra ─────────────────────────

# (nº do contrato, CPB) que casam por título e produtora, mas o CPB é de um curta homônimo
# da mesma produtora, com duração incompatível com o projeto (cadastro de CRT da ANCINE).
VINCULOS_RECUSADOS = frozenset({
    ("DG-01.537", "B1201632600000"),   # Joelma: curta de 20 min
    ("PR-04.948", "B2200347800000"),   # Infantaria: curta de 24 min
    ("PR-05.042", "B2200037500000"),   # Meus Santos Saúdam Teus Santos: curta de 14 min
    ("PR-05.714", "B2200347800000"),   # Infantaria: curta de 24 min
})


def ligar(contratos: list[dict], ponte: dict[str, list[tuple[str, str]]], lai: dict[str, tuple[Optional[str], float]],
          raizes: dict[str, set[str]], titulos: dict[str, set[str]]) -> Counter:
    """Preenche cpb, cpb_metodo e cpb_score de cada contrato, pela regra do cabeçalho."""
    conta: Counter = Counter()
    for c in contratos:
        n = c["n_contrato_norm"]
        suas = {x[:8] for x in (c["cnpj_produtora"], c["cnpj_proponente"]) if x}
        mesma = lambda cpb: bool(raizes.get(cpb, set()) & suas)  # noqa: E731,B023
        pela_ponte = {cpb: t for cpb, t in ponte.get(n, [])} if n else {}
        cpb_lai, conf_lai = lai.get(n, (None, 0.0)) if n else (None, 0.0)
        por_titulo = titulos.get(titulo_norm(c["titulo"]), set())
        com_cnpj = sorted(x for x in por_titulo if mesma(x))
        cpb = metodo = None
        if len(pela_ponte) > 1:
            iguais = [x for x, t in pela_ponte.items() if titulo_norm(t) == titulo_norm(c["titulo"])] \
                or [x for x, t in pela_ponte.items() if parece(t, c["titulo"])]
            if len(iguais) != 1 and cpb_lai in pela_ponte and conf_lai >= 1.0:      # a LAI desempata
                iguais = [cpb_lai]
            cpb, metodo = (iguais[0], "num_contrato") if len(iguais) == 1 else (sorted(pela_ponte)[0], "ambiguo")
        elif pela_ponte:
            cpb, metodo = next(iter(pela_ponte)), "num_contrato"
        elif cpb_lai and mesma(cpb_lai):
            cpb, metodo = cpb_lai, "num_contrato_lai"
        elif len(com_cnpj) == 1:
            cpb, metodo = com_cnpj[0], "titulo_cnpj"
        elif com_cnpj:
            cpb, metodo = com_cnpj[0], "ambiguo"
        elif len(por_titulo) == 1:
            cpb, metodo = next(iter(por_titulo)), "titulo_sem_cnpj"
        if (c.get("n_contrato"), cpb) in VINCULOS_RECUSADOS:
            cpb = metodo = None
        c.update(cpb=cpb, cpb_metodo=metodo, cpb_score=CONFIANCA.get(metodo, 0.0))
        conta[metodo or "sem obra"] += 1
    return conta


# ───────────────────────── gravação ─────────────────────────

DDL_LINHA = """CREATE TABLE fato_contrato_fsa_linha (
    n_contrato TEXT, titulo_projeto TEXT, chamada_publica TEXT, ano_edital INTEGER, cnpj_proponente TEXT,
    razao_proponente TEXT, cnpj_produtora TEXT, razao_produtora TEXT, cnpj_programadora TEXT, razao_programadora TEXT,
    data_dou TEXT, valor_contratado REAL, data_primeiro_desembolso TEXT, valor_liberado REAL, fonte TEXT)"""

VW_RETORNO_CONTRATO = """CREATE VIEW vw_retorno_contrato AS
SELECT s.contrato_serie_id, s.n_contrato, s.titulo_projeto, s.chamada_publica, s.ano_contrato, s.razao_proponente,
       s.uf_proponente, s.cpb, s.cpb_score, s.valor_contratado, s.valor_liberado, r.retorno, r.data_exibicao,
       CASE WHEN s.valor_liberado > 0 THEN r.retorno / s.valor_liberado END AS taxa_retorno
FROM fato_retorno_fsa_contrato r JOIN fato_contrato_serie s ON s.n_contrato = r.n_contrato"""


def _sedes(con: sqlite3.Connection, texto_agentes: str) -> dict[str, tuple]:
    """CNPJ → (UF, município, nível). Vale a sede já usada pela série; depois o cadastro OCA;
    por último o de agentes regulares, que só completa os CNPJs que faltavam."""
    s: dict[str, tuple] = {}
    for r in _csv(texto_agentes):
        c = cnpj(r["CNPJ"])
        if c and r["UF"]:
            s[c] = (r["UF"], _texto(r["MUNICIPIO"]), None)
    for c, uf, mun, nivel in con.execute("SELECT cnpj, uf, municipio, nivel FROM dim_produtora_oca WHERE uf IS NOT NULL"):
        s[c] = (uf, mun, nivel)
    for c, uf, mun, nivel in con.execute(
            "SELECT cnpj_proponente, uf_proponente, municipio_proponente, nivel_proponente FROM fato_contrato_serie "
            "WHERE uf_proponente IS NOT NULL AND cnpj_proponente IS NOT NULL"):
        s[c] = (uf, mun or s.get(c, (None, None))[1], nivel or s.get(c, (None, None, None))[2])
    return s


def realinhar_retorno(con: sqlite3.Connection, raizes: dict[str, set[str]]) -> Counter:
    """O retorno (LAI) segue a obra do seu contrato. Sem obra segura no contrato, fica o CPB da
    planilha, com confiança 0,5 se a produtora desse CPB não for a do contrato."""
    conta: Counter = Counter()
    contratos = {r[0]: r[1:] for r in con.execute(
        "SELECT n_contrato, cpb, cpb_score, cnpj_produtora, cnpj_proponente FROM fato_contrato_serie WHERE n_contrato IS NOT NULL")}
    for rid, n, atual in con.execute("SELECT rowid, n_contrato, cpb_resolvido FROM fato_retorno_fsa_contrato").fetchall():
        c = contratos.get(n)
        if c and c[0] and c[1] >= 0.95:
            con.execute("UPDATE fato_retorno_fsa_contrato SET cpb_resolvido = ?, metodo_vinculo = 'contrato_serie', confianca = ? "
                        "WHERE rowid = ?", (c[0], c[1], rid))
            conta["segue o contrato" if c[0] == atual else "segue o contrato (obra corrigida)"] += 1
        elif c and atual and not raizes.get(atual, set()) & {x[:8] for x in c[2:] if x}:
            con.execute("UPDATE fato_retorno_fsa_contrato SET metodo_vinculo = 'lai_cpb_produtora_difere', confianca = 0.5 "
                        "WHERE rowid = ?", (rid,))
            conta["CPB da planilha é de outra produtora"] += 1
        else:
            conta["mantido"] += 1
    return conta


def aplicar(con: sqlite3.Connection, textos: dict[str, str], rotulos: dict[str, str]) -> dict:
    """Reescreve fato_contrato_serie e o que depende dela, numa transação."""
    linhas = ler_contratos(textos["contratos"])
    contratos = agrupar(linhas)
    raizes, titulos = ler_produtores(textos["produtores"])
    ponte: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for n, cpb, t in con.execute("SELECT n_contrato_norm, cpb, titulo_obra_fonte FROM ponte_contrato_cpb"):
        ponte[str(n).lstrip("0")].append((cpb, t))
    lai = {r[0]: (r[1], r[2] or 0.0) for r in con.execute(
        "SELECT n_contrato_norm, cpb_resolvido, confianca FROM fato_retorno_fsa_contrato")}
    vinculos = ligar(contratos, ponte, lai, raizes, titulos)
    sedes = _sedes(con, textos["agentes"])
    fonte = f"Dados Abertos ANCINE — {rotulos['contratos']}"

    with con:
        con.execute("DROP TABLE IF EXISTS fato_contrato_fsa_linha")
        con.execute(DDL_LINHA)
        con.executemany(f"INSERT INTO fato_contrato_fsa_linha VALUES ({','.join('?' * 15)})", [
            (r["n_contrato"], r["titulo"], r["chamada"], r["ano_edital"], r["cnpj_proponente"], r["razao_proponente"],
             r["cnpj_produtora"], r["razao_produtora"], r["cnpj_programadora"], r["razao_programadora"], r["data_dou"],
             r["contratado"], r["data_desembolso"], r["liberado"], fonte) for r in linhas])

        colunas = {r[1] for r in con.execute("PRAGMA table_info(fato_contrato_serie)")}
        for nova in ("n_contrato", "cnpj_programadora", "razao_programadora", "data_primeiro_desembolso"):
            if nova not in colunas:
                con.execute(f"ALTER TABLE fato_contrato_serie ADD COLUMN {nova} TEXT")
        con.execute("DELETE FROM fato_contrato_serie")
        usados: set[int] = set()
        for c in contratos:
            i = DESLOCAMENTO_ID + int(c["n_contrato_norm"] or 0)
            while i in usados:          # sufixo ("PR-03.449-A") ou contrato sem número
                i += 500_000_000
            usados.add(i)
            uf, mun, nivel = sedes.get(c["cnpj_proponente"], (None, None, None))
            con.execute(
                "INSERT INTO fato_contrato_serie (contrato_serie_id, titulo_projeto, titulo_norm, chamada_publica, ano_edital, "
                "cnpj_proponente, razao_proponente, cnpj_produtora, razao_produtora, uf_proponente, data_dou, ano_contrato, "
                "valor_contratado, valor_liberado, n_parcelas, cpb, cpb_metodo, cpb_score, municipio_proponente, nivel_proponente, "
                f"n_contrato, cnpj_programadora, razao_programadora, data_primeiro_desembolso) VALUES ({','.join('?' * 24)})",
                (i, c["titulo"], titulo_norm(c["titulo"]), c["chamada"], c["ano_edital"], c["cnpj_proponente"],
                 c["razao_proponente"], c["cnpj_produtora"], c["razao_produtora"], uf, c["data_dou"],
                 int(c["data_dou"][:4]) if c["data_dou"] else None, c["contratado"], c["liberado"], c["n_parcelas"],
                 c["cpb"], c["cpb_metodo"], c["cpb_score"], mun, nivel, c["n_contrato"], c["cnpj_programadora"],
                 c["razao_programadora"], c["data_desembolso"]))
        con.execute("CREATE INDEX IF NOT EXISTS ix_contrato_serie_numero ON fato_contrato_serie(n_contrato)")

        retorno = realinhar_retorno(con, raizes)
        con.execute("DROP VIEW IF EXISTS vw_retorno_contrato")
        con.execute(VW_RETORNO_CONTRATO)
        con.execute("DROP VIEW IF EXISTS vw_retorno_obra")
        con.execute(VW_RETORNO_OBRA)
        _metadados(con, fonte, rotulos, contratos)
    return {"linhas": len(linhas), "contratos": len(contratos),
            "contratado": round(sum(c["contratado"] for c in contratos), 2),
            "liberado": round(sum(c["liberado"] for c in contratos), 2),
            "com_uf": sum(1 for c in contratos if c["cnpj_proponente"] in sedes),
            "vinculos": dict(vinculos), "retorno": dict(retorno)}


def _metadados(con: sqlite3.Connection, fonte: str, rotulos: dict[str, str], contratos: list[dict]) -> None:
    anos = [c["data_dou"][:4] for c in contratos if c["data_dou"]]
    con.execute("DELETE FROM meta_tabela WHERE tabela IN ('fato_contrato_serie', 'fato_contrato_fsa_linha', 'vw_retorno_contrato')")
    con.executemany("INSERT INTO meta_tabela (tabela, descricao, fonte, cobertura) VALUES (?,?,?,?)", [
        ("fato_contrato_serie", "Contratos de investimento do FSA, uma linha por contrato, com o número do contrato.",
         f"{fonte}; vínculo à obra pela ponte (conj. 11), pela LAI e por {rotulos['produtores']}; "
         f"sede completada por {rotulos['agentes']}",
         f"{min(anos)}–{max(anos)}, granularidade: contrato"),
        ("fato_contrato_fsa_linha", "Todas as linhas do arquivo de contratos do FSA, uma por contrato × chamada, sem descarte.",
         fonte, f"{min(anos)}–{max(anos)}, granularidade: contrato × chamada"),
        ("vw_retorno_contrato", "Retorno ao FSA e valor liberado do mesmo contrato, ligados pelo número do contrato.",
         "fato_retorno_fsa_contrato (LAI 01481.000708/2026-13) + fato_contrato_serie", "granularidade: contrato com retorno informado"),
    ])
    trocar = [
        ("fato_contrato_serie", "cpb_metodo",
         "Como o contrato foi ligado ao CPB: 'num_contrato' (ponte da ANCINE, conj. 11), 'num_contrato_lai' (resposta da LAI, com a "
         "mesma produtora), 'titulo_cnpj' (mesmo título e mesma produtora), 'titulo_sem_cnpj' (mesmo título, outra produtora), "
         "'ambiguo' (mais de um CPB possível).",
         "'titulo_sem_cnpj' e 'ambiguo' (0,60) ficam fora das análises: quase todos os casos conferidos são obras homônimas."),
        ("fato_contrato_serie", "cpb_score",
         "Confiança do vínculo: 1,00 pelo número do contrato; 0,95 por título e produtora; 0,60 sem confirmação.",
         "As análises usam 0,95 ou mais. Nos contratos em que as duas vias existem, título e produtora levam à mesma obra que o "
         "número em 99% dos casos."),
        ("fato_contrato_serie", "chamada_publica", "Chamada pública do contrato.",
         "Em 37 contratos com recursos de mais de uma chamada, aparece só a de maior valor; o detalhe está em fato_contrato_fsa_linha."),
        ("fato_contrato_serie", "n_contrato", "Nº do contrato no FSA (PR, DG ou o formato antigo 02.AA.NNNN.00).",
         "Um contrato do arquivo oficial vem sem número."),
        ("fato_contrato_serie", "razao_programadora", "Programadora (TV) ou distribuidora (cinema) informada no contrato.",
         "Vazio em cerca de um terço dos contratos: o arquivo oficial não informa."),
        ("fato_contrato_serie", "uf_proponente", "UF da sede da produtora proponente.",
         "É a sede atual da empresa, não o local de filmagem. Cerca de 5% dos contratos ficam sem UF."),
        ("vw_retorno_contrato", "taxa_retorno", "Retorno ao FSA (2016–2025) ÷ valor liberado no mesmo contrato.",
         "Só constam contratos com retorno positivo; contrato ausente = 'não consta', não zero comprovado."),
        ("fato_retorno_fsa_contrato", "cpb_resolvido",
         "Obra à qual o retorno é atribuído: a do contrato em fato_contrato_serie.",
         "metodo_vinculo diz como: 'contrato_serie' segue o contrato; os demais usam o CPB da planilha, e com confiança 0,5 a "
         "produtora desse CPB não é a do contrato."),
    ]
    con.executemany("DELETE FROM meta_coluna WHERE tabela = ? AND coluna = ?", [t[:2] for t in trocar])
    con.executemany("INSERT INTO meta_coluna (tabela, coluna, descricao, ressalva) VALUES (?,?,?,?)", trocar)
    con.execute("UPDATE meta_coluna SET ressalva = 'Inclui só o investimento de contratos ligados à obra: se houver outro contrato "
                "ainda sem obra, a taxa de retorno fica superestimada. A leitura principal exclui as obras marcadas.' "
                "WHERE tabela = 'vw_retorno_obra' AND coluna = 'investimento_incompleto'")


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    for k, nome in ARQUIVOS.items():
        ap.add_argument(f"--{k}", help=f"{nome} já baixado (padrão: baixar da ANCINE)")
    ap.add_argument("--db", default="data/fsa.db")
    a = ap.parse_args(argv)
    textos, rotulos = {}, {}
    for k, nome in ARQUIVOS.items():
        caminho, quando = getattr(a, k), dt.date.today().isoformat()
        if caminho:
            with open(caminho, "rb") as f:
                bruto = f.read()
        else:
            with urllib.request.urlopen(BASE + nome, timeout=120) as r:  # noqa: S310 (URL fixa https)
                bruto, lm = r.read(), r.headers.get("Last-Modified")
            if lm:
                quando = dt.datetime.strptime(lm, "%a, %d %b %Y %H:%M:%S %Z").date().isoformat()
        textos[k] = bruto.decode("utf-8-sig")
        rotulos[k] = f"{nome} · sha256 {hashlib.sha256(bruto).hexdigest()[:16]} · {quando}"
    con = sqlite3.connect(a.db)
    try:
        res = aplicar(con, textos, rotulos)
        con.execute("VACUUM")
    finally:
        con.close()
    print(f"[contratos FSA] {rotulos['contratos']}")
    for k, v in res.items():
        print(f"  {k}: {v}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

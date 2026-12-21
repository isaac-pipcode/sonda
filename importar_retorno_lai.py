#!/usr/bin/env python3
"""Insere na fsa.db o retorno ao FSA por contrato, obtido por pedido de LAI.

Fonte: resposta da ANCINE ao pedido de acesso à informação nº 01481.000708/2026-13
(planilha "Resposta LAI retorno FSA", aba RET_ACUMULADO). Uma linha por contrato de
investimento do FSA: nº do contrato, CPB, título, tipo, formato, destinação inicial,
data da primeira exibição e "valor do retorno do FSA de 01/01/2016 a 31/12/2025".

O que a nota da ANCINE diz, e que fica gravado em meta_tabela/meta_coluna:
  · o pedido pedia o retorno "até 31 dez 20…"; a ANCINE adotou 31/12/2025;
  · a janela é 01/01/2016–31/12/2025: retornos anteriores a 2016 não estão aqui;
  · os demais campos do pedido (público, renda, SALIC, valores desembolsados,
    sessões) não foram cruzados pela ANCINE: vêm de outras tabelas da fsa.db.

O que se observa na planilha (e também fica registrado):
  · só há contratos com retorno positivo; um contrato ausente NÃO é retorno zero
    comprovado — é "não consta";
  · o retorno não é só bilheteria de sala: em 105 obras supera a renda bruta em
    salas (licenciamento, TV, VoD entram no retorno).

Cria:
  fato_retorno_fsa_contrato — as linhas da planilha, sem descarte;
  vw_retorno_obra           — uma linha por obra (CPB): retorno somado, investimento
                              do FSA (vínculo ≥ 0,95), público, renda e razões.

Uso:
  $ python3 importar_retorno_lai.py ARQUIVO.ods [--db data/fsa.db]
Depois: `sha256sum data/fsa.db > data/fsa.db.sha256` e publicar a nova release.
O .ods não entra no git (regra do projeto): fica nos arquivos do projeto.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import io
import pathlib
import re
import sqlite3
import sys
import zipfile
from typing import Iterable, Optional
from xml.etree import ElementTree as ET

PROTOCOLO = "LAI 01481.000708/2026-13"
JANELA = ("2016-01-01", "2025-12-31")
_NS = {
    "table": "urn:oasis:names:tc:opendocument:xmlns:table:1.0",
    "office": "urn:oasis:names:tc:opendocument:xmlns:office:1.0",
    "text": "urn:oasis:names:tc:opendocument:xmlns:text:1.0",
}
_T = "{%s}" % _NS["table"]
_O = "{%s}" % _NS["office"]


# ───────────────────────── leitura (ODS sem dependências) ─────────────────────────

def ler_ods(caminho: pathlib.Path, aba: Optional[str] = None) -> list[list[object]]:
    """Linhas de uma aba de planilha ODS, com números como float e datas como texto ISO.
    Lê o content.xml direto (zip + XML): não exige odfpy nem LibreOffice."""
    with zipfile.ZipFile(caminho) as z:
        raiz = ET.fromstring(z.read("content.xml"))
    tabelas = raiz.findall(".//table:table", _NS)
    tab = next((t for t in tabelas if aba is None or t.get(_T + "name") == aba), None)
    if tab is None:
        raise ValueError(f"aba {aba!r} não encontrada em {caminho}")
    linhas: list[list[object]] = []
    for tr in tab.findall("table:table-row", _NS):
        rep_l = int(tr.get(_T + "number-rows-repeated", "1"))
        celulas: list[object] = []
        for tc in tr:
            if tc.tag not in (_T + "table-cell", _T + "covered-table-cell"):
                continue
            rep = int(tc.get(_T + "number-columns-repeated", "1"))
            tipo = tc.get(_O + "value-type")
            if tipo in ("float", "currency", "percentage"):
                v: object = float(tc.get(_O + "value"))
            elif tipo == "date":
                v = tc.get(_O + "date-value")
            else:
                v = "\n".join("".join(p.itertext()) for p in tc.findall("text:p", _NS)) or None
            celulas.extend([v] * min(rep, 64))      # repetições enormes = colunas vazias no fim
        while celulas and celulas[-1] is None:
            celulas.pop()
        if celulas:
            linhas.extend([celulas] * min(rep_l, 10_000))
    return linhas


def ler_arquivo(caminho: pathlib.Path) -> list[list[object]]:
    """ODS (formato da resposta) ou CSV com as mesmas colunas, separado por ';'."""
    if caminho.suffix.lower() == ".ods":
        return ler_ods(caminho, "RET_ACUMULADO")
    texto = caminho.read_text(encoding="utf-8-sig")
    return [list(r) for r in csv.reader(io.StringIO(texto), delimiter=";")]


# ───────────────────────── normalização ─────────────────────────

def _num(v: object) -> Optional[float]:
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v or "").replace("R$", "").strip()
    if not s:
        return None
    if "," in s:                                   # 1.234,56 → 1234.56
        s = s.replace(".", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def _data(v: object) -> Optional[str]:
    s = str(v or "").strip()
    if re.match(r"^\d{4}-\d{2}-\d{2}", s):
        return s[:10]
    try:
        return dt.datetime.strptime(s, "%d/%m/%Y").date().isoformat()
    except ValueError:
        return None


def contrato_norm(n: object) -> str:
    """'PR-02.575' → '2575': só dígitos, sem zeros à esquerda (como ponte_contrato_cpb)."""
    return re.sub(r"\D", "", str(n or "")).lstrip("0")


def normalizar(linhas: Iterable[list[object]]) -> list[dict]:
    """Linhas de dados (a partir do cabeçalho 'Nº CONTRATO'), uma por contrato."""
    it = iter(linhas)
    for cab in it:
        if cab and str(cab[0] or "").strip().upper().startswith("Nº CONTRATO"):
            break
    else:
        raise ValueError("cabeçalho 'Nº CONTRATO' não encontrado")
    out = []
    for r in it:
        r = list(r) + [None] * 8
        if not r[0] or not r[1]:
            continue
        out.append({
            "n_contrato": str(r[0]).strip(), "n_contrato_norm": contrato_norm(r[0]), "cpb": str(r[1]).strip(),
            "titulo": (str(r[2]).strip() if r[2] else None), "tipo_obra": r[3], "formato": r[4], "destinacao": r[5],
            "data_exibicao": _data(r[6]), "retorno": _num(r[7]),
        })
    return out


# ───────────────────────── vínculo contrato → obra ─────────────────────────

# Na planilha, alguns CPBs servem de "coringa": o mesmo CPB aparece em contratos de
# projetos sem relação entre si (ex.: B2200143600000 em 20 títulos distintos). A partir
# de quantos títulos distintos um CPB é tratado como coringa:
LIMIAR_CORINGA = 3
CONFIANCA = {
    "lai_titulo_confere": 1.0,       # CPB da planilha e título batem com a bilheteria
    "ponte_contrato": 1.0,           # nº do contrato leva (conj. 11) a outro CPB, cujo título bate
    "lai_cpb_titulo_difere": 0.8,    # CPB da planilha, título diferente (provável troca de título)
    "lai_cpb_sem_bilheteria": 0.8,   # CPB da planilha, obra sem bilheteria em salas na fsa.db
    "sem_obra_confiavel": 0.0,       # CPB coringa e nenhuma outra pista: fica sem obra
}


def _tn(t: object) -> str:
    from atualizar_bilheteria import titulo_norm
    return titulo_norm(str(t or ""))


def parece(a: object, b: object) -> bool:
    """Títulos equivalentes: iguais, um contido no outro, ou ≥ 50% das palavras em comum."""
    a, b = _tn(a), _tn(b)
    if not a or not b:
        return False
    if a == b or a in b or b in a:
        return True
    A, B = set(a.split()), set(b.split())
    return len(A & B) / len(A | B) >= 0.5


def resolver_obras(con: sqlite3.Connection, linhas: list[dict]) -> dict[str, int]:
    """Preenche `cpb_resolvido`, `metodo_vinculo` e `confianca` de cada linha.
    Usa o título da bilheteria (fato_bilheteria) e a ponte nº contrato → CPB (conj. 11)."""
    bil = dict(con.execute("SELECT cpb, titulo FROM fato_bilheteria"))
    ponte: dict[str, list[tuple[str, str]]] = {}
    for n, cpb, t in con.execute("SELECT n_contrato_norm, cpb, titulo_obra_fonte FROM ponte_contrato_cpb"):
        ponte.setdefault(str(n or "").lstrip("0"), []).append((cpb, t))
    titulos: dict[str, set[str]] = {}
    for r in linhas:
        titulos.setdefault(r["cpb"], set()).add(_tn(r["titulo"]))
    coringas = {k for k, v in titulos.items() if len(v) >= LIMIAR_CORINGA}
    contagem: dict[str, int] = {}
    for r in linhas:
        cpb, t = r["cpb"], r["titulo"]
        pela_ponte = [p for p, pt in ponte.get(r["n_contrato_norm"], []) if parece(t, bil.get(p) or pt)]
        if cpb in bil and parece(t, bil[cpb]):
            m, alvo = "lai_titulo_confere", cpb
        elif pela_ponte:
            m, alvo = "ponte_contrato", pela_ponte[0]
        elif cpb not in coringas:
            m, alvo = ("lai_cpb_titulo_difere" if cpb in bil else "lai_cpb_sem_bilheteria"), cpb
        else:
            m, alvo = "sem_obra_confiavel", None
        r.update(cpb_resolvido=alvo, metodo_vinculo=m, confianca=CONFIANCA[m], cpb_coringa=int(cpb in coringas))
        contagem[m] = contagem.get(m, 0) + 1
    return contagem


# ───────────────────────── gravação ─────────────────────────

VW_RETORNO_OBRA = """
CREATE VIEW vw_retorno_obra AS
WITH ret AS (
    SELECT cpb_resolvido AS cpb, MIN(titulo) AS titulo, COUNT(*) AS n_contratos_retorno, SUM(retorno) AS retorno_fsa,
           MIN(confianca) AS confianca_min, MIN(data_exibicao) AS data_exibicao, MIN(tipo_obra) AS tipo_obra_lai,
           MAX(destinacao) AS destinacao
    FROM fato_retorno_fsa_contrato WHERE cpb_resolvido IS NOT NULL GROUP BY cpb_resolvido),
inv AS (
    SELECT cpb, COUNT(*) AS n_contratos_fsa, SUM(valor_contratado) AS fsa_contratado, SUM(valor_liberado) AS fsa_liberado,
           MIN(ano_contrato) AS ano_primeiro_contrato, MAX(uf_proponente) AS uf_proponente, MAX(razao_proponente) AS proponente
    FROM fato_contrato_serie WHERE cpb IS NOT NULL AND cpb_score >= 0.95 GROUP BY cpb)
SELECT ret.cpb, COALESCE(b.titulo, ret.titulo) AS obra, b.ano_lancamento, COALESCE(b.tipo_obra, ret.tipo_obra_lai) AS tipo_obra,
       ret.data_exibicao, ret.destinacao, ret.n_contratos_retorno, ret.retorno_fsa, ret.confianca_min,
       inv.n_contratos_fsa, inv.fsa_contratado, inv.fsa_liberado, inv.uf_proponente, inv.proponente,
       b.publico, b.renda, b.distribuidora,
       CASE WHEN inv.fsa_liberado > 0 THEN ret.retorno_fsa / inv.fsa_liberado END AS taxa_retorno,
       CASE WHEN b.publico > 0 THEN ret.retorno_fsa / b.publico END AS retorno_por_espectador,
       CASE WHEN b.renda > 0 THEN ret.retorno_fsa / b.renda END AS retorno_sobre_renda,
       -- a planilha traz mais contratos com retorno do que a série liga à obra: parte do
       -- investimento provavelmente não está ligada e a taxa sai inflada
       CASE WHEN inv.n_contratos_fsa > 0 AND ret.n_contratos_retorno > inv.n_contratos_fsa THEN 1 ELSE 0 END AS investimento_incompleto
FROM ret
LEFT JOIN inv ON inv.cpb = ret.cpb
LEFT JOIN fato_bilheteria b ON b.cpb = ret.cpb
"""


def aplicar(con: sqlite3.Connection, linhas: list[dict], rotulo_fonte: str) -> dict:
    """Recria fato_retorno_fsa_contrato e vw_retorno_obra, numa transação, com metadados."""
    vinculos = resolver_obras(con, linhas)
    with con:
        con.execute("DROP VIEW IF EXISTS vw_retorno_obra")
        con.execute("DROP TABLE IF EXISTS fato_retorno_fsa_contrato")
        con.execute("""CREATE TABLE fato_retorno_fsa_contrato (
            n_contrato TEXT NOT NULL, n_contrato_norm TEXT, cpb TEXT NOT NULL, titulo TEXT, tipo_obra TEXT,
            formato TEXT, destinacao TEXT, data_exibicao TEXT, retorno REAL, janela_de TEXT, janela_ate TEXT,
            cpb_resolvido TEXT, metodo_vinculo TEXT, confianca REAL, cpb_coringa INTEGER, fonte TEXT)""")
        con.executemany("INSERT INTO fato_retorno_fsa_contrato VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", [
            (r["n_contrato"], r["n_contrato_norm"], r["cpb"], r["titulo"], r["tipo_obra"], r["formato"], r["destinacao"],
             r["data_exibicao"], r["retorno"], JANELA[0], JANELA[1], r["cpb_resolvido"], r["metodo_vinculo"],
             r["confianca"], r["cpb_coringa"], rotulo_fonte) for r in linhas])
        con.execute("CREATE INDEX ix_retorno_cpb ON fato_retorno_fsa_contrato(cpb_resolvido)")
        con.execute(VW_RETORNO_OBRA)

        con.execute("DELETE FROM meta_tabela WHERE tabela IN ('fato_retorno_fsa_contrato', 'vw_retorno_obra')")
        con.executemany("INSERT INTO meta_tabela (tabela, descricao, fonte, cobertura) VALUES (?,?,?,?)", [
            ("fato_retorno_fsa_contrato",
             "Retorno ao FSA por contrato de investimento, de 01/01/2016 a 31/12/2025, informado pela ANCINE por LAI. "
             "Só constam contratos com retorno positivo na janela.",
             f"ANCINE, resposta ao pedido {PROTOCOLO} — {rotulo_fonte}",
             "granularidade: contrato; longas-metragens; obras exibidas a partir de 2016"),
            ("vw_retorno_obra",
             "Uma linha por obra (CPB) com retorno informado: retorno somado, investimento do FSA (vínculo ≥ 0,95), "
             "público, renda e as razões retorno ÷ liberado, retorno ÷ espectador e retorno ÷ renda.",
             f"fato_retorno_fsa_contrato ({PROTOCOLO}) + fato_contrato_serie + fato_bilheteria",
             "granularidade: obra (CPB)"),
        ])
        con.execute("DELETE FROM meta_coluna WHERE tabela IN ('fato_retorno_fsa_contrato', 'vw_retorno_obra')")
        con.executemany("INSERT INTO meta_coluna (tabela, coluna, descricao, ressalva) VALUES (?,?,?,?)", [
            ("fato_retorno_fsa_contrato", "retorno",
             "Valor do retorno ao FSA do contrato, de 01/01/2016 a 31/12/2025 (R$ correntes).",
             "Janela fixa: retornos anteriores a 2016 não entram. Contrato ausente da planilha = 'não consta', não zero "
             "comprovado. O pedido pedia 'até 31 dez 20…'; a ANCINE adotou 31/12/2025."),
            ("fato_retorno_fsa_contrato", "cpb",
             "CPB como veio na planilha da ANCINE.",
             "Há CPBs 'coringa', repetidos em projetos sem relação (ex.: B2200143600000 em 20 títulos). Use cpb_resolvido."),
            ("fato_retorno_fsa_contrato", "cpb_resolvido",
             "Obra à qual o retorno é atribuído, conferida pelo título da bilheteria e pela ponte nº contrato → CPB.",
             "metodo_vinculo diz como; confianca 1,0 = título confere; 0,8 = CPB da planilha com título diferente; "
             "nulo = CPB coringa sem outra pista (o retorno fica fora das visões por obra)."),
            ("fato_retorno_fsa_contrato", "n_contrato",
             "Nº do contrato de investimento no FSA (prefixos PR e DG).",
             "Chave para ponte_contrato_cpb pelos dígitos (n_contrato_norm)."),
            ("vw_retorno_obra", "taxa_retorno",
             "Retorno ao FSA ÷ FSA liberado na obra (todas as linhas do FSA com vínculo ≥ 0,95).",
             "Não é taxa de reembolso por contrato: soma contratos de produção, comercialização e suporte automático. "
             "Obras recentes tiveram menos tempo para retornar; compare dentro do mesmo ano de lançamento."),
            ("vw_retorno_obra", "retorno_sobre_renda",
             "Retorno ao FSA ÷ renda bruta em salas.",
             "O retorno inclui receitas fora das salas (licenciamento, TV, VoD): pode passar de 1."),
            ("vw_retorno_obra", "investimento_incompleto",
             "1 quando a obra tem investimento ligado, mas a planilha da LAI traz mais contratos com retorno do que os contratos FSA ligados a ela.",
             "A série de contratos não tem número de contrato: parte do investimento pode não estar ligada, "
             "e a taxa de retorno fica inflada. A leitura principal da hipótese exclui essas obras."),
        ])
    n_obras = con.execute("SELECT COUNT(*) FROM vw_retorno_obra").fetchone()[0]
    com_inv = con.execute("SELECT COUNT(*) FROM vw_retorno_obra WHERE fsa_liberado > 0").fetchone()[0]
    return {"contratos": len(linhas), "vinculos": vinculos, "obras": n_obras, "obras_com_investimento_ligado": com_inv,
            "retorno_total": round(sum(r["retorno"] or 0 for r in linhas), 2)}


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("arquivo", help="planilha da resposta da LAI (.ods) ou CSV equivalente (;)")
    ap.add_argument("--db", default="data/fsa.db")
    a = ap.parse_args(argv)
    caminho = pathlib.Path(a.arquivo)
    sha = hashlib.sha256(caminho.read_bytes()).hexdigest()
    rotulo = f"{caminho.name} · sha256 {sha[:16]} · importado em {dt.date.today().isoformat()}"
    linhas = normalizar(ler_arquivo(caminho))
    con = sqlite3.connect(a.db)
    try:
        res = aplicar(con, linhas, rotulo)
    finally:
        con.close()
    print(f"[retorno LAI] {rotulo}")
    for k, v in res.items():
        print(f"  {k}: {v}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

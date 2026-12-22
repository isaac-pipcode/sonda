"""Mesa de recorte — a leitura cruzada das bases por entidade.

A mesa parte de UMA entidade (contratos, obras, agentes ou municípios), aplica um
recorte (filtros) e mostra, para as linhas que sobram:

  · a frase-título e as cifras do recorte;
  · as FAIXAS DE LIGAÇÃO: para cada base, por qual chave o recorte se liga a ela
    e quantos registros do recorte encontram par. Cada faixa tem um estado:
      factual  — a base está na fsa.db e a cobertura é contada;
      fora     — a base existe na Sonda (RIDAB), mas a mesa ainda não a lê;
      ausente  — nenhuma base aberta fecha o elo (vira "Pedir esta base");
  · as linhas, paginadas, e as ressalvas de método.

Princípios herdados (README, decisões 2–4): nada se soma entre bases; ausência é
`None`, nunca zero; o vínculo contrato→obra usa só confiança ≥ 0,95.

As tabelas da fsa.db são pequenas (≈ 20 mil linhas no total): a mesa as carrega
uma vez por versão da base (sha256) e filtra em memória.
"""
from __future__ import annotations

import csv
import io
import sqlite3
import unicodedata
from dataclasses import dataclass
from typing import Any, Callable, Optional

from . import fsa

LIMIAR_CPB = 0.95
POR_PAGINA = 50
ENTIDADES = ("obras", "contratos", "agentes", "municipios")
UFS = tuple("AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split())


def norm(s: object) -> str:
    """Maiúsculas sem acento, espaços colapsados: a chave textual de município e busca."""
    t = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().upper()
    return " ".join(t.split())


def _chave_mun(municipio: object, uf: object) -> str:
    return f"{norm(municipio)}|{(uf or '').strip().upper()}"


# ───────────────────────────── carga ─────────────────────────────

@dataclass
class Dados:
    """As quatro entidades da mesa, já com os vínculos contados entre si."""
    versao: str
    contratos: list[dict]
    obras: list[dict]
    agentes: list[dict]
    municipios: list[dict]
    receitas: list[dict]
    ressalvas: list[dict]
    chamadas: list[str]
    # retorno ao FSA por contrato (LAI 01481.000708/2026-13), por obra; vazio em bases antigas
    retorno_por_obra: dict = None  # type: ignore[assignment]
    tem_retorno: bool = False

    def __post_init__(self) -> None:
        self.obra_por = {o["cpb"]: o for o in self.obras}
        self.agente_por = {a["cnpj"]: a for a in self.agentes}
        self.mun_por = {_chave_mun(m["municipio"], m["uf"]): m for m in self.municipios}

    def linhas(self, entidade: str) -> list[dict]:
        return getattr(self, entidade)


_cache: dict[str, Dados] = {}


def carregar(con: Optional[sqlite3.Connection] = None, versao: Optional[str] = None) -> Dados:
    """Lê a fsa.db e monta as entidades. Cacheado pela versão (sha256) da base.
    `con` é injetável para testes; com ela, não há cache."""
    if con is None:
        versao = versao or fsa.fixity_arquivo()
        if versao in _cache:
            return _cache[versao]
        con = fsa._conn_sqlite()
        try:
            d = _montar(con, versao)
        finally:
            con.close()
        _cache.clear()
        _cache[versao] = d
        return d
    return _montar(con, versao or "teste")


FONTE_DISTRIBUIDORAS = "Lançamentos por distribuidora (ANCINE conj. 28)"
FONTE_LISTAGEM = "Listagem de filmes lançados, 1995–2025 (OCA/ANCINE)"
FONTE_SCB = "SCB, sessões de 2018 a 2026 (ANCINE, por LAI)"


def _tipo(genero: Optional[str]) -> Optional[str]:
    """Gênero da listagem na grafia do arquivo por distribuidora."""
    g = (genero or "").upper() or None
    return "VÍDEOMUSICAL" if g == "VIDEOMUSICAL" else g


def _uf_listagem(lst: Optional[dict]) -> Optional[str]:
    """Primeira UF válida da(s) produtora(s) majoritária(s) ("RJ/SP" → "RJ")."""
    partes = [p.strip() for p in ((lst or {}).get("uf") or "").split("/")]
    return next((p for p in partes if p in UFS), None)


def _montar(con: sqlite3.Connection, versao: str) -> Dados:
    q = lambda sql, *a: con.execute(sql, a).fetchall()  # noqa: E731

    contratos = [{
        "id": r[0], "titulo": r[1], "chamada": r[2], "ano": r[3], "cnpj": r[4], "proponente": r[5],
        "uf": r[6], "municipio": r[7], "contratado": r[8], "liberado": r[9],
        # vínculo com a obra só acima do limiar; abaixo dele, o CPB candidato fica de fora (ressalva de cpb_score)
        "cpb": r[10] if (r[10] and (r[12] or 0) >= LIMIAR_CPB) else None,
        "metodo": r[11] if (r[12] or 0) >= LIMIAR_CPB else None, "score": r[12],
        "n_contrato": r[13], "programadora": r[14], "data_dou": r[15], "retorno": r[16],
        "taxa_retorno": (r[16] / r[9]) if (r[16] is not None and r[9]) else None,
    } for r in q("SELECT contrato_serie_id, titulo_projeto, chamada_publica, ano_contrato, cnpj_proponente, "
                 "razao_proponente, uf_proponente, municipio_proponente, valor_contratado, valor_liberado, "
                 "s.cpb, cpb_metodo, cpb_score, s.n_contrato, razao_programadora, data_dou, r.retorno "
                 "FROM fato_contrato_serie s LEFT JOIN fato_retorno_fsa_contrato r ON r.n_contrato = s.n_contrato "
                 "ORDER BY contrato_serie_id")]

    incentivos: dict[str, int] = dict(q("SELECT cpb, COUNT(*) FROM fato_fomento_indireto WHERE cpb IS NOT NULL GROUP BY cpb"))
    tem_retorno = bool(q("SELECT 1 FROM sqlite_master WHERE name = 'fato_retorno_fsa_contrato'"))
    retorno_por_obra: dict[str, list[dict]] = {}
    if tem_retorno:
        for r in q("SELECT cpb_resolvido, n_contrato, titulo, retorno, metodo_vinculo, confianca, data_exibicao "
                   "FROM fato_retorno_fsa_contrato WHERE cpb_resolvido IS NOT NULL ORDER BY retorno DESC"):
            retorno_por_obra.setdefault(r[0], []).append({
                "n_contrato": r[1], "titulo_lai": r[2], "retorno": r[3], "metodo": r[4], "confianca": r[5], "data_exibicao": r[6]})

    por_cpb: dict[str, list[dict]] = {}
    por_cnpj: dict[str, list[dict]] = {}
    por_mun: dict[str, int] = {}
    for c in contratos:
        if c["cpb"]:
            por_cpb.setdefault(c["cpb"], []).append(c)
        if c["cnpj"]:
            por_cnpj.setdefault(c["cnpj"], []).append(c)
        if c["municipio"]:
            k = _chave_mun(c["municipio"], c["uf"])
            por_mun[k] = por_mun.get(k, 0) + 1

    listagem = {r[0]: {"ano": r[1], "titulo": r[2], "direcao": r[3], "genero": r[4], "produtora": r[5], "uf": r[6],
                       "distribuidora": r[7], "max_salas": r[8], "publico": r[9], "renda": r[10]}
                for r in q("SELECT cpb, ano_lancamento, titulo, direcao, genero, produtora_majoritaria, uf_majoritaria, distribuidora, "
                           "max_salas, publico, renda FROM fato_lancamento_listagem WHERE cpb IS NOT NULL")}
    scb = {r[0]: {"ano": r[1], "publico": r[2], "sessoes": r[3], "dias": r[4]}
           for r in q("SELECT cpb, ano_primeira_exibicao, publico, sessoes, dias_exibicao FROM fato_exibicao_scb")}
    # Universo: as obras do arquivo por distribuidora e, ao lado, as que só a listagem 1995–2025 traz
    # (quase todas anteriores a 2009). `fonte_publico` diz de onde vêm público e renda de cada linha.
    lancadas = [(*r, FONTE_DISTRIBUIDORAS) for r in q(
        "SELECT cpb, titulo, ano_lancamento, tipo_obra, publico, renda, distribuidora, n_distribuidoras "
        "FROM fato_bilheteria WHERE cpb IS NOT NULL")]
    ja = {r[0] for r in lancadas}
    lancadas += [(k, v["titulo"].upper(), v["ano"], _tipo(v["genero"]), v["publico"], v["renda"],
                  v["distribuidora"], None, FONTE_LISTAGEM) for k, v in listagem.items() if k not in ja]

    obras = []
    for r in sorted(lancadas):
        lst, exib = listagem.get(r[0]), scb.get(r[0])
        cs = por_cpb.get(r[0], [])
        contratado = sum(c["contratado"] or 0 for c in cs) if cs else None
        liberado = sum(c["liberado"] or 0 for c in cs) if cs else None
        ufs = [c["uf"] for c in cs if c["uf"]]
        obras.append({
            "cpb": r[0], "titulo": r[1], "ano": r[2], "tipo": r[3], "publico": r[4], "renda": r[5],
            "distribuidora": r[6], "n_distribuidoras": r[7],
            "fonte_publico": r[8], "direcao": lst["direcao"] if lst else None, "produtora": lst["produtora"] if lst else None,
            "max_salas": lst["max_salas"] if lst else None,
            "sessoes": exib["sessoes"] if exib else None, "dias_exibicao": exib["dias"] if exib else None,
            # UF da obra = sede do proponente do primeiro contrato; sem FSA, a da primeira produtora majoritária da listagem
            "uf": ufs[0] if ufs else _uf_listagem(lst),
            "medidas_publico": [m for m in (
                {"fonte": FONTE_DISTRIBUIDORAS, "ano": r[2], "publico": r[4], "renda": r[5]} if r[8] == FONTE_DISTRIBUIDORAS else None,
                {"fonte": FONTE_LISTAGEM, "ano": lst["ano"], "publico": lst["publico"], "renda": lst["renda"],
                 "max_salas": lst["max_salas"]} if lst else None,
                {"fonte": FONTE_SCB, "ano": exib["ano"], "publico": exib["publico"], "renda": None,
                 "sessoes": exib["sessoes"], "dias": exib["dias"]} if exib else None) if m],
            "n_contratos": len(cs), "fsa_contratado": contratado, "fsa_liberado": liberado,
            "n_incentivos": incentivos.get(r[0], 0),
            "razao": (r[5] / contratado) if (contratado and r[5] is not None) else None,
            # retorno ao FSA 2016–2025 (LAI); None = não consta da planilha (não é zero comprovado)
            "retorno_fsa": (sum(x["retorno"] or 0 for x in retorno_por_obra[r[0]]) if r[0] in retorno_por_obra else None),
        })
        o = obras[-1]
        o["taxa_retorno"] = (o["retorno_fsa"] / liberado) if (o["retorno_fsa"] is not None and liberado) else None

    agentes = []
    por_mun_ag: dict[str, int] = {}
    for r in q("SELECT cnpj, razao, municipio, uf, nivel FROM dim_produtora_oca ORDER BY razao"):
        cs = por_cnpj.get(r[0], [])
        agentes.append({
            "cnpj": r[0], "razao": r[1], "municipio": r[2], "uf": r[3], "nivel": r[4],
            "n_contratos": len(cs),
            "fsa_contratado": sum(c["contratado"] or 0 for c in cs) if cs else None,
        })
        k = _chave_mun(r[2], r[3])
        por_mun_ag[k] = por_mun_ag.get(k, 0) + 1

    municipios = []
    for r in q("SELECT id, uf, municipio, salas, assentos, populacao, salas_por_100mil_hab "
               "FROM fato_exibicao_municipio ORDER BY uf, municipio"):
        k = _chave_mun(r[2], r[1])
        municipios.append({
            "id": r[0], "uf": r[1], "municipio": r[2], "salas": r[3], "assentos": r[4], "populacao": r[5],
            "salas_100mil": r[6], "n_agentes": por_mun_ag.get(k, 0), "n_contratos": por_mun.get(k, 0),
        })

    receitas = [{"ano": r[0], "fonte": r[1], "valor": r[2]}
                for r in q("SELECT ano, fonte_receita, valor FROM fato_receita ORDER BY ano, fonte_receita")]
    ressalvas = [{"tabela": r[0], "coluna": r[1], "ressalva": r[2]}
                 for r in q("SELECT tabela, coluna, ressalva FROM meta_coluna WHERE ressalva IS NOT NULL")]
    cont: dict[str, int] = {}
    for c in contratos:
        if c["chamada"]:
            cont[c["chamada"]] = cont.get(c["chamada"], 0) + 1
    chamadas = sorted(cont, key=lambda k: (-cont[k], k))
    return Dados(versao, contratos, obras, agentes, municipios, receitas, ressalvas, chamadas,
                 retorno_por_obra, tem_retorno)


# ───────────────────────────── definição das entidades ─────────────────────────────

def _soma(L: list[dict], k: str) -> float:
    return sum(r.get(k) or 0 for r in L)


def _faixa(base: str, descricao: str, chave: str, n: Optional[int] = None, total: int = 0,
           estado: str = "factual", pedido: Optional[str] = None) -> dict:
    f: dict[str, Any] = {"base": base, "descricao": descricao, "chave": chave, "estado": estado}
    if estado == "factual":
        f.update(n=n, pct=round(100 * n / total, 1) if total else 0.0)
    if pedido:
        f["pedido"] = pedido
    return f


@dataclass(frozen=True)
class Entidade:
    nome: str
    um: str
    varios: str
    base: str
    filtros: tuple[str, ...]
    colunas: tuple[tuple[str, str], ...]          # (chave, rótulo)
    id: str                                        # campo identificador da ficha
    texto: Callable[[dict], str]
    cifras: Callable[[list[dict]], list[dict]]
    faixas: Callable[[list[dict], Dados], list[dict]]
    grupos: dict[str, Callable[[dict], Any]]
    medidas: dict[str, tuple[str, Callable[[list[dict]], Optional[float]]]]
    tabela_ressalvas: tuple[str, ...]
    ressalvas_extra: tuple[str, ...] = ()


def _taxa_agregada(L: list[dict]) -> Optional[float]:
    """Σ retorno ÷ Σ FSA liberado, só nas obras com retorno informado e FSA liberado."""
    f = [r for r in L if r.get("retorno_fsa") is not None and r.get("fsa_liberado")]
    b = _soma(f, "fsa_liberado")
    return _soma(f, "retorno_fsa") / b if b else None


# Cortes do agrupamento "porte" (FSA liberado × público): medianas arredondadas das obras do teste da
# hipótese (2016–2023, retorno informado, investimento ligado), ver sonda/retorno.py.
CORTE_LIBERADO = 1_050_000
CORTE_PUBLICO = 2_800


def _porte(r: dict) -> str:
    """Rótulo literal do grupo, com os cortes em números (sem adjetivos)."""
    if not r.get("fsa_liberado"):
        return "sem FSA liberado"
    inv = "acima de" if r["fsa_liberado"] > CORTE_LIBERADO else "até"
    pub = "acima de" if (r.get("publico") or 0) > CORTE_PUBLICO else "até"
    return f"FSA liberado {inv} R$ 1,05 mi · público {pub} 2.800"


def _razao_agregada(L: list[dict]) -> Optional[float]:
    f = [r for r in L if r["fsa_contratado"]]
    b = _soma(f, "fsa_contratado")
    return _soma(f, "renda") / b if b else None


ENT: dict[str, Entidade] = {
    "contratos": Entidade(
        "Contratos", "contrato", "contratos", "FSA · contratos (ANCINE conj. 22)",
        ("uf", "anos", "chamada", "lig", "texto"),
        (("titulo", "Projeto"), ("n_contrato", "Nº do contrato"), ("proponente", "Proponente"), ("uf", "UF"), ("ano", "Ano"),
         ("chamada", "Chamada"), ("contratado", "Contratado (R$)"), ("liberado", "Liberado (R$)"),
         ("retorno", "Retorno ao FSA (R$)"), ("taxa_retorno", "Retorno ÷ liberado"), ("cpb", "Obra (CPB)")),
        "id",
        lambda r: f"{r['titulo']} {r['n_contrato'] or ''} {r['proponente']} {r['cnpj']} {r['cpb'] or ''}",
        lambda L: [
            {"valor": len(L), "rotulo": "contratos", "formato": "n"},
            {"valor": _soma(L, "contratado"), "rotulo": "contratado", "formato": "reais"},
            {"valor": _soma(L, "liberado"), "rotulo": "liberado", "formato": "reais"},
            {"valor": round(100 * sum(1 for r in L if r["cpb"]) / len(L), 1) if L else 0.0,
             "rotulo": "ligados a uma obra", "formato": "pct"}],
        lambda L, D: [
            _faixa("FSA · contratos", "a base desta entidade", "—", len(L), len(L)),
            _faixa("Obras lançadas em sala", "ANCINE conj. 28 e listagem 1995–2025, confiança ≥ 0,95",
                   "nº contrato → CPB", sum(1 for r in L if r["cpb"] in D.obra_por), len(L)),
            _faixa("Produtoras registradas", "OCA · cadastro de agentes da ANCINE", "CNPJ",
                   sum(1 for r in L if r["cnpj"] in D.agente_por), len(L)),
            _faixa("Salas no município do proponente", "ANCINE + IBGE, parque exibidor", "município + UF",
                   sum(1 for r in L if _chave_mun(r["municipio"], r["uf"]) in D.mun_por), len(L)),
            _faixa("Município IBGE e valor captado", "RIDAB · agentes econômicos e renúncia fiscal", "CNPJ · SALIC",
                   estado="fora"),
            _faixa("Retorno ao FSA por contrato", "ANCINE por LAI, 2016–2025; só retornos positivos", "nº contrato",
                   sum(1 for r in L if r["retorno"] is not None), len(L))],
        {"ano": lambda r: r["ano"], "uf": lambda r: r["uf"] or "sem UF", "chamada": lambda r: r["chamada"] or "—",
         "obra": lambda r: "com obra" if r["cpb"] else "sem obra"},
        {"n": ("Contratos", len), "contratado": ("Valor contratado", lambda L: _soma(L, "contratado")),
         "liberado": ("Valor liberado", lambda L: _soma(L, "liberado")), "retorno": ("Retorno ao FSA", lambda L: _soma(L, "retorno"))},
        ("fato_contrato_serie", "vw_retorno_contrato"),
    ),
    "obras": Entidade(
        "Obras", "obra", "obras", "Obras lançadas em sala, 1995–2026 (ANCINE conj. 28 e listagem OCA)",
        ("uf", "anos", "tipo", "fomento", "retorno", "texto"),
        (("titulo", "Obra"), ("direcao", "Direção"), ("ano", "Lançamento"), ("tipo", "Tipo"), ("uf", "UF"), ("max_salas", "Máx. de salas"),
         ("publico", "Público"), ("renda", "Renda bruta (R$)"),
         ("fsa_liberado", "FSA liberado (R$)"), ("retorno_fsa", "Retorno ao FSA (R$)"), ("taxa_retorno", "Retorno ÷ FSA"),
         ("razao", "Renda ÷ FSA"), ("n_incentivos", "Incentivos")),
        "cpb",
        lambda r: f"{r['titulo']} {r['cpb']} {r['direcao'] or ''} {r['produtora'] or ''} {r['distribuidora'] or ''}",
        lambda L: [
            {"valor": len(L), "rotulo": "obras", "formato": "n"},
            {"valor": _soma(L, "publico"), "rotulo": "espectadores", "formato": "n"},
            {"valor": _soma(L, "renda"), "rotulo": "renda bruta", "formato": "reais"},
            {"valor": _soma(L, "fsa_contratado"), "rotulo": "FSA contratado", "formato": "reais"}],
        lambda L, D: [
            _faixa("Obras lançadas em sala", "a base desta entidade", "—", len(L), len(L)),
            _faixa("Contratos do FSA", "ANCINE conj. 22, vínculo com confiança ≥ 0,95", "CPB",
                   sum(1 for r in L if r["n_contratos"]), len(L)),
            _faixa("Listagem de filmes lançados", "OCA/ANCINE, 1995–2025: direção, produtoras, UF e máximo de salas", "CPB",
                   sum(1 for r in L if any(m["fonte"] == FONTE_LISTAGEM for m in r["medidas_publico"])), len(L)),
            _faixa("Exibições declaradas no SCB", "ANCINE por LAI, 2018–2026: público, sessões e dias em exibição", "CPB",
                   sum(1 for r in L if r["sessoes"] is not None), len(L)),
            _faixa("Fomento indireto (Leis de Incentivo)", "ANCINE conj. 10, sem o valor captado", "CPB",
                   sum(1 for r in L if r["n_incentivos"]), len(L)),
            _faixa("Público por município e ano", "RIDAB · bilheteria diária município × filme", "CPB · título",
                   estado="fora"),
            (_faixa("Retorno ao FSA por obra", "ANCINE por LAI, 2016–2025; só retornos positivos", "nº contrato → CPB",
                    sum(1 for r in L if r["retorno_fsa"] is not None), len(L)) if D.tem_retorno else
             _faixa("Retorno ao FSA por obra", "só existe o total anual, nos relatórios de gestão", "CPB",
                    estado="ausente", pedido="retorno"))],
        {"regime": lambda r: "sem FSA" if not r["fsa_contratado"] else ("FSA + incentivo fiscal" if r["n_incentivos"] else "só FSA"),
         "porte": _porte,
         "ano": lambda r: r["ano"], "tipo": lambda r: r["tipo"] or "—", "uf": lambda r: r["uf"] or "sem UF"},
        {"razao": ("Renda ÷ FSA (agregada)", _razao_agregada), "taxa_retorno": ("Retorno ÷ FSA liberado (agregada)", _taxa_agregada),
         "retorno": ("Retorno ao FSA", lambda L: _soma(L, "retorno_fsa")), "n": ("Obras", len),
         "publico": ("Público", lambda L: _soma(L, "publico")), "renda": ("Renda bruta", lambda L: _soma(L, "renda")),
         "fsa": ("FSA contratado", lambda L: _soma(L, "fsa_contratado"))},
        ("fato_bilheteria",),
        ("Renda bruta de bilheteria não é retorno ao FSA: antes do fundo vêm exibidor, distribuidora e coprodutores. "
         "A razão renda ÷ FSA é um indicador de mercado, não de reembolso.",
         "A UF da obra é a da sede do proponente do contrato do FSA; nas obras sem FSA, a da primeira produtora majoritária "
         "na listagem da ANCINE.",
         "Público e renda vêm do arquivo de lançamentos por distribuidora; nas obras que ele não traz (quase todas anteriores a "
         "2009), vêm da listagem de filmes lançados. A ficha mostra as medidas de cada fonte lado a lado, sem correção.",
         "Filme antigo relançado pode aparecer com o ano e o público do relançamento no arquivo por distribuidora.",
         "Retorno ao FSA: ANCINE, LAI 01481.000708/2026-13, de 01/01/2016 a 31/12/2025. Só constam contratos com "
         "retorno positivo; obra sem valor = 'não consta', não zero comprovado. O retorno inclui receitas fora das salas.",
         "Retorno ÷ FSA = retorno ÷ FSA liberado na obra; obras recentes tiveram menos tempo para retornar.",
         "Valores em R$ correntes, não deflacionados."),
    ),
    "agentes": Entidade(
        "Agentes", "agente", "agentes", "Produtoras registradas na ANCINE (OCA)",
        ("uf", "municipio", "nivel", "comfsa", "texto"),
        (("razao", "Razão social"), ("cnpj", "CNPJ"), ("municipio", "Município"), ("uf", "UF"), ("nivel", "Nível"),
         ("n_contratos", "Contratos FSA"), ("fsa_contratado", "FSA contratado (R$)")),
        "cnpj",
        lambda r: f"{r['razao']} {r['cnpj']} {r['municipio'] or ''}",
        lambda L: [
            {"valor": len(L), "rotulo": "agentes", "formato": "n"},
            {"valor": sum(1 for r in L if r["n_contratos"]), "rotulo": "com contrato do FSA", "formato": "n"},
            {"valor": _soma(L, "fsa_contratado"), "rotulo": "FSA contratado", "formato": "reais"},
            {"valor": len({_chave_mun(r["municipio"], r["uf"]) for r in L}), "rotulo": "municípios", "formato": "n"}],
        lambda L, D: [
            _faixa("Produtoras registradas (OCA)", "a base desta entidade", "—", len(L), len(L)),
            _faixa("Contratos do FSA", "como proponente", "CNPJ", sum(1 for r in L if r["n_contratos"]), len(L)),
            _faixa("Salas no município da sede", "ANCINE + IBGE", "município + UF",
                   sum(1 for r in L if _chave_mun(r["municipio"], r["uf"]) in D.mun_por), len(L)),
            _faixa("Agentes econômicos com código IBGE", "RIDAB · cadastro de agentes da ANCINE", "CNPJ", estado="fora"),
            _faixa("Agentes culturais do estado", "o Mapa Cultural traz só uma amostra; falta um cadastro estadual",
                   "CNPJ", estado="ausente", pedido="agentes-estado")],
        {"municipio": lambda r: r["municipio"] or "—", "uf": lambda r: r["uf"] or "—",
         "nivel": lambda r: f"nível {r['nivel'] or '—'}", "fsa": lambda r: "com FSA" if r["n_contratos"] else "sem FSA"},
        {"n": ("Agentes", len), "contratos": ("Contratos FSA", lambda L: _soma(L, "n_contratos")),
         "fsa": ("FSA contratado", lambda L: _soma(L, "fsa_contratado"))},
        (),
        ("O cadastro OCA traz a sede atual da empresa, não a sede à época de cada contrato.",),
    ),
    "municipios": Entidade(
        "Municípios", "município", "municípios", "Parque exibidor por município (ANCINE + IBGE)",
        ("uf", "texto"),
        (("municipio", "Município"), ("uf", "UF"), ("salas", "Salas"), ("assentos", "Assentos"), ("populacao", "População"),
         ("salas_100mil", "Salas / 100 mil"), ("n_agentes", "Produtoras"), ("n_contratos", "Contratos FSA")),
        "id",
        lambda r: f"{r['municipio']} {r['uf']}",
        lambda L: [
            {"valor": len(L), "rotulo": "municípios com sala", "formato": "n"},
            {"valor": _soma(L, "salas"), "rotulo": "salas", "formato": "n"},
            {"valor": _soma(L, "assentos"), "rotulo": "assentos", "formato": "n"},
            {"valor": _soma(L, "n_contratos"), "rotulo": "contratos do FSA na sede", "formato": "n"}],
        lambda L, D: [
            _faixa("Parque exibidor", "a base desta entidade", "—", len(L), len(L)),
            _faixa("Produtoras com sede no município", "OCA", "município + UF", sum(1 for r in L if r["n_agentes"]), len(L)),
            _faixa("Contratos do FSA de proponentes locais", "ANCINE conj. 22", "município + UF",
                   sum(1 for r in L if r["n_contratos"]), len(L)),
            _faixa("Público e renda por filme no município", "RIDAB · bilheteria diária município × filme",
                   "código IBGE", estado="fora"),
            _faixa("Bilheteria e preço do ingresso por sala", "nenhuma base aberta desce ao nível da sala",
                   "sala (registro ANCINE)", estado="ausente", pedido="sala")],
        {"uf": lambda r: r["uf"], "municipio": lambda r: r["municipio"]},
        {"salas": ("Salas", lambda L: _soma(L, "salas")), "assentos": ("Assentos", lambda L: _soma(L, "assentos")),
         "contratos": ("Contratos FSA", lambda L: _soma(L, "n_contratos"))},
        ("fato_exibicao_municipio",),
        ("A lista cobre só municípios com ao menos uma sala.",),
    ),
}

FOMENTO = {"fsa": "com fomento do FSA", "so": "só com FSA", "ambos": "com FSA e incentivo fiscal", "sem": "sem FSA"}


# ───────────────────────────── recorte ─────────────────────────────

def _int(v: object) -> Optional[int]:
    try:
        return int(str(v).strip())
    except (TypeError, ValueError):
        return None


def limpar_filtros(entidade: str, brutos: dict[str, Any]) -> dict[str, Any]:
    """Só os filtros que a entidade aceita, com valores válidos (o resto é ignorado)."""
    E = ENT[entidade]
    f: dict[str, Any] = {}
    for k, v in brutos.items():
        if v in (None, "", False):
            continue
        if k == "uf" and "uf" in E.filtros and str(v).upper() in UFS:
            f["uf"] = str(v).upper()
        elif k in ("ano_de", "ano_ate") and "anos" in E.filtros and _int(v) is not None:
            f[k] = _int(v)
        elif k == "retorno" and "retorno" in E.filtros and v in ("com", "sem"):
            f[k] = v
        elif k == "fomento" and "fomento" in E.filtros and v in FOMENTO:
            f[k] = v
        elif k == "lig" and "lig" in E.filtros and v in ("com", "sem"):
            f[k] = v
        elif k == "comfsa" and "comfsa" in E.filtros and str(v).lower() in ("1", "true", "sim"):
            f[k] = True
        elif k in ("chamada", "tipo", "municipio", "texto", "nivel") and k in E.filtros:
            f[k] = str(v).strip()
    return f


def filtrar(entidade: str, f: dict[str, Any], D: Dados) -> list[dict]:
    E = ENT[entidade]
    L = D.linhas(entidade)
    if "uf" in f:
        L = [r for r in L if r.get("uf") == f["uf"]]
    if "ano_de" in f:
        L = [r for r in L if r.get("ano") is not None and r["ano"] >= f["ano_de"]]
    if "ano_ate" in f:
        L = [r for r in L if r.get("ano") is not None and r["ano"] <= f["ano_ate"]]
    if "chamada" in f:
        L = [r for r in L if r.get("chamada") == f["chamada"]]
    if "tipo" in f:
        L = [r for r in L if norm(r.get("tipo")) == norm(f["tipo"])]
    if "nivel" in f:
        L = [r for r in L if str(r.get("nivel")) == f["nivel"]]
    if "municipio" in f:
        m = norm(f["municipio"])
        L = [r for r in L if m in norm(r.get("municipio"))]
    if f.get("comfsa"):
        L = [r for r in L if r.get("n_contratos")]
    if f.get("lig") == "com":
        L = [r for r in L if r.get("cpb")]
    elif f.get("lig") == "sem":
        L = [r for r in L if not r.get("cpb")]
    if f.get("retorno") == "com":
        L = [r for r in L if r.get("retorno_fsa") is not None]
    elif f.get("retorno") == "sem":
        L = [r for r in L if r.get("retorno_fsa") is None]
    fom = f.get("fomento")
    if fom == "fsa":
        L = [r for r in L if r["fsa_contratado"]]
    elif fom == "so":
        L = [r for r in L if r["fsa_contratado"] and not r["n_incentivos"]]
    elif fom == "ambos":
        L = [r for r in L if r["fsa_contratado"] and r["n_incentivos"]]
    elif fom == "sem":
        L = [r for r in L if not r["fsa_contratado"]]
    if "texto" in f:
        t = norm(f["texto"])
        L = [r for r in L if t in norm(E.texto(r))]
    return L


def ordenar(L: list[dict], campo: Optional[str], desc: bool = True) -> list[dict]:
    """Ordena com nulos sempre no fim, em qualquer sentido."""
    if not campo:
        return L
    com = [r for r in L if r.get(campo) is not None]
    sem = [r for r in L if r.get(campo) is None]
    try:
        com.sort(key=lambda r: r[campo], reverse=desc)
    except TypeError:
        com.sort(key=lambda r: str(r[campo]), reverse=desc)
    return com + sem


def frase(entidade: str, f: dict[str, Any], n: int) -> str:
    """A frase-título do recorte: lê os filtros em português."""
    E = ENT[entidade]
    p = [f"{n:,}".replace(",", ".") + " " + (E.um if n == 1 else E.varios)]
    if "fomento" in f:
        p.append(FOMENTO[f["fomento"]])
    if "tipo" in f:
        p.append(f["tipo"].lower())
    if f.get("comfsa"):
        p.append("com contrato do FSA")
    if "uf" in f:
        p.append(f"de proponentes de {f['uf']}" if entidade in ("obras", "contratos") else f"em {f['uf']}")
    if "nivel" in f:
        p.append(f"de nível {f['nivel']}")
    if "municipio" in f:
        p.append(f"em municípios com “{f['municipio']}”")
    if "chamada" in f:
        p.append(f"na chamada {f['chamada']}")
    if f.get("lig") == "sem":
        p.append("sem obra vinculada")
    elif f.get("lig") == "com":
        p.append("ligados a uma obra")
    if "ano_de" in f or "ano_ate" in f:
        p.append(f"entre {f.get('ano_de', '…')} e {f.get('ano_ate', '…')}")
    if f.get("retorno") == "com":
        p.append("com retorno ao FSA informado")
    elif f.get("retorno") == "sem":
        p.append("sem retorno ao FSA informado")
    if "texto" in f:
        p.append(f"contendo “{f['texto']}”")
    return " ".join(p)


def ressalvas(entidade: str, D: Dados) -> list[str]:
    E = ENT[entidade]
    out = []
    for r in D.ressalvas:
        if r["tabela"] in E.tabela_ressalvas \
                or (entidade == "obras" and r["tabela"] == "fato_contrato_serie" and "cpb" in r["coluna"]) \
                or (entidade == "agentes" and r["coluna"] == "uf_proponente"):
            out.append(f"{r['coluna']}: {r['ressalva']}")
    return out + list(E.ressalvas_extra)


def grafico(entidade: str, L: list[dict], grupo: Optional[str], medida: Optional[str], limite: int = 30) -> dict:
    """Agrega o recorte por um grupo e uma medida (os mesmos números da tabela)."""
    E = ENT[entidade]
    g = grupo if grupo in E.grupos else next(iter(E.grupos))
    m = medida if medida in E.medidas else next(iter(E.medidas))
    rot, fn = E.medidas[m]
    grp: dict[Any, list[dict]] = {}
    for r in L:
        grp.setdefault(E.grupos[g](r), []).append(r)
    arr = [{"grupo": k, "valor": fn(v), "n": len(v)} for k, v in grp.items()]
    if g == "ano":
        arr.sort(key=lambda a: (a["grupo"] is None, a["grupo"] or 0))
    else:
        arr.sort(key=lambda a: -(a["valor"] or 0))
    return {"grupo": g, "medida": m, "rotulo": rot, "ordem": "cronológica" if g == "ano" else "valor decrescente", "grupos": list(E.grupos), "medidas": {k: v[0] for k, v in E.medidas.items()},
            "barras": arr[:limite], "cortado": len(arr) > limite}


def recorte(entidade: str, filtros: dict[str, Any], ordem: Optional[str] = None, desc: bool = True,
            pagina: int = 1, grupo: Optional[str] = None, medida: Optional[str] = None,
            D: Optional[Dados] = None) -> dict:
    """A leitura completa de um recorte: título, cifras, faixas, linhas e ressalvas."""
    if entidade not in ENT:
        raise KeyError(entidade)
    D = D or carregar()
    E = ENT[entidade]
    f = limpar_filtros(entidade, filtros)
    colunas = [c for c, _ in E.colunas]
    L = ordenar(filtrar(entidade, f, D), ordem if ordem in colunas else None, desc)
    total = len(L)
    pagina = max(1, pagina)
    ini = (pagina - 1) * POR_PAGINA
    return {
        "entidade": entidade, "titulo": frase(entidade, f, total), "base": E.base, "filtros": f,
        "ordem": ordem if ordem in colunas else None, "desc": desc,
        "cifras": E.cifras(L), "faixas": E.faixas(L, D),
        "colunas": [{"chave": c, "rotulo": r} for c, r in E.colunas], "id": E.id,
        "total": total, "pagina": pagina, "por_pagina": POR_PAGINA, "paginas": max(1, -(-total // POR_PAGINA)),
        "linhas": L[ini:ini + POR_PAGINA],
        "grafico": grafico(entidade, L, grupo, medida),
        "ressalvas": ressalvas(entidade, D),
        "versao_base": D.versao,
    }


def contagens(D: Optional[Dados] = None) -> dict:
    """Quantos registros tem cada entidade e as opções dos filtros (para montar a mesa)."""
    D = D or carregar()
    return {"entidades": {k: {"nome": e.nome, "n": len(D.linhas(k)), "base": e.base, "filtros": list(e.filtros)}
                          for k, e in ENT.items()},
            "chamadas": D.chamadas, "ufs": list(UFS),
            "tipos": sorted({o["tipo"] for o in D.obras if o["tipo"]}), "fomento": FOMENTO,
            "versao_base": D.versao}


def para_csv(entidade: str, filtros: dict[str, Any], ordem: Optional[str] = None, desc: bool = True,
             D: Optional[Dados] = None) -> str:
    """O recorte inteiro em CSV (separador vírgula, UTF-8), com a linha de fonte ao final."""
    D = D or carregar()
    E = ENT[entidade]
    f = limpar_filtros(entidade, filtros)
    L = ordenar(filtrar(entidade, f, D), ordem, desc)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([r for _, r in E.colunas])
    for r in L:
        w.writerow(["" if r.get(c) is None else r[c] for c, _ in E.colunas])
    w.writerow([f"Fonte: Sonda/UFF · {E.base} · fsa.db sha256 {D.versao[:16]} · recorte: {frase(entidade, f, len(L))}"])
    return buf.getvalue()


# ───────────────────────────── ficha e busca ─────────────────────────────

def _achar(entidade: str, id_: str, D: Dados) -> Optional[dict]:
    E = ENT[entidade]
    for r in D.linhas(entidade):
        if str(r[E.id]) == str(id_):
            return r
    return None


def _ref(entidade: str, r: dict) -> dict:
    """Referência curta a um registro, para links entre fichas."""
    E = ENT[entidade]
    rot = r.get("titulo") or r.get("razao") or r.get("municipio")
    return {"entidade": entidade, "id": r[E.id], "rotulo": rot}


def ficha(entidade: str, id_: str, D: Optional[Dados] = None) -> Optional[dict]:
    """Um registro e o que as outras bases sabem dele. Elos sem base vêm marcados `ausente`."""
    D = D or carregar()
    if entidade not in ENT:
        return None
    r = _achar(entidade, id_, D)
    if r is None:
        return None
    out: dict[str, Any] = {"entidade": entidade, "registro": r, "ligacoes": {}, "elos": []}
    if entidade == "obras":
        cs = [c for c in D.contratos if c["cpb"] == r["cpb"]]
        out["ligacoes"]["contratos"] = [{**_ref("contratos", c), "chamada": c["chamada"], "ano": c["ano"],
                                         "proponente": c["proponente"], "metodo": c["metodo"], "score": c["score"],
                                         "n_contrato": c["n_contrato"], "retorno": c["retorno"],
                                         "contratado": c["contratado"]} for c in cs]
        out["retorno"] = {
            "investimento_liberado": r["fsa_liberado"], "renda_bruta": r["renda"],
            "razao_renda_fsa": r["razao"], "devolvido_ao_fsa": r["retorno_fsa"], "taxa_retorno": r["taxa_retorno"],
            "contratos_retorno": D.retorno_por_obra.get(r["cpb"], []) if D.tem_retorno else [],
            "fonte_retorno": "ANCINE, LAI 01481.000708/2026-13 (01/01/2016 a 31/12/2025)" if D.tem_retorno else None,
            "contexto_anual": [x for x in D.receitas if x["fonte"] == "retorno de investimentos"],
        }
        out["elos"] = ([] if D.tem_retorno else
                       [{"rotulo": "Valor devolvido ao FSA por esta obra", "estado": "ausente", "pedido": "retorno",
                         "descricao": "nenhuma base traz este dado"}]) + \
                      [{"rotulo": "Público por município", "estado": "fora", "descricao": "RIDAB, ainda fora da mesa"}]
    elif entidade == "contratos":
        o = D.obra_por.get(r["cpb"]) if r["cpb"] else None
        a = D.agente_por.get(r["cnpj"])
        out["ligacoes"]["obra"] = {**_ref("obras", o), "publico": o["publico"]} if o else None
        out["ligacoes"]["agente"] = {**_ref("agentes", a), "nivel": a["nivel"]} if a else None
        out["elos"] = []
        if not o:
            out["elos"].insert(0, {"rotulo": "Sem obra vinculada", "estado": "ausente",
                                   "descricao": "obra ainda não lançada em sala, de TV/VoD, ou com vínculo não confirmado (hipóteses)"})
    elif entidade == "agentes":
        cs = [c for c in D.contratos if c["cnpj"] == r["cnpj"]]
        cpbs = list(dict.fromkeys(c["cpb"] for c in cs if c["cpb"]))
        obras = [D.obra_por[k] for k in cpbs if k in D.obra_por]
        m = D.mun_por.get(_chave_mun(r["municipio"], r["uf"]))
        out["ligacoes"]["contratos"] = [{**_ref("contratos", c), "chamada": c["chamada"], "ano": c["ano"],
                                         "contratado": c["contratado"]} for c in cs]
        out["ligacoes"]["obras"] = [{**_ref("obras", o), "ano": o["ano"], "publico": o["publico"], "renda": o["renda"]}
                                    for o in obras]
        out["ligacoes"]["municipio"] = {**_ref("municipios", m), "salas": m["salas"]} if m else None
        out["elos"] = [{"rotulo": "Atuação fora do circuito ANCINE", "estado": "ausente", "pedido": "agentes-estado",
                        "descricao": "festivais, pontos de cultura, editais estaduais"}]
    else:
        k = _chave_mun(r["municipio"], r["uf"])
        ags = [a for a in D.agentes if _chave_mun(a["municipio"], a["uf"]) == k]
        out["ligacoes"]["agentes"] = [{**_ref("agentes", a), "nivel": a["nivel"], "n_contratos": a["n_contratos"]}
                                      for a in ags]
        out["elos"] = [{"rotulo": "Público por filme no município", "estado": "fora", "descricao": "RIDAB, ainda fora da mesa"},
                       {"rotulo": "Bilheteria e preço do ingresso por sala", "estado": "ausente", "pedido": "sala",
                        "descricao": "nenhuma base aberta desce à sala"}]
    return out


def buscar(q: str, limite_por_entidade: int = 5, D: Optional[Dados] = None) -> list[dict]:
    """Busca textual em obras, agentes, contratos e municípios (≥ 3 caracteres)."""
    D = D or carregar()
    t = norm(q)
    if len(t) < 3:
        return []
    res = []
    for ent in ("obras", "agentes", "contratos", "municipios"):
        E = ENT[ent]
        n = 0
        for r in D.linhas(ent):
            if t in norm(E.texto(r)):
                res.append({**_ref(ent, r), "um": E.um, "ano": r.get("ano"), "uf": r.get("uf")})
                n += 1
                if n >= limite_por_entidade:
                    break
    return res

"""Rotas da mesa de recorte: recorte, ficha, CSV, busca, recortes salvos e pedidos de base.

Leituras vêm da fsa.db (módulo `mesa`); o que a pessoa grava — a receita de um
recorte, um pedido de base, um apoio — vai para o Postgres, sempre append-only.
Toda resposta JSON sai no `envelope`, com proveniência (decisão 2).
"""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import PlainTextResponse
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from . import correlacoes, cruzar, fsa, mesa, retorno
from .db import connect
from .provenance import envelope

router = APIRouter()

_FILTROS = ("uf", "ano_de", "ano_ate", "tipo", "fomento", "chamada", "lig", "nivel", "municipio", "comfsa", "texto")


def _exige_fsa() -> None:
    if not fsa.disponivel():
        raise HTTPException(404, f"base FSA indisponível — {fsa.motivo_indisponivel()}")


def _entidade(entidade: str) -> str:
    if entidade not in mesa.ENT:
        raise HTTPException(422, f"entidade desconhecida: {entidade} (use {', '.join(mesa.ENTIDADES)})")
    return entidade


def _filtros(**kw: Optional[str]) -> dict:
    return {k: v for k, v in kw.items() if k in _FILTROS and v not in (None, "")}


@router.get("/api/mesa")
def mesa_inicio():
    """Contagens por entidade e opções de filtro: o que a mesa precisa para se montar."""
    _exige_fsa()
    return envelope(mesa.contagens(), proveniencia=fsa.proveniencia_base())


@router.get("/api/recorte")
def recorte(
    entidade: str = "obras", uf: Optional[str] = None, ano_de: Optional[str] = None, ano_ate: Optional[str] = None,
    tipo: Optional[str] = None, fomento: Optional[str] = None, chamada: Optional[str] = None,
    lig: Optional[str] = None, nivel: Optional[str] = None, municipio: Optional[str] = None,
    comfsa: Optional[str] = None, q: Optional[str] = None,
    ordem: Optional[str] = None, desc: bool = True, pagina: int = Query(1, ge=1),
    grupo: Optional[str] = None, medida: Optional[str] = None,
):
    """Um recorte de uma entidade: frase-título, cifras, faixas de ligação, linhas paginadas,
    agregação para o gráfico e ressalvas. Filtros que a entidade não aceita são ignorados."""
    _exige_fsa()
    f = _filtros(uf=uf, ano_de=ano_de, ano_ate=ano_ate, tipo=tipo, fomento=fomento, chamada=chamada, lig=lig,
                 nivel=nivel, municipio=municipio, comfsa=comfsa, texto=q)
    res = mesa.recorte(_entidade(entidade), f, ordem, desc, pagina, grupo, medida)
    return envelope(res, proveniencia=fsa.proveniencia_base(), avisos=res["ressalvas"])


@router.get("/api/recorte.csv", response_class=PlainTextResponse)
def recorte_csv(
    entidade: str = "obras", uf: Optional[str] = None, ano_de: Optional[str] = None, ano_ate: Optional[str] = None,
    tipo: Optional[str] = None, fomento: Optional[str] = None, chamada: Optional[str] = None,
    lig: Optional[str] = None, nivel: Optional[str] = None, municipio: Optional[str] = None,
    comfsa: Optional[str] = None, q: Optional[str] = None, ordem: Optional[str] = None, desc: bool = True,
):
    """O recorte inteiro em CSV, com a linha de fonte (base, versão, recorte) ao final."""
    _exige_fsa()
    f = _filtros(uf=uf, ano_de=ano_de, ano_ate=ano_ate, tipo=tipo, fomento=fomento, chamada=chamada, lig=lig,
                 nivel=nivel, municipio=municipio, comfsa=comfsa, texto=q)
    texto = mesa.para_csv(_entidade(entidade), f, ordem, desc)
    return PlainTextResponse(texto, media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="sonda-{entidade}.csv"'})


@router.get("/api/ficha/{entidade}/{id_}")
def ficha(entidade: str, id_: str):
    """Um registro e as suas ligações às outras bases; elos sem base vêm como `ausente`."""
    _exige_fsa()
    res = mesa.ficha(_entidade(entidade), id_)
    if res is None:
        raise HTTPException(404, f"{entidade} {id_} não encontrado")
    return envelope(res, proveniencia=fsa.proveniencia_base())


@router.get("/api/retorno")
def retorno_por_obra():
    """Retorno ao FSA por obra (LAI 01481.000708/2026-13) e a leitura da hipótese
    FSA liberado × público × taxa de retorno. 404 se a base não tem a tabela da LAI."""
    _exige_fsa()
    if not retorno.disponivel():
        raise HTTPException(404, "esta versão da base FSA não traz o retorno por obra (LAI)")
    res = retorno.painel()
    return envelope(res, proveniencia=fsa.proveniencia_base(), avisos=res["hipotese"]["ressalvas"])


@router.get("/api/retorno/correlacoes")
def correlacoes_do_retorno():
    """Correlações de postos entre FSA liberado, público e retorno: simples, parciais, por ano e
    por variante do universo. 404 se a base não tem a LAI ou a listagem de lançamentos."""
    _exige_fsa()
    if not correlacoes.disponivel():
        raise HTTPException(404, "esta versão da base FSA não traz as tabelas das correlações do retorno")
    res = correlacoes.calcular()
    return envelope(res, proveniencia=fsa.proveniencia_base(), avisos=res["ressalvas"])


@router.get("/api/cruzar/series")
def cruzar_series():
    """Séries anuais de receita do FSA, contratos, retorno e público, alinhadas pelo ano."""
    _exige_fsa()
    res = cruzar.calcular()
    return envelope(res, proveniencia=fsa.proveniencia_base(), avisos=res["ressalvas"])


@router.get("/api/busca")
def busca(q: str = ""):
    """Obra, produtora, CNPJ, CPB, contrato ou município (a partir de 3 caracteres)."""
    _exige_fsa()
    return envelope(mesa.buscar(q), proveniencia=fsa.proveniencia_base())


# ── recortes salvos (receitas) ──────────────────────────────────────────────
class RecorteIn(BaseModel):
    nome: str = Field(..., min_length=1, max_length=200)
    autor: Optional[str] = Field(None, max_length=200)
    entidade: str
    filtros: dict = {}
    ordem: Optional[str] = None
    desc: bool = True


@router.post("/api/recortes", status_code=201)
def salvar_recorte(r: RecorteIn):
    """Guarda a receita (não o resultado). Devolve o id para o link."""
    _exige_fsa()
    ent = _entidade(r.entidade)
    f = mesa.limpar_filtros(ent, r.filtros)
    leitura = mesa.recorte(ent, f, r.ordem, r.desc)
    with connect() as conn:
        row = conn.execute(
            'INSERT INTO recorte_salvo (nome, autor, entidade, filtros, ordem, "desc", versao_base, registros) '
            "VALUES (%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id, criado_em",
            (r.nome, r.autor, ent, Jsonb(f), leitura["ordem"], r.desc, leitura["versao_base"], leitura["total"]),
        ).fetchone()
    return envelope({"id": str(row["id"]), "criado_em": row["criado_em"], "registros": leitura["total"]},
                    proveniencia=fsa.proveniencia_base())


@router.get("/api/recortes/{rid}")
def obter_recorte(rid: str):
    """A receita salva; o front refaz a leitura. Avisa se a base mudou desde então."""
    with connect() as conn:
        try:
            row = conn.execute("SELECT * FROM recorte_salvo WHERE id = %s", (rid,)).fetchone()
        except Exception:
            row = None
    if row is None:
        raise HTTPException(404, "recorte não encontrado")
    avisos = []
    if fsa.disponivel() and row["versao_base"] != fsa.fixity_arquivo():
        avisos.append("A base mudou desde que este recorte foi salvo: os números podem diferir dos da época "
                      f"(salvo sobre sha256 {row['versao_base'][:16]}, hoje {fsa.fixity_arquivo()[:16]}).")
    return envelope({**row, "id": str(row["id"])}, proveniencia=fsa.proveniencia_base(), avisos=avisos)


# ── pedidos de base ─────────────────────────────────────────────────────────
class PedidoIn(BaseModel):
    tipo: str = Field("pedido", pattern="^(pedido|oferta)$", description="pedido = base que falta; oferta = base compartilhada")
    pergunta: str = Field(..., min_length=10, max_length=2000)
    titulo: Optional[str] = Field(None, max_length=200)
    entidade: str = Field(..., min_length=1, max_length=200)
    chave: Optional[str] = Field(None, max_length=200)
    fonte: Optional[str] = Field(None, max_length=500)
    autor: str = Field(..., min_length=1, max_length=200)
    contato: str = Field(..., min_length=3, max_length=300, description="instituição e e-mail; nunca é publicado")


_PROV_PEDIDOS = {"fonte": "Sonda · fila de pedidos de base", "entidade": "pedido_base",
                 "descricao": "Pedidos registrados por pesquisadores; apoios contados por evento."}
_SELECT_PEDIDOS = ("SELECT p.id, p.tipo, p.titulo, p.pergunta, p.entidade, p.chave, p.fonte, p.autor, p.estado, p.criado_em, "
                   "(SELECT COUNT(*) FROM apoio_pedido a WHERE a.pedido_id = p.id) AS apoios FROM pedido_base p")


@router.get("/api/pedidos")
def listar_pedidos():
    """A fila pública, por apoios. O contato de quem pediu não sai."""
    with connect() as conn:
        rows = conn.execute(_SELECT_PEDIDOS + " ORDER BY apoios DESC, criado_em").fetchall()
    # pedidos já atendidos por uma base da Sonda saem da fila (o registro fica no banco)
    atendidos = {"retorno"} if fsa.disponivel() and retorno.disponivel() else set()
    rows = [r for r in rows if r["id"] not in atendidos]
    return envelope(rows, proveniencia=_PROV_PEDIDOS)


@router.post("/api/pedidos", status_code=201)
def criar_pedido(p: PedidoIn):
    titulo = (p.titulo or p.pergunta).strip()
    if len(titulo) > 80:
        titulo = titulo[:79].rstrip() + "…"
    with connect() as conn:
        row = conn.execute(
            "INSERT INTO pedido_base (tipo, titulo, pergunta, entidade, chave, fonte, autor, contato) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id",
            (p.tipo, titulo, p.pergunta.strip(), p.entidade.strip(), p.chave, p.fonte, p.autor.strip(), p.contato.strip()),
        ).fetchone()
        conn.execute("INSERT INTO apoio_pedido (pedido_id) VALUES (%s)", (row["id"],))
        novo = conn.execute(_SELECT_PEDIDOS + " WHERE p.id = %s", (row["id"],)).fetchone()
    return envelope(novo, proveniencia=_PROV_PEDIDOS)


@router.post("/api/pedidos/{pid}/apoio")
def apoiar(pid: str):
    """Um apoio a mais. Sem contas: o front evita o apoio repetido no mesmo navegador."""
    with connect() as conn:
        if conn.execute("SELECT 1 FROM pedido_base WHERE id = %s", (pid,)).fetchone() is None:
            raise HTTPException(404, "pedido não encontrado")
        conn.execute("INSERT INTO apoio_pedido (pedido_id) VALUES (%s)", (pid,))
        row = conn.execute(_SELECT_PEDIDOS + " WHERE p.id = %s", (pid,)).fetchone()
    return envelope(row, proveniencia=_PROV_PEDIDOS)

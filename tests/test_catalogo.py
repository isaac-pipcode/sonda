"""O catálogo não oferece os lotes sintéticos do seed como se fossem bases."""
import pytest
from fastapi.testclient import TestClient

from sonda.db import connect


def _semeado() -> bool:
    try:
        with connect() as con:
            return con.execute("SELECT COUNT(*) AS n FROM snapshot WHERE instancia_versao LIKE 'fac-símile%'").fetchone()["n"] > 0
    except Exception:
        return False


@pytest.mark.skipif(not _semeado(), reason="Postgres indisponível ou sem o seed")
def test_fac_similes_nao_aparecem():
    from sonda.api import app
    api = TestClient(app)
    assert {b["base"] for b in api.get("/api/catalogo").json()["dados"]} <= {"fsa", "ridab"}
    assert api.get("/api/raw/oca").status_code == 404
    assert not any("fac-símile" in (s["instancia_versao"] or "") for s in api.get("/api/snapshots").json()["dados"])
    assert api.get("/api/cruzamentos").json()["dados"] == [] and api.get("/api/percursos").json()["dados"] == []

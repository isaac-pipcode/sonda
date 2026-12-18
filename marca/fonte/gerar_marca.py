"""Gera os arquivos vetoriais da marca Sonda (identidade Espectro 1.0).

O isótipo é redesenhado em vetor a partir da matriz raster do Guia de Design
(docs/Sonda_04_GuiaDesign.docx): oito linhas paralelas, três de cada lado da
linha Sinal desviadas em sino, nó em anel sobre a linha Sinal e leitura
vertical tracejada. O wordmark e a assinatura saem como contornos (paths),
para que os SVGs não dependam de fontes instaladas.

Uso: python3 marca/fonte/gerar_marca.py <dir_fontes_fontsource> <dir_saida>
"""
from __future__ import annotations

import sys
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

COR = {
    "carbono": "#0E1116", "sinal": "#FF3D2E", "sonar": "#00C2A8", "osso": "#F2EEE5",
    "pergaminho": "#FAF7F0", "sedimento": "#6B6A66", "sedimento_suave": "#9B9A94",
}
NOME = "SONDA"
ASSINATURA = "OBSERVATÓRIO DE DADOS E POLÍTICAS DO AUDIOVISUAL"

# ——— geometria do isótipo, em caixa 200 × 200 ———
X0, X1, XC = 19.0, 181.0, 100.0
YS = [31.2, 49.9, 68.6, 87.5, 106.2, 125.0, 143.7, 162.4]
DESVIO = {1: 4.7, 2: 9.4, 3: 18.8, 4: 9.4, 5: 4.7}   # índice → altura do sino
I_SINAL = 3


def _linha(y: float, h: float) -> str:
    if not h:
        return f"M{X0} {y}H{X1}"
    t = y - h
    return (f"M{X0} {y}C{X0 + 42} {y} {XC - 28} {t} {XC} {t}"
            f"C{XC + 28} {t} {X1 - 42} {y} {X1} {y}")


def isotipo(tema: str, fundo: bool = False, x: float = 0, y: float = 0, escala: float = 1.0) -> str:
    """tema: escuro | claro | mono-carbono | mono-osso."""
    mono = tema.startswith("mono")
    if mono:
        c = COR["carbono"] if tema == "mono-carbono" else COR["osso"]
        reto = curvo = traco = sinal = c
        miolo = "none"
    else:
        escuro = tema == "escuro"
        reto = COR["sedimento"] if escuro else COR["sedimento_suave"]
        curvo = COR["sedimento_suave"] if escuro else COR["sedimento"]
        traco = COR["sedimento_suave"] if escuro else COR["sedimento"]
        sinal = COR["sinal"]
        miolo = COR["osso"] if escuro else COR["pergaminho"]
    p = [f'<g transform="translate({x} {y}) scale({escala})">']
    if fundo and not mono:
        p.append(f'<rect width="200" height="200" fill="{COR["carbono"] if tema == "escuro" else COR["pergaminho"]}"/>')
    p.append(f'<path d="M{XC} {X0 - 6}V{X1 + 6}" stroke="{traco}" stroke-width="3.1" stroke-dasharray="3.1 6.2" fill="none"/>')
    for i, yy in enumerate(YS):
        if i == I_SINAL:
            continue
        cor = curvo if i in DESVIO else reto
        p.append(f'<path d="{_linha(yy, DESVIO.get(i, 0))}" stroke="{cor}" stroke-width="3.1" stroke-linecap="round" fill="none"/>')
    p.append(f'<path d="{_linha(YS[I_SINAL], DESVIO[I_SINAL])}" stroke="{sinal}" stroke-width="5.7" stroke-linecap="round" fill="none"/>')
    p.append(f'<circle cx="{XC}" cy="{YS[I_SINAL]}" r="5.2" fill="{miolo}" stroke="{sinal}" stroke-width="4.7"/>')
    p.append("</g>")
    return "".join(p)


class Texto:
    """Converte texto em contorno SVG com uma fonte do fontsource (woff)."""

    def __init__(self, caminho: Path):
        self.f = TTFont(str(caminho))
        self.gs = self.f.getGlyphSet()
        self.cmap = self.f.getBestCmap()
        self.upm = self.f["head"].unitsPerEm
        self.cap = getattr(self.f["OS/2"], "sCapHeight", 0) or 0.7 * self.upm

    def largura(self, s: str, tam: float, espaco: float = 0) -> float:
        hm = self.f["hmtx"].metrics
        w = sum(hm[self.cmap[ord(ch)]][0] for ch in s) * tam / self.upm
        return w + espaco * (len(s) - 1)

    def caminhos(self, s: str, tam: float, x: float, base: float, espaco: float = 0) -> list[str]:
        k = tam / self.upm
        hm = self.f["hmtx"].metrics
        out = []
        for ch in s:
            g = self.cmap[ord(ch)]
            pen = SVGPathPen(self.gs)
            self.gs[g].draw(TransformPen(pen, (k, 0, 0, -k, x, base)))
            out.append(pen.getCommands())
            x += hm[g][0] * k + espaco
        return out


def svg(w: float, h: float, corpo: str, titulo: str) -> str:
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}" width="{w:g}" height="{h:g}" '
            f'role="img" aria-label="{titulo}"><title>{titulo}</title>{corpo}</svg>\n')


def main(dir_fontes: Path, saida: Path) -> None:
    arch = Texto(dir_fontes / "fontsource-archivo/files/archivo-latin-800-normal.woff")
    mono = Texto(dir_fontes / "fontsource-ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff")
    saida.mkdir(parents=True, exist_ok=True)

    def grava(nome: str, conteudo: str) -> None:
        (saida / nome).write_text(conteudo, encoding="utf-8")

    for tema in ("escuro", "claro", "mono-carbono", "mono-osso"):
        grava(f"isotipo-{tema}.svg", svg(200, 200, isotipo(tema), "Sonda — isótipo"))
    for tema in ("escuro", "claro"):
        grava(f"isotipo-{tema}-fundo.svg", svg(200, 200, isotipo(tema, fundo=True), "Sonda — isótipo"))

    # wordmark: altura de maiúscula 120
    TAM = 120 / arch.cap * arch.upm
    ESP_W = TAM * 0.02
    larg_w = arch.largura(NOME, TAM, ESP_W)

    def wordmark(x: float, base: float, tema: str) -> str:
        cor_txt = {"escuro": COR["osso"], "claro": COR["carbono"], "mono-carbono": COR["carbono"], "mono-osso": COR["osso"]}[tema]
        cor_o = COR["sinal"] if not tema.startswith("mono") else cor_txt
        ps = arch.caminhos(NOME, TAM, x, base, ESP_W)
        return "".join(f'<path d="{d}" fill="{cor_o if i == 1 else cor_txt}"/>' for i, d in enumerate(ps))

    def assinatura(x: float, base: float, largura: float, tema: str, tam: float = 15.5) -> str:
        cor = {"escuro": COR["sedimento_suave"], "claro": COR["sedimento"], "mono-carbono": COR["carbono"], "mono-osso": COR["osso"]}[tema]
        bruto = mono.largura(ASSINATURA, tam)
        esp = (largura - bruto) / (len(ASSINATURA) - 1)
        return "".join(f'<path d="{d}" fill="{cor}"/>' for d in mono.caminhos(ASSINATURA, tam, x, base, esp))

    for tema in ("escuro", "claro", "mono-carbono", "mono-osso"):
        fundo = None  # assinaturas transparentes: o tema diz para qual fundo cada uma serve
        # horizontal com assinatura: isótipo 200, respiro 40, wordmark; assinatura sob o wordmark
        P = 40
        W, H = P + 200 + 44 + larg_w + P, 200 + 2 * P
        base = P + 100 + 60 - 8
        corpo = (f'<rect width="{W:g}" height="{H:g}" fill="{fundo}"/>' if fundo else "")
        corpo += isotipo(tema, x=P, y=P) + wordmark(P + 244, base, tema) + assinatura(P + 246, base + 44, larg_w - 4, tema)
        grava(f"assinatura-horizontal-{tema}.svg", svg(round(W), H, corpo, "Sonda — Observatório de Dados e Políticas do Audiovisual"))
        # horizontal sem assinatura (uso pequeno)
        corpo = (f'<rect width="{W:g}" height="{H:g}" fill="{fundo}"/>' if fundo else "")
        corpo += isotipo(tema, x=P, y=P) + wordmark(P + 244, P + 160, tema)
        grava(f"wordmark-horizontal-{tema}.svg", svg(round(W), H, corpo, "Sonda"))
        # vertical: isótipo centrado sobre o wordmark e a assinatura
        Wv = larg_w + 2 * P
        Hv = P + 260 + 24 + 120 + 44 + 4 + P
        corpo = (f'<rect width="{Wv:g}" height="{Hv:g}" fill="{fundo}"/>' if fundo else "")
        corpo += isotipo(tema, x=(Wv - 260) / 2, y=P, escala=1.3)
        bw = P + 260 + 24 + 120
        corpo += wordmark(P, bw, tema)
        corpo += assinatura(P + 2, bw + 40, larg_w - 4, tema, tam=13)
        grava(f"assinatura-vertical-{tema}.svg", svg(round(Wv), Hv, corpo, "Sonda — Observatório de Dados e Políticas do Audiovisual"))

    # favicon: isótipo em quadrado Carbono de cantos arredondados, traço reforçado para tamanhos pequenos
    fav = (f'<rect width="200" height="200" rx="36" fill="{COR["carbono"]}"/>'
           + isotipo("escuro", x=-8, y=-8, escala=1.08).replace('stroke-width="3.1"', 'stroke-width="5"').replace('stroke-width="5.7"', 'stroke-width="9"'))
    grava("favicon.svg", svg(200, 200, fav, "Sonda"))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))

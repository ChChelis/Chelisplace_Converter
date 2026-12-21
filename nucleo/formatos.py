"""Formatos de folha (A3 e A4): grade de slots, margem da folha e sangria que sobra entre as cartas.

REGRA: a imagem do slot (816x1110 px, 300 dpi) NUNCA muda de tamanho, em nenhum formato ou margem. A margem só
decide onde a grade fica e, quando não cabe, quanto da sangria (a parte da imagem além da faca) é sacrificada:
cada imagem é recortada (fica branco) na linha do meio entre a sua faca e a vizinha, ou na margem da folha.

O A3 (3x6, 3508x4961) continua exatamente como era em montagem.py: sem margem, grade a partir de (0, 0).
O A4 (4x2 = 8 cartas em pé, paisagem 3508x2480, sem texto lateral) tem margem padrão de 10 mm; acima de ≈10,3 mm a sangria começa a ser sacrificada.
"""
from dataclasses import dataclass

MM_PX = 300 / 25.4                 # pixels por milímetro a 300 dpi
IMAGEM = (816, 1110)               # imagem do slot em pé (carta 744x1040 + sangria)
CORTE = (752.4, 1041.6)            # linha de corte (centro do traço) da faca A3 real (000 - FACA_UNICA.pdf), em pé, medida em dez/2026
RAIO_CORTE = 36.5                  # raio das quinas (centro do traço), px
TRACO_PX = 2.48                    # espessura do traço da faca real (≈0,6 pt)
SANGRIA_MIN_PX = MM_PX              # abaixo de 1 mm além da faca o aviso fica vermelho; configurável
FOLGA_CORTE_MIN_PX = 6             # menos que isso entre duas facas (≈0,5 mm) não dá para cortar


@dataclass(frozen=True)
class Formato:
    nome: str
    pagina: tuple          # (largura, altura) em px
    colunas: int
    linhas: int
    passo: tuple           # passo ideal (x, y) entre slots, já com a imagem girada
    girar: int = 90
    centralizar: bool = False
    texto_lateral: bool = False
    margem_mm: tuple = (0, 0, 0, 0)   # padrão (cima, baixo, esquerda, direita)
    corte_extra_mm: tuple = (0, 0)    # quanto a faca cresce além de CORTE, em mm (largura total, altura total), carta em pé

    @property
    def por_pagina(self):
        return self.colunas * self.linhas

    def _gira(self, dims):
        return (dims[1], dims[0]) if self.girar % 180 else tuple(dims)

    @property
    def imagem(self):
        return self._gira(IMAGEM)

    @property
    def corte(self):
        ex, ey = self.corte_extra_mm
        return self._gira((CORTE[0] + ex * MM_PX, CORTE[1] + ey * MM_PX))


FORMATOS = {
    "A3": Formato("A3", (3508, 4961), 3, 6, (1111, 828.6), texto_lateral=True),
    # A4 paisagem: 8 cartas em pé (4x2), como o PSD antigo; sem texto lateral. Margem padrão 10 mm (limite da sangria completa ≈ 10,3 mm).
    # Faca do foil maior que a do A3 (pedido do Chelis, 20/12/2026): +1 mm na largura (0,5 mm em cada lateral) e +1 mm na altura
    # (0,5 mm em cima e embaixo), para o corte pegar o foil que descasca na limpeza. A imagem e o A3 não mudam.
    "A4": Formato("A4", (3508, 2480), 4, 2, (828.6, 1111), girar=0, centralizar=True, margem_mm=(10, 10, 10, 10), corte_extra_mm=(1, 1)),
}


def mm_para_px(mm):
    return mm * MM_PX


def px_para_mm(px):
    return px / MM_PX


def _eixo(n, tam, passo_ideal, comp, m0, centralizar):
    """(início da primeira imagem, passo) num eixo com `comp` px úteis a partir de m0."""
    necessario = (n - 1) * passo_ideal + tam
    if necessario <= comp:
        return m0 + ((comp - necessario) / 2 if centralizar else 0), passo_ideal
    return m0, (comp - tam) / (n - 1)


def grade(formato, margens_mm=None):
    """Posição de cada slot e a sangria que sobra. margens_mm = (cima, baixo, esquerda, direita); None usa o padrão.

    Devolve dict com 'slots' (lista na ordem de preenchimento: linha a linha), 'passo', 'nivel' e 'avisos'.
    Cada slot: 'pos' (canto da imagem), 'corte' (x0,y0,x1,y1 da faca), 'recorte' (x0,y0,x1,y1 do que se imprime da imagem).
    nivel: 'completa' (nada sacrificado), 'reduzida', 'baixa' (menos de SANGRIA_MIN_PX além da faca) ou 'invalida'.
    """
    f = formato
    cima, baixo, esq, dir_ = (mm_para_px(m) for m in (margens_mm if margens_mm is not None else f.margem_mm))
    W, H = f.pagina
    iw, ih = f.imagem
    cw, ch = f.corte
    nat_x, nat_y = (iw - cw) / 2, (ih - ch) / 2      # sangria natural além da faca (px) em cada eixo
    x0, px = _eixo(f.colunas, iw, f.passo[0], W - esq - dir_, esq, f.centralizar)
    y0, py = _eixo(f.linhas, ih, f.passo[1], H - cima - baixo, cima, f.centralizar)
    slots = []
    retida_x = retida_y = float("inf")
    invalida = False
    for i in range(f.por_pagina):
        l, c = divmod(i, f.colunas)
        ix, iy = x0 + c * px, y0 + l * py
        cx0, cy0 = ix + (iw - cw) / 2, iy + (ih - ch) / 2
        cx1, cy1 = cx0 + cw, cy0 + ch
        # folga disponível entre a faca e o vizinho (metade do vão) ou a margem da folha
        esqv = min(nat_x, (px - cw) / 2) if c else min(nat_x, cx0 - esq)
        dirv = min(nat_x, (px - cw) / 2) if c < f.colunas - 1 else min(nat_x, W - dir_ - cx1)
        topv = min(nat_y, (py - ch) / 2) if l else min(nat_y, cy0 - cima)
        botv = min(nat_y, (py - ch) / 2) if l < f.linhas - 1 else min(nat_y, H - baixo - cy1)
        if min(esqv, dirv, topv, botv) < 0:
            invalida = True
        retida_x = min(retida_x, esqv, dirv)
        retida_y = min(retida_y, topv, botv)
        rec = (cx0 - max(esqv, 0), cy0 - max(topv, 0), cx1 + max(dirv, 0), cy1 + max(botv, 0))
        rec = (max(rec[0], esq), max(rec[1], cima), min(rec[2], W - dir_), min(rec[3], H - baixo))
        slots.append(dict(pos=(round(ix), round(iy)), corte=(cx0, cy0, cx1, cy1), recorte=rec))
    gap_x = px - cw if f.colunas > 1 else float("inf")
    gap_y = py - ch if f.linhas > 1 else float("inf")
    avisos = []
    if invalida or min(gap_x, gap_y) < FOLGA_CORTE_MIN_PX:
        nivel = "invalida"
        avisos.append("A margem não deixa espaço: a faca sai da área útil da folha ou duas facas ficam coladas (a carta seria cortada).")
    elif min(retida_x, retida_y) < SANGRIA_MIN_PX:
        nivel = "baixa"
    elif retida_x < nat_x - 0.5 or retida_y < nat_y - 0.5:
        nivel = "reduzida"
    else:
        nivel = "completa"
    if nivel in ("reduzida", "baixa"):
        avisos.append(
            f"A margem faz a sangria além da faca cair de {px_para_mm(min(nat_x, nat_y)):.1f} mm para "
            f"{px_para_mm(min(retida_x, retida_y)):.1f} mm (as cartas e o tamanho das imagens não mudam; o que passa disso fica branco)."
            + (" Abaixo de 1 mm o corte já não tem folga." if nivel == "baixa" else ""))
    return dict(slots=slots, passo=(px, py), nivel=nivel, avisos=avisos, margens_px=(cima, baixo, esq, dir_),
                retida_mm=(px_para_mm(retida_x), px_para_mm(retida_y)), natural_mm=(px_para_mm(nat_x), px_para_mm(nat_y)),
                vao_corte_mm=(px_para_mm(gap_x), px_para_mm(gap_y)))

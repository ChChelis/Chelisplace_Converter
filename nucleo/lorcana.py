"""Lorcana: prepara a imagem do Lorcast para o slot (816x1110, 300 dpi) e monta o XML equivalente da lista.

A imagem "full" do Lorcast (1468x2048, ~590 dpi) não traz sangria nem transparência: a sangria é toda gerada por `sangria.corrigir`
(modo "preto" nas cartas com borda preta, "borda" nas de arte até a margem), seguida de nitidez média (decisão do Chelis, dez/2026).
A página do Lorcana sai SEM o ajuste de Níveis do Magic (`montagem.renderizar(niveis=None)`).
"""
import io
from xml.sax.saxutils import escape

from PIL import Image, ImageFilter

from . import sangria

RARIDADES_ARTE_TOTAL = {"enchanted", "iconic", "epic"}   # arte até a margem: a sangria estende a borda; as demais têm moldura preta
NITIDEZ = {"nenhuma": None, "leve": (0.8, 50), "media": (0.9, 70), "forte": (1.0, 90)}   # (raio px, percentual) do UnsharpMask


def modo_sangria(raridade):
    return "borda" if str(raridade or "").strip().lower() in RARIDADES_ARTE_TOTAL else "preto"


def nitidez(img, nivel="media"):
    """Máscara de nitidez só no RGB (o alfa fica como está). Nível desconhecido é erro, não 'nenhuma' calada."""
    if nivel not in NITIDEZ:
        raise ValueError(f"nitidez desconhecida: {nivel}")
    p = NITIDEZ[nivel]
    if p is None:
        return img
    alfa = img.getchannel("A") if img.mode == "RGBA" else None
    rgb = img.convert("RGB").filter(ImageFilter.UnsharpMask(radius=p[0], percent=p[1], threshold=0))
    if alfa is not None:
        rgb.putalpha(alfa)
    return rgb


def preparar_carta(origem, raridade="", nivel="media", modo=None):
    """origem: bytes (ou caminho) da imagem do Lorcast. Devolve os bytes do PNG 816x1110 RGB, 300 dpi."""
    img = sangria.corrigir(origem, modo or modo_sangria(raridade))
    img = nitidez(img, nivel).convert("RGB")
    saida = io.BytesIO()
    img.save(saida, "PNG", dpi=(sangria.DPI, sangria.DPI))
    return saida.getvalue()


def xml_da_lista(cartas, titulo="Lorcana"):
    """XML no formato do MPC (frentes com <id>, <slots>, <name>) para a Checagem e a Montagem lerem como as de Magic.
    cartas: [{"id": "crd_…", "nome": "Elsa - Spirit of Winter", "qtd": 2}], na ordem do pedido; o ID da carta no Lorcast é o ID do arquivo."""
    slot, itens = 0, []
    for c in cartas:
        n = int(c["qtd"])
        slots = ",".join(str(slot + i) for i in range(n))
        slot += n
        itens.append(f"<card><id>{escape(c['id'])}</id><slots>{slots}</slots><name>{escape(c['nome'])}</name><query>{escape(c['nome'].lower())}</query></card>")
    return f'<?xml version="1.0" encoding="utf-8"?><order><details><quantity>{slot}</quantity><title>{escape(titulo)}</title></details><fronts>{"".join(itens)}</fronts><backs></backs></order>'

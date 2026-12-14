"""Folha de teste das 4 receitas (1 a 4) do foil (A4 foil, layout real de produção: paisagem, 4x2, cartas em pé, margens uniformes de 10 mm, sem marcas na arte; o número da receita fica na margem branca, fora da faca).

    python experimentos/holografico/gerar_folha_receitas.py --oculus a.png --carta2 b.png

Linha de cima: carta 1 (Oculus) nas receitas 1, 2, 3, 4 (esquerda para a direita).
Linha de baixo: carta 2 nas receitas 4, 3, 2, 1 (ordem invertida: cada receita aparece em duas colunas diferentes, para o efeito da
posição na folha e das listras do holo não se confundir com o da receita).
O número impresso em cada carta é o NÚMERO DA RECEITA (1 padrão; 2 = 2 em 1; 3 = teste escuro; 4 = mate: preto leve nos verdes/azuis claros).
Saída em experimentos/holografico/folha_receitas/: folha_receitas_A4_cmyk.pdf (só CMYK), previa_mapa.png (conferência), mapa_folha_receitas.md/json.
Mesmo caminho do site (nucleo/foil_cor.py + Níveis).
"""
import argparse, json, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ))
from nucleo import foil_cor, formatos, montagem  # noqa: E402

RECEITAS = {1: "misto", 2: "misto_preto", 3: "misto_preto_escuro", 4: "misto_preto_mate"}
LINHAS = [("carta 1 (Abhorrent Oculus)", [1, 2, 3, 4]), ("carta 2 (runas, HOC 0096)", [4, 3, 2, 1])]


def carta(origem):
    with Image.open(origem) as im:
        return im.convert("RGB").resize((816, 1110), Image.LANCZOS)


def fonte(px):
    for c in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", r"C:\Windows\Fonts\arialbd.ttf"):
        try:
            return ImageFont.truetype(c, px)
        except OSError:
            continue
    return ImageFont.load_default(px)


def montar(cartas, saida):
    f = formatos.FORMATOS["A4"]
    g = formatos.grade(f, (10, 10, 10, 10))
    pagina = Image.new("RGB", f.pagina, "white")
    mapa_preto = np.zeros((f.pagina[1], f.pagina[0]), np.float32)
    mapa_mate = np.zeros_like(mapa_preto)
    mapa, slot = {}, 0
    for nome, ordem in LINHAS:
        for r in ordem:
            s = g["slots"][slot]
            ix, iy = s["pos"]
            x0, y0, x1, y1 = (round(t) for t in s["recorte"])
            rec = RECEITAS[r]
            im = foil_cor.tratar(cartas[nome], rec)
            x0, y0 = max(x0, ix), max(y0, iy)
            x1, y1 = min(x1, ix + im.width), min(y1, iy + im.height)
            pagina.paste(im.crop((x0 - ix, y0 - iy, x1 - ix, y1 - iy)), (x0, y0))
            mapa_preto[y0:y1, x0:x1] = (foil_cor.RECEITAS[rec] or {}).get("preto_frio", 0.0)
            mapa_mate[y0:y1, x0:x1] = (foil_cor.RECEITAS[rec] or {}).get("preto_mate", 0.0)
            mapa[str(slot + 1)] = dict(carta=nome, receita=r, nome_receita=rec, pos=(ix, iy))
            slot += 1
    pagina = montagem.aplicar_niveis(pagina)
    # Números da receita FORA da faca e fora da arte: na margem branca de cima (linha 1) e de baixo (linha 2), centrados em cada carta.
    # A faca (faca_a4.pdf) fica dentro do recorte da carta, então a margem está a >= 30 pt do corte.
    d = ImageDraw.Draw(pagina)
    ft = fonte(90)
    H = f.pagina[1]
    for n, m in mapa.items():
        ix, iy = m["pos"]
        cx = ix + 828.6 / 2
        cy = (g["slots"][0]["recorte"][1] / 2) if int(n) <= 4 else (H + g["slots"][4]["recorte"][3]) / 2
        d.text((cx, cy), str(m["receita"]), fill=(0, 0, 0), font=ft, anchor="mm")
    mark = pagina.copy()      # só para conferência: faca em rosa por cima
    dm = ImageDraw.Draw(mark)
    for s_ in g["slots"]:
        x0, y0, x1, y1 = s_["recorte"]
        dm.rectangle((x0, y0, x1, y1), outline=(0, 160, 255), width=3)
    saida.mkdir(parents=True, exist_ok=True)
    foil_cor.exportar_pdf_cmyk(pagina, saida / "folha_receitas_A4_cmyk.pdf", mapa_preto=mapa_preto, preto_mate=mapa_mate)
    mark.resize((1754, 1240)).save(saida / "previa_mapa.png")
    return mapa


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--oculus", required=True); ap.add_argument("--carta2", required=True)
    ap.add_argument("--saida", default=str(Path(__file__).parent / "folha_receitas"))
    a = ap.parse_args()
    cartas = {LINHAS[0][0]: carta(a.oculus), LINHAS[1][0]: carta(a.carta2)}
    saida = Path(a.saida)
    mapa = montar(cartas, saida)
    (saida / "mapa_folha_receitas.json").write_text(json.dumps(dict(receitas=RECEITAS, slots=mapa), ensure_ascii=False, indent=2), encoding="utf-8")
    md = ["# Folha de teste das 4 receitas (1 a 4)\n", "O número impresso em cada carta é o número da receita: 1 padrão, 2 = 2 em 1, 3 = teste escuro, 4 = mate.\n",
          "| Slot | Posição | Carta | Receita |", "|---|---|---|---|"]
    for n, m in mapa.items():
        l, c = divmod(int(n) - 1, 4)
        md.append(f"| {n} | linha {l + 1}, coluna {c + 1} | {m['carta']} | {m['receita']} ({m['nome_receita']}) |")
    (saida / "mapa_folha_receitas.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("ok:", saida)


if __name__ == "__main__":
    main()

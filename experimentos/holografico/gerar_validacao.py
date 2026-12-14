"""Folha de validação (A4 foil, layout real de produção: paisagem, 4x2, cartas em pé) para cartas frias e escuras.

    python experimentos/holografico/gerar_validacao.py --oculus caminho1.png --salt caminho2.jpg

Duas artes x 4 variantes, as variantes embaralhadas em cada linha (a posição na folha e as listras do holo não favorecem ninguém):
  A referência (sem tratamento, só a conversão CMYK)      B misto por tom (6+8)
  C misto + preto nas cores frias escuras                 D misto + preto frio + escurecer as cores frias
Saída em experimentos/holografico/validacao/: validacao_A4_cmyk.pdf, validacao_A4_rgb.pdf, previa_*.png, mapa_validacao.json/.md.
Usa o mesmo caminho do site (nucleo/foil_cor.py e montagem.aplicar_niveis). Não altera o nucleo.
"""
import argparse, json, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ))
from nucleo import foil_cor, formatos, montagem  # noqa: E402

VARIANTES = {"A": "referencia", "B": "misto", "C": "misto_preto", "D": "misto_preto_escuro"}
# ordem embaralhada de cada linha (fixa, para o mapa ser reproduzível)
LINHAS = [("Abhorrent Oculus", ["C", "A", "D", "B"]), ("Salt Vampire", ["B", "D", "A", "C"])]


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
    mapa = {}
    slot = 0
    for (nome, ordem) in LINHAS:
        for v in ordem:
            s = g["slots"][slot]
            ix, iy = s["pos"]
            x0, y0, x1, y1 = (round(t) for t in s["recorte"])
            rec = VARIANTES[v]
            im = foil_cor.tratar(cartas[nome], rec)
            x0, y0 = max(x0, ix), max(y0, iy)
            x1, y1 = min(x1, ix + im.width), min(y1, iy + im.height)
            pagina.paste(im.crop((x0 - ix, y0 - iy, x1 - ix, y1 - iy)), (x0, y0))
            mapa_preto[y0:y1, x0:x1] = foil_cor.RECEITAS[rec].get("preto_frio", 0.0) if foil_cor.RECEITAS[rec] else 0.0
            mapa[str(slot + 1)] = dict(arte=nome, variante=v, receita=rec, pos=(ix, iy))
            slot += 1
    pagina = montagem.aplicar_niveis(pagina)             # Níveis de produção, na página inteira, como no site
    d = ImageDraw.Draw(pagina)                           # numeração (caixa branca sem tinta + dígito) no canto da sangria de cada carta
    ft = fonte(30)
    for n, m in mapa.items():
        ix, iy = m["pos"]
        d.rectangle((ix + 3, iy + 3, ix + 33, iy + 36), fill=(255, 255, 255))
        d.text((ix + 18, iy + 20), n, fill=(0, 0, 0), font=ft, anchor="mm")
    d.polygon([(60, 100), (95, 30), (130, 100), (108, 100), (108, 118), (82, 118), (82, 100)], fill=(0, 0, 0))   # seta TOPO
    d.text((165, 75), "TOPO / UP", fill=(0, 0, 0), font=fonte(36), anchor="lm")
    saida.mkdir(parents=True, exist_ok=True)
    montagem.exportar_pdf(pagina, saida / "validacao_A4_rgb.pdf")
    foil_cor.exportar_pdf_cmyk(pagina, saida / "validacao_A4_cmyk.pdf", mapa_preto=mapa_preto)
    pagina.resize((1754, 1240)).save(saida / "previa_rgb.png")
    return mapa


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--oculus", required=True); ap.add_argument("--salt", required=True)
    ap.add_argument("--saida", default=str(Path(__file__).parent / "validacao"))
    a = ap.parse_args()
    cartas = {"Abhorrent Oculus": carta(a.oculus), "Salt Vampire": carta(a.salt)}
    saida = Path(a.saida)
    mapa = montar(cartas, saida)
    (saida / "mapa_validacao.json").write_text(json.dumps(dict(variantes=VARIANTES, slots=mapa), ensure_ascii=False, indent=2), encoding="utf-8")
    md = ["# Mapa da folha de validação (não olhe antes de votar)\n", "Variantes: A referência · B misto por tom (6+8) · C misto + preto nas cores frias · D misto + preto frio + escurecer frias.\n",
          "| Slot | Posição | Arte | Variante |", "|---|---|---|---|"]
    for n, m in mapa.items():
        l, c = divmod(int(n) - 1, 4)
        md.append(f"| {n} | linha {l + 1}, coluna {c + 1} | {m['arte']} | {m['variante']} ({m['receita']}) |")
    (saida / "mapa_validacao.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("ok:", saida)


if __name__ == "__main__":
    main()

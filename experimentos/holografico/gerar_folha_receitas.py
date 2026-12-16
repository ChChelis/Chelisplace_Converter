"""Folha de teste das 4 receitas (1 a 4) do foil (A4 foil, layout real de produção: paisagem, 4x2, cartas em pé, margens uniformes de 10 mm, sem marcas, salvo um número branco pequeno na sangria preta, fora da faca).

    python experimentos/holografico/gerar_folha_receitas.py --oculus a.png --carta2 b.png

Linha de cima: carta 1 (Oculus) nas receitas 1, 2, 3, 4 (esquerda para a direita).
Linha de baixo: carta 2 nas receitas 4, 3, 2, 1 (ordem invertida: cada receita aparece em duas colunas diferentes, para o efeito da
posição na folha e das listras do holo não se confundir com o da receita).
O número impresso em cada carta é o NÚMERO DA RECEITA (1 padrão; 2 = 2 em 1; 3 = teste escuro; 4 = mate: preto leve nos verdes/azuis claros).
Saída em experimentos/holografico/folha_receitas/: folha_receitas_A4_cmyk.pdf (só CMYK), previa.png, mapa_folha_receitas.md/json.
Mesmo caminho do site (nucleo/foil_cor.py + Níveis).
"""
import argparse, json, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ))
from nucleo import foil_cor, formatos, montagem  # noqa: E402

# a receita 4 (mate) NÃO está no site (teste impresso em dez/2026: sem diferença visível); fica só aqui, para reproduzir a folha
foil_cor.RECEITAS.setdefault("misto_preto_mate", dict(vibrance=0.40, curva=0.70, calor_m=0.20, calor_y=0.12, preto_frio=1.0, preto_mate=1.0))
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
    # Número da receita em BRANCO (sem tinta = prata nua) sobre a arte, na sobra de sangria FORA da faca: a faca fica 32 px (laterais) e 34 px
    # (topo e base) para dentro da borda de cada carta (medido na faca_a4.pdf do Chelis). O número vai nessa faixa, no ponto mais ESCURO
    # (preto), para o branco ler bem; o resto da arte não leva nenhuma marca.
    d = ImageDraw.Draw(pagina)
    ft = fonte(28)
    ARTE_W, ARTE_H = 816, 1110
    gray = np.asarray(pagina.convert("L"), np.float32) / 255
    for n, m in mapa.items():
        ix, iy = m["pos"]
        tw = d.textbbox((0, 0), str(m["receita"]), font=ft)           # (x0, y0, x1, y1) do dígito
        w_, h_ = tw[2] - tw[0], tw[3] - tw[1]
        melhor = None
        # quinas da carta: ali a faca arredonda e a folga até ela é a maior (~2 mm), contra ~0,6 mm no meio da faixa
        for lado_y in ("topo", "base"):
            for dx in (5, ARTE_W - 5 - w_):
                x0 = ix + dx
                y0 = iy + 5 if lado_y == "topo" else iy + ARTE_H - 5 - h_
                lum = float(gray[y0 - 3:y0 + h_ + 3, x0 - 3:x0 + w_ + 3].mean())
                if melhor is None or lum < melhor[0]:
                    melhor = (lum, x0, y0, lado_y, dx)
        lum, x0, y0, lado_y, dx = melhor
        d.text((x0 - tw[0], y0 - tw[1]), str(m["receita"]), fill=(255, 255, 255), font=ft)
        m["numero"] = dict(lado=lado_y, dx=dx, luma_fundo=round(lum, 3))
    mark = pagina       # a prévia é a própria página, sem nenhuma sobreposição
    saida.mkdir(parents=True, exist_ok=True)
    foil_cor.exportar_pdf_cmyk(pagina, saida / "folha_receitas_A4_cmyk.pdf", mapa_preto=mapa_preto, preto_mate=mapa_mate)
    mark.resize((1754, 1240)).save(saida / "previa.png")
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

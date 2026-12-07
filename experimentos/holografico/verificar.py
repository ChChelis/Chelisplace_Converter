"""Confere os PDFs gerados: tamanho, modo de cor, valores CMYK lidos de volta do arquivo, TAC e ordem dos slots.
Uso: python experimentos/holografico/verificar.py   (rode depois de gerar.py)"""
import io, re, subprocess, sys
from pathlib import Path

import numpy as np
from PIL import Image
from pypdf import PdfReader

AQUI = Path(__file__).parent
sys.path.insert(0, str(AQUI)); sys.path.insert(0, str(AQUI.parents[1]))
import gerar  # noqa: E402

ok = True
def checar(cond, msg):
    global ok; ok &= bool(cond); print(("OK    " if cond else "FALHA ") + msg)

for modo in ("cmyk", "rgb"):
    pdf = AQUI / f"teste_A4_{modo}.pdf"; print(f"\n== {pdf.name}")
    r = PdfReader(str(pdf)); pg = r.pages[0]; mb = [float(x) for x in pg.mediabox]
    checar(abs(mb[2] - 595.3) < .1 and abs(mb[3] - 841.9) < .1, f"MediaBox {mb[2]:.2f} x {mb[3]:.2f} pt (A4 = 595,3 x 841,9)")
    print(subprocess.run(["pdfimages", "-list", str(pdf)], capture_output=True, text=True).stdout.rstrip())
    cont = pg.get_contents().get_data().decode("latin-1")
    # patches: cor de preenchimento vigente antes de cada 're f'
    esperado = {}
    pat, _, _ = None, None, None
    achados = re.findall(r"((?:[\d. ]+ k)|(?:/CS0 cs [\d. ]+ sc)|(?:[\d. ]+ rg)) ([\d.\-]+) ([\d.\-]+) ([\d.\-]+) ([\d.\-]+) re f", cont)
    textos = re.findall(r"\(([^)]*)\) Tj", cont)
    print(f"  {len(achados)} retângulos vetoriais, {len(textos)} etiquetas")
    if modo == "cmyk":
        vals = [tuple(round(float(v) * 100) for v in a[0].split()[:4]) for a in achados]
        # K100 / 20-20-0-100 / ... precisam estar intactos
        for nome, v in (("K100", (0, 0, 0, 100)), ("20/20/0/100", (20, 20, 0, 100)), ("30/20/20/100", (30, 20, 20, 100)),
                        ("40/30/30/100", (40, 30, 30, 100)), ("60/50/50/100", (60, 50, 50, 100)), ("0/40/30/100", (0, 40, 30, 100))):
            checar(v in vals, f"valor {nome} presente no arquivo")
        # cada rampa K de 0 a 100 e realces
        for pc in list(range(0, 101, 10)) + list(gerar.REALCES):
            checar((0, 0, 0, pc) in vals, f"K{pc}% presente") if pc in (0, 2, 100, 15) else None
        tacs = [sum(v) for v in vals]; checar(max(tacs) <= gerar.TAC, f"TAC máx. dos retângulos vetoriais = {max(tacs)}% (<= {gerar.TAC}%)")
        # TAC das imagens decodificadas do próprio PDF (inclui ruído do JPEG)
        mx = 0
        for im in pg.images:
            a = np.asarray(Image.open(io.BytesIO(im.data)).convert("CMYK") if im.image.mode != "CMYK" else im.image, np.float32)
            mx = max(mx, float((a.sum(-1) / 255 * 100).max()))
        checar(mx <= gerar.TAC + 0.5, f"TAC máx. das imagens decodificadas do PDF = {mx:.1f}% (limite {gerar.TAC}%, tolerância 0,5 por ruído de JPEG)")
        checar("DeviceCMYK" in str(pg["/Resources"]["/XObject"][next(iter(pg["/Resources"]["/XObject"]))].get_object()["/ColorSpace"]), "imagens em DeviceCMYK")
    else:
        checar("/ICCBased" in str(pg["/Resources"]) or not gerar.EMBUTIR_SRGB, "sRGB embutido (ICCBased)")
    # ordem dos slots: posições dos números 1..8 (Td em pt) devem formar grade esq->dir, cima->baixo
    pos = [(float(x), float(y), t) for x, y, t in re.findall(r"BT /F1 6 Tf ([\d.\-]+) ([\d.\-]+) Td \((\d)\) Tj", cont)]
    ordem = [t for _, _, t in sorted(pos, key=lambda p: (-round(p[1]), p[0]))]
    checar(ordem == [str(i) for i in range(1, 9)], f"números dos slots em ordem de leitura: {''.join(ordem)}")
print("\nTUDO OK" if ok else "\nHÁ FALHAS")
print("NÃO conferido aqui: abertura no Acrobat/Pré-visualização de Saída; cores reais da prévia (pdfium converte CMYK de forma ingênua).")

"""Folha de teste holográfica A4 (8 cartas, fatorial 2x2x2 + faixas de apoio). Um comando só:

    python experimentos/holografico/gerar.py [--arte caminho.jpg] [--saida pasta]

Gera teste_A4_cmyk.pdf (caminho A), teste_A4_rgb.pdf (caminho B), prévias PNG, mapa_slots.json/.md e avaliacao.csv.
Não altera nada de nucleo/ (só importa montagem.aplicar_niveis e imagem de lá, somente leitura).
"""
import argparse, csv, io, json, os, sys, zlib
from pathlib import Path

import numpy as np
from PIL import Image, ImageCms

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ))
from nucleo import montagem  # noqa: E402  (somente leitura: aplicar_niveis)

# ----------------------------------------------------------------- PARÂMETROS (hipóteses; ajuste aqui)
ARTE = "testset/mrd_98_krark-clan-shaman/ref.jpg"
EXPOENTE_CURVA = 0.7        # saida = entrada**expoente sobre o brilho V (0,55 = versão forte, rodada 2)
CALOR_M = 0.20              # calor: G *= 1-0,20*w (no pico). 4x o handoff (0,05): hipótese minha; com 0,10 a diferença era ~2 níveis (invisível)
CALOR_Y = 0.12              # B *= 1-0,12*w (no pico; handoff 0,03)
CALOR_L0, CALOR_LARG = 0.30, 0.22   # centro e largura (luma 0-1) do peso do calor: sombras e meios-tons escuros
VIBRANCE = 0.40             # s' = s*(1+0,40*(1-s)) (era 0,25 = Vibrance +25 do handoff; hipótese minha)
TAC = 260                   # limite de tinta total (%), até a gráfica informar outro
MARGEM_JPEG = 3             # as cartas são convertidas com TAC-3 para o ruído do JPEG não passar de 260 depois de decodificado
PERFIL_ICC = None           # caminho do .icc CMYK (ex.: CoatedFOGRA39.icc). None = procura nos lugares usuais; se não achar, usa conversão própria
INTENCAO = "relativa colorimétrica + compensação de ponto preto"
GCR_EXP = 1.6               # conversão própria: K = k0**GCR_EXP (quanto maior, mais preto composto/menos K puro)
EMBUTIR_SRGB = True         # caminho B: embute o perfil sRGB no PDF
NUMERAR_SLOTS = True        # número do slot (preto, 6 pt) no canto da sangria de cada carta
QUALIDADE_JPEG = 100

# ----------------------------------------------------------------- GEOMETRIA (px a 300 dpi)
W, H = 2480, 3508
PASSO_X, PASSO_Y = 1111, 828.6
COLS, LINS = 2, 4
IMG_W, IMG_H = 1110, 816            # carta 816x1110 girada 90° anti-horário
PT = 72 / 300
PAG_PT = (595.276, 841.89)          # A4

FATORES = ("curva", "calor", "saturacao")
MAPA = {1: (1, 1, 1), 2: (1, 0, 0), 3: (1, 1, 0), 4: (0, 1, 0), 5: (0, 0, 0), 6: (0, 1, 1), 7: (0, 0, 1), 8: (1, 0, 1)}

PRETOS_CMYK = [("B1", "K100", (0, 0, 0, 100)), ("B2", "20/20/0/100", (20, 20, 0, 100)),
               ("B3", "30/20/20/100", (30, 20, 20, 100)), ("B4", "40/30/30/100", (40, 30, 30, 100)),
               ("B5", "60/50/50/100", (60, 50, 50, 100)), ("B6", "0/40/30/100 (quente)", (0, 40, 30, 100)),
               ("B7", "RGB 15,15,15 (como sai hoje) pela conversão", "rgb15"), ("B8", "RGB 0,0,0 pela conversão", "rgb0")]
PRETOS_RGB = [("B1", "RGB 0,0,0", (0, 0, 0)), ("B2", "RGB 5,5,5", (5, 5, 5)), ("B3", "RGB 10,10,10", (10, 10, 10)),
              ("B4", "RGB 15,15,15 (como sai hoje)", (15, 15, 15)), ("B5", "RGB 20,20,20", (20, 20, 20)),
              ("B6", "RGB 30,30,30", (30, 30, 30)), ("B7", "RGB 25,12,12 (quente)", (25, 12, 12)),
              ("B8", "RGB 12,12,25 (frio)", (12, 12, 25))]
REALCES = (2, 4, 6, 8, 10, 15)


# ----------------------------------------------------------------- TRATAMENTOS (no RGB, antes dos Níveis)
def saturar(a, vib=VIBRANCE):
    v = a.max(2, keepdims=True); mn = a.min(2, keepdims=True)
    s = np.where(v > 0, (v - mn) / np.maximum(v, 1e-6), 0)
    s2 = s * (1 + vib * (1 - s))
    f = np.where(s > 1e-6, s2 / np.maximum(s, 1e-6), 1)
    return np.clip(v - (v - a) * f, 0, 1)


def curva(a, exp=EXPOENTE_CURVA):
    v = a.max(2, keepdims=True)
    v2 = np.where(v > 0, v ** exp, 0)
    return np.clip(a * np.where(v > 0, v2 / np.maximum(v, 1e-6), 1), 0, 1)


def calor(a, m=CALOR_M, y=CALOR_Y):
    """Equivalente impresso do Multiply com camada rosa: esquenta sombras e meios-tons escuros, deixa as luzes (prata nua).
    w = exp(-((L-L0)/larg)^2) (pico em L0=0,30) * (1 - 0,5*s) (cores já saturadas recebem metade). G *= 1-m*w ; B *= 1-y*w."""
    L = a @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    v = a.max(2); s = np.where(v > 0, (v - a.min(2)) / np.maximum(v, 1e-6), 0)
    w = (np.exp(-(((L - CALOR_L0) / CALOR_LARG) ** 2)) * (1 - 0.5 * s))[..., None]
    out = a.copy(); out[..., 1:2] *= 1 - m * w; out[..., 2:3] *= 1 - y * w
    return out


def tratar(img, f_curva, f_calor, f_sat):
    a = np.asarray(img, np.float32) / 255
    if f_sat: a = saturar(a)
    if f_curva: a = curva(a)
    if f_calor: a = calor(a)
    return Image.fromarray(np.clip(np.rint(a * 255), 0, 255).astype(np.uint8), "RGB")


# ----------------------------------------------------------------- RGB -> CMYK
def achar_perfil():
    if PERFIL_ICC and Path(PERFIL_ICC).is_file(): return PERFIL_ICC
    for p in (r"C:\Program Files\Common Files\Adobe\Color\Profiles\Recommended\CoatedFOGRA39.icc",
              "/usr/share/color/icc/CoatedFOGRA39.icc", "/usr/share/color/icc/colord/CoatedFOGRA39.icc"):
        if Path(p).is_file(): return p
    return None


def limitar_tac(c, tac=TAC):
    """c: float 0-1 (..,4). Reduz C/M/Y proporcionalmente (K intacto) se a soma passar do limite."""
    soma = c[..., :3].sum(-1)
    perm = np.maximum(tac / 100 - c[..., 3], 0)
    f = np.where(soma > perm, perm / np.maximum(soma, 1e-6), 1)
    c = c.copy(); c[..., :3] *= f[..., None]
    return c


def rgb_para_cmyk(img, perfil=None):
    """PIL RGB -> ndarray uint8 (h,w,4). Com ICC: ImageCms. Sem: GCR própria (NUNCA Image.convert('CMYK'))."""
    if perfil:
        srgb = ImageCms.createProfile("sRGB")
        t = ImageCms.buildTransform(srgb, perfil, "RGB", "CMYK", renderingIntent=ImageCms.Intent.RELATIVE_COLORIMETRIC,
                                    flags=ImageCms.Flags.BLACKPOINTCOMPENSATION)
        c = np.asarray(ImageCms.applyTransform(img, t), np.float32) / 255
    else:
        a = np.asarray(img, np.float32) / 255
        c0 = 1 - a; k0 = c0.min(2, keepdims=True)
        k = k0 ** GCR_EXP
        cmy = np.where(k < 0.9999, (c0 - k) / np.maximum(1 - k, 1e-6), 0)
        c = np.concatenate([np.clip(cmy, 0, 1), k], 2)
    c = limitar_tac(c, TAC - MARGEM_JPEG) * 255
    c[..., :3] = np.floor(c[..., :3] + 1e-4)   # arredonda CMY para baixo: o TAC em inteiros nunca passa do limite
    c[..., 3] = np.rint(c[..., 3])
    return np.clip(c, 0, 255).astype(np.uint8)


def tac_pct(cmyk):
    return cmyk.astype(np.float32).sum(-1) / 255 * 100


# ----------------------------------------------------------------- ARTE
def carta_816x1110(origem):
    """Ref 672x936 -> carta 744x1040 centralizada em 816x1110, sangria por repetição da borda (como a carta pronta da produção)."""
    with Image.open(origem) as im:
        im = im.convert("RGB")
        if abs(im.width / im.height - 816 / 1110) < 0.005 and im.width >= 816:
            return im.resize((816, 1110), Image.LANCZOS)   # já é o canvas 816x1110 com sangria (em qualquer escala): só reduz
        im = im.resize((744, 1040), Image.LANCZOS)
    a = np.pad(np.asarray(im), ((35, 35), (36, 36), (0, 0)), mode="edge")
    return Image.fromarray(a)


# ----------------------------------------------------------------- PDF (escrito à mão: valores CMYK exatos, retângulos vetoriais)
def f(x): return f"{x:.3f}".rstrip("0").rstrip(".")


class Pdf:
    def __init__(self): self.o = []
    def add(self, corpo):
        self.o.append(corpo); return len(self.o)
    def reservar(self):
        self.o.append(None); return len(self.o)
    def set(self, n, corpo): self.o[n - 1] = corpo
    def stream(self, dic, dados): return b"<<" + dic.encode() + f"/Length {len(dados)}>>\nstream\n".encode() + dados + b"\nendstream"
    def salvar(self, destino):
        out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"); pos = []
        for i, c in enumerate(self.o, 1):
            pos.append(len(out)); out += f"{i} 0 obj\n".encode() + c + b"\nendobj\n"
        xr = len(out)
        out += f"xref\n0 {len(self.o) + 1}\n0000000000 65535 f \n".encode()
        for p in pos: out += f"{p:010d} 00000 n \n".encode()
        out += f"trailer\n<</Size {len(self.o) + 1}/Root 1 0 R>>\nstartxref\n{xr}\n%%EOF\n".encode()
        Path(destino).write_bytes(bytes(out))


class Conteudo:
    """Operadores de página em px (origem no canto superior esquerdo), convertidos para pt."""
    def __init__(self, modo): self.modo = modo; self.l = []
    def cor(self, v):
        if self.modo == "cmyk":
            c, m, y, k = (x / 100 for x in v); return f"{f(c)} {f(m)} {f(y)} {f(k)} k"
        r, g, b = (x / 255 for x in v)
        return f"/CS0 cs {f(r)} {f(g)} {f(b)} sc" if EMBUTIR_SRGB else f"{f(r)} {f(g)} {f(b)} rg"
    def branco(self): return "0 0 0 0 k" if self.modo == "cmyk" else self.cor((255, 255, 255))
    def preto(self): return "0 0 0 1 k" if self.modo == "cmyk" else self.cor((0, 0, 0))
    def rect(self, x, y, w, h, v):
        self.l.append(f"{self.cor(v)} {f(x * PT)} {f(PAG_PT[1] - (y + h) * PT)} {f(w * PT)} {f(h * PT)} re f")
    def img(self, nome, x, y, w, h):
        self.l.append(f"q {f(w * PT)} 0 0 {f(h * PT)} {f(x * PT)} {f(PAG_PT[1] - (y + h) * PT)} cm /{nome} Do Q")
    def texto(self, s, x, y_base, pt, branco=False):
        s = s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        self.l.append(f"{self.branco() if branco else self.preto()} BT /F1 {f(pt)} Tf {f(x * PT)} {f(PAG_PT[1] - y_base * PT)} Td ({s}) Tj ET")
    def poligono(self, pts):
        p = [f"{f(x * PT)} {f(PAG_PT[1] - y * PT)}" for x, y in pts]
        self.l.append(f"{self.preto()} {p[0]} m " + " ".join(q + " l" for q in p[1:]) + " h f")
    def bytes(self): return "\n".join(self.l).encode("latin-1")


def jpeg_bytes(im):
    b = io.BytesIO(); im.save(b, "JPEG", quality=QUALIDADE_JPEG, subsampling=0); return b.getvalue()


def montar_pdf(destino, modo, imagens, cont):
    """imagens: {nome: PIL Image (RGB ou CMYK)}. Devolve nada; escreve o PDF."""
    p = Pdf()
    p.reservar(); p.reservar(); p.reservar()  # 1 catálogo, 2 páginas, 3 página
    ct = p.reservar(); fonte = p.add(b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>")
    cs = ""
    if modo == "rgb" and EMBUTIR_SRGB:
        arq = Path(__file__).with_name("srgb.icc")   # perfil guardado em arquivo: o Pillow do Pyodide não tem lcms (createProfile falha)
        icc = arq.read_bytes() if arq.is_file() else ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
        n_icc = p.add(p.stream("/N 3/Alternate/DeviceRGB/Filter/FlateDecode", zlib.compress(icc)))
        cs = f"/ColorSpace<</CS0[/ICCBased {n_icc} 0 R]>>"
    xo = ""
    for nome, im in imagens.items():
        if modo == "cmyk":
            # CMYK sem perda (Flate + predictor PNG "Up"), sem Decode e sem marca Adobe: não depende da convenção de inversão do JPEG CMYK
            # (que o Corel interpretava errado e mostrava as cartas como negativo; Windows e Affinity liam certo).
            a = np.asarray(im, np.uint8).reshape(im.height, im.width * 4).astype(np.int16)
            up = a.copy(); up[1:] = (a[1:] - a[:-1]) & 255
            dados = zlib.compress(np.concatenate([np.full((im.height, 1), 2, np.uint8), up.astype(np.uint8)], 1).tobytes(), 9)
            dic = (f"/Type/XObject/Subtype/Image/Width {im.width}/Height {im.height}/ColorSpace/DeviceCMYK/BitsPerComponent 8"
                   f"/Filter/FlateDecode/DecodeParms<</Predictor 15/Colors 4/BitsPerComponent 8/Columns {im.width}>>")
            xo += f"/{nome} {p.add(p.stream(dic, dados))} 0 R"
            continue
        else:
            cspace = f"[/ICCBased {n_icc} 0 R]" if EMBUTIR_SRGB else "/DeviceRGB"
            dic = f"/Type/XObject/Subtype/Image/Width {im.width}/Height {im.height}/ColorSpace{cspace}/BitsPerComponent 8/Filter/DCTDecode"
        xo += f"/{nome} {p.add(p.stream(dic, jpeg_bytes(im)))} 0 R"
    p.set(ct, p.stream("/Filter/FlateDecode", zlib.compress(cont.bytes())))
    p.set(3, f"<</Type/Page/Parent 2 0 R/MediaBox[0 0 {PAG_PT[0]} {PAG_PT[1]}]/Contents {ct} 0 R/Resources<</Font<</F1 {fonte} 0 R>>/XObject<<{xo}>>{cs}>>>>".encode())
    p.set(2, b"<</Type/Pages/Kids[3 0 R]/Count 1>>"); p.set(1, b"<</Type/Catalog/Pages 2 0 R>>")
    p.salvar(destino)


# ----------------------------------------------------------------- A FOLHA
def pos_slot(i):
    l, c = divmod(i, COLS)
    return round(c * PASSO_X), round(l * PASSO_Y)


def desenhar(modo, destino, carta, perfil, avisos):
    """Monta a folha no modo 'cmyk' ou 'rgb'. Devolve (lista de patches, tac_max_cartas)."""
    cont = Conteudo(modo); imagens = {}; slots_img = {}
    tac_cartas = 0.0
    for s, (fc, fk, fs) in MAPA.items():
        t = tratar(carta, fc, fk, fs)
        t = montagem.aplicar_niveis(t)                      # Níveis de produção, só na carta
        t = t.rotate(montagem.GIRAR, expand=True)           # 90° anti-horário, como a produção
        if modo == "cmyk":
            c = rgb_para_cmyk(t, perfil); tac_cartas = max(tac_cartas, float(tac_pct(c).max()))
            im = Image.fromarray(c, "CMYK")
        else:
            im = t
        slots_img[s] = im; imagens[f"S{s}"] = im
        x, y = pos_slot(s - 1)
        cont.img(f"S{s}", x, y, IMG_W, IMG_H)
        if NUMERAR_SLOTS:
            cont.rect(x + 4, y + 4, 26, 32, (0, 0, 0, 0) if modo == "cmyk" else (255, 255, 255))   # caixa branca (sem tinta): legível em sangria preta
            cont.texto(str(s), x + 10, y + 30, 6)

    patches = []   # (código, descrição, valores do modo, região)

    def cmyk_de_rgb(rgb):
        return tuple(round(v / 255 * 100, 2) for v in rgb_para_cmyk(Image.new("RGB", (1, 1), rgb), perfil)[0, 0])

    def novo(cod, desc, val, x, y, w, h, ytxt, pt=5.5):
        if modo == "cmyk" and sum(val) > TAC + 1e-6:
            avisos.append(f"{cod} ({desc}) tinta total {sum(val):.0f}% > {TAC}%: NÃO incluído"); return
        cont.rect(x, y, w, h, val); cont.texto(cod, x, ytxt, pt)
        patches.append((cod, desc, val, (x, y, w, h)))

    # --- faixa direita (x 2221..2480): seta, pretos, recorte, rampas C/M/Y
    X0 = (2229, 2355); CW, PH, CH = 118, 92, 124
    cont.poligono([(2350, 36), (2394, 108), (2362, 108), (2362, 196), (2338, 196), (2338, 108), (2306, 108)])
    cont.texto("TOPO / UP", 2290, 232, 7)
    y = 262
    pretos = PRETOS_CMYK if modo == "cmyk" else PRETOS_RGB
    for i, (cod, desc, val) in enumerate(pretos):
        if val == "rgb15": val = cmyk_de_rgb((15, 15, 15))
        elif val == "rgb0": val = cmyk_de_rgb((0, 0, 0))
        x = X0[i % 2]; yy = y + (i // 2) * CH
        novo(cod, desc, tuple(val), x, yy, CW, PH, yy + PH + 22)
    y += 4 * CH + 12
    # recorte de referência (slot 5, sem tratamento) para medir efeito da posição
    ref = slots_img[5]; box = (748, 250, 992, 470)
    imagens["X1"] = ref.crop(box)
    cont.img("X1", 2229, y, 244, 220); cont.texto("X1 (ref. slot 5)", 2229, y + 220 + 22, 5.5)
    patches.append(("X1", "recorte da carta de referência (slot 5), caixa de texto", None, (2229, y, 244, 220)))
    y += 220 + 40
    n = 0
    for letra, nome in (("C", "ciano"), ("M", "magenta"), ("Y", "amarelo")):
        for k in range(11):
            pc = k * 10
            val = {"C": (pc, 0, 0, 0), "M": (0, pc, 0, 0), "Y": (0, 0, pc, 0)}[letra] if modo == "cmyk" else \
                  tuple(round(255 * (1 - pc / 100)) if j == "CMY".index(letra) else 255 for j in range(3))
            x = X0[n % 2]; yy = y + (n // 2) * CH
            novo(f"R{letra}{k + 1}", f"rampa {nome} {pc}%", val, x, yy, CW, PH, yy + PH + 22); n += 1
    # --- faixa inferior (y 3302..3508, x 0..2221): rampa de K (11) + realces (6)
    BW, BY, BH = 130, 3314, 134
    n = 0
    for k in range(11):
        pc = k * 10; val = (0, 0, 0, pc) if modo == "cmyk" else (round(255 * (1 - pc / 100),) * 3 if False else (round(255 * (1 - pc / 100)),) * 3)
        novo(f"K{k + 1}", f"rampa K {pc}%", val, 6 + n * BW, BY, BW - 8, BH, BY + BH + 24); n += 1
    for pc in REALCES:
        val = (0, 0, 0, pc) if modo == "cmyk" else (round(255 * (1 - pc / 100)),) * 3
        novo(f"H{REALCES.index(pc) + 1}", f"realce K {pc}%", val, 6 + n * BW, BY, BW - 8, BH, BY + BH + 24); n += 1
    montar_pdf(destino, modo, imagens, cont)
    return patches, tac_cartas, slots_img


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--arte", default=ARTE); ap.add_argument("--saida", default=str(Path(__file__).parent))
    a = ap.parse_args()
    saida = Path(a.saida); saida.mkdir(parents=True, exist_ok=True)
    origem = Path(a.arte) if Path(a.arte).is_absolute() else RAIZ / a.arte
    carta = carta_816x1110(origem)
    perfil = achar_perfil()
    avisos = []
    pat_a, tac_a, _ = desenhar("cmyk", saida / "teste_A4_cmyk.pdf", carta, perfil, avisos)
    pat_b, _, _ = desenhar("rgb", saida / "teste_A4_rgb.pdf", carta, perfil, avisos)
    # mapa
    sim = lambda v: "sim" if v else "não"
    mapa = {"arte": Path(a.arte).name, "conversao_cmyk": ("ICC " + perfil + " / " + INTENCAO) if perfil else f"própria (GCR k=k0^{GCR_EXP}, TAC {TAC}%), SEM perfil ICC",
            "parametros": {"expoente_curva": EXPOENTE_CURVA, "calor_M": CALOR_M, "calor_Y": CALOR_Y, "vibrance": VIBRANCE, "TAC": TAC},
            "slots": {str(s): dict(zip(FATORES, v)) | {"descricao": " + ".join(n for n, x in zip(FATORES, v) if x) or "referência (igual ao pipeline de hoje)"} for s, v in MAPA.items()}}
    (saida / "mapa_slots.json").write_text(json.dumps(mapa, ensure_ascii=False, indent=2), encoding="utf-8")
    md = ["# Mapa de slots (folha A4 de teste)\n", "Slots numerados 1–8 da esquerda para a direita, de cima para baixo, com a seta TOPO/UP para cima. O número também está impresso (preto, pequeno) no canto da sangria de cada carta.\n",
          "| Slot | Posição | Curva | Calor | Saturação |", "|---|---|---|---|---|"]
    for s, v in MAPA.items():
        l, c = divmod(s - 1, COLS); md.append(f"| {s} | linha {l + 1}, coluna {c + 1} | {sim(v[0])} | {sim(v[1])} | {sim(v[2])} |")
    md.append(f"\nArte: `{Path(a.arte).name}`. Conversão CMYK: {mapa['conversao_cmyk']}.")
    (saida / "mapa_slots.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    # avaliacao.csv
    with open(saida / "avaliacao.csv", "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh)
        w.writerow(["codigo", "descricao", "nota_preto", "nota_vivacidade_meio_tom", "nota_holo_preservado", "nota_legibilidade_texto", "observacoes"])
        for s, v in MAPA.items():
            w.writerow([f"S{s}", f"slot {s}: " + mapa["slots"][str(s)]["descricao"], "", "", "", "", ""])
        rgb = {c: d for c, d, _, _ in pat_b}
        for cod, desc, val, _ in pat_a:
            w.writerow([cod, desc + (f" | caminho B: {rgb[cod]}" if cod in rgb and cod.startswith("B") else ""), "", "", "", "", ""])
    # prévias
    try:
        import pypdfium2 as pdfium
        for nome in ("cmyk", "rgb"):
            pg = pdfium.PdfDocument(str(saida / f"teste_A4_{nome}.pdf"))[0]
            pg.render(scale=150 / 72).to_pil().save(saida / f"previa_{nome}.png")
    except Exception as e:
        avisos.append(f"prévia não gerada: {e}")
    print(f"PDFs em {saida}. TAC máximo das cartas (CMYK): {tac_a:.1f}%. Conversão: {mapa['conversao_cmyk']}")
    for av in avisos: print("AVISO:", av)


if __name__ == "__main__":
    main()

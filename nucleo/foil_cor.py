"""Cor e PDF do foil (Vinil Adesivo Holográfico, A4): tratamento de cor por tom e saída em CMYK.

Só vale para o foil (formato A4). O A3 em vinil leitoso não passa por aqui.

Receitas (ver experimentos/holografico/README.md; valores são hipóteses de impressão, não verdades):
  referencia   : nada muda na imagem (como antes). O PDF CMYK ainda sai, convertido por GCR.
  misto        : mistura por tom dos slots 6 e 8 do teste holográfico: saturação em tudo, calor nas sombras, curva nas luzes.
  misto_preto_mate   : misto_preto + K leve (~20-25%) nas cores frias claras (campo verde/azul claro), sem K nos brilhos mais claros. Teste.
  misto_preto_escuro : misto_preto + escurece as cores frias escuras (o Oculus impresso é mais claro que a carta original). Teste.
  misto_preto  : misto + mais preto nas cores frias escuras (azuis, verdes, ciano, roxo), onde a tinta translúcida sobre a
                 prata vira cor clara (caso Abhorrent Oculus). Hipótese ainda sem teste impresso.

numpy só é importado dentro das funções: o site (Pyodide) carrega o numpy sob demanda.
Não usa ImageCms: o Pillow do Pyodide não tem lcms. A conversão para CMYK é própria (GCR + limite de tinta total).
"""
import io
import zlib
from pathlib import Path

RECEITAS = {
    "referencia": None,
    "misto": dict(vibrance=0.40, curva=0.70, calor_m=0.20, calor_y=0.12, preto_frio=0.0),
    "misto_preto": dict(vibrance=0.40, curva=0.70, calor_m=0.20, calor_y=0.12, preto_frio=1.0),
    "misto_preto_escuro": dict(vibrance=0.40, curva=0.70, calor_m=0.20, calor_y=0.12, preto_frio=1.0, escuro_frio=0.25),
    "misto_preto_mate": dict(vibrance=0.40, curva=0.70, calor_m=0.20, calor_y=0.12, preto_frio=1.0, preto_mate=1.0),
}
RECEITA_PADRAO = "misto"
NOMES = {"referencia": "Referência (como antes)", "misto": "Misto por tom (slots 6 + 8)", "misto_preto": "Misto por tom + preto nas cores frias",
         "misto_preto_escuro": "Misto + preto frio + escurecer cores frias (teste)",
         "misto_preto_mate": "Misto + preto frio + preto leve nos verdes/azuis claros (mate, teste)"}
TAC = 260                  # limite de tinta total (%)
GCR_EXP = 1.6              # K = k0**GCR_EXP (k0 = 1 - max(R,G,B))
LUZ_INI, LUZ_FIM = 0.55, 0.80          # curva só nas luzes: peso sobe de 0 a 1 entre esses lumas
CALOR_L0, CALOR_LARG = 0.30, 0.22      # calor: pico em luma 0,30
FRIO_L_MAX = 0.60                      # preto frio: peso 1 até luma 0,40, cai a 0 em 0,60
_LUMA = (0.2126, 0.7152, 0.0722)


def receita_valida(nome):
    return nome in RECEITAS


def _luma(a):
    return a[..., 0] * _LUMA[0] + a[..., 1] * _LUMA[1] + a[..., 2] * _LUMA[2]


def _saturar(a, vib, np):
    v = a.max(2, keepdims=True)
    mn = a.min(2, keepdims=True)
    s = np.where(v > 0, (v - mn) / np.maximum(v, 1e-6), 0)
    s2 = s * (1 + vib * (1 - s))
    f = np.where(s > 1e-6, s2 / np.maximum(s, 1e-6), 1)
    return np.clip(v - (v - a) * f, 0, 1)


def _curva_nas_luzes(a, exp, np):
    L = _luma(a)
    t = np.clip((L - LUZ_INI) / (LUZ_FIM - LUZ_INI), 0, 1)
    w = (t * t * (3 - 2 * t))[..., None]
    v = a.max(2, keepdims=True)
    f = np.where(v > 0, (np.maximum(v, 1e-6) ** exp) / np.maximum(v, 1e-6), 1)
    return np.clip(a * (1 + w * (f - 1)), 0, 1)


def _calor(a, m, y, np):
    L = _luma(a)
    v = a.max(2)
    s = np.where(v > 0, (v - a.min(2)) / np.maximum(v, 1e-6), 0)
    w = (np.exp(-(((L - CALOR_L0) / CALOR_LARG) ** 2)) * (1 - 0.5 * s))[..., None]
    out = a.copy()
    out[..., 1:2] *= 1 - m * w
    out[..., 2:3] *= 1 - y * w
    return out


def tratar(im, receita):
    """Imagem RGB (PIL) -> imagem RGB tratada. 'referencia' (ou None) devolve a mesma imagem."""
    r = RECEITAS.get(receita) if receita else None
    if not r:
        return im
    import numpy as np
    from PIL import Image
    a = np.asarray(im.convert("RGB"), np.float32) / 255
    a = _saturar(a, r["vibrance"], np)
    a = _curva_nas_luzes(a, r["curva"], np)
    a = _calor(a, r["calor_m"], r["calor_y"], np)
    if r.get("escuro_frio"):
        a = np.clip(a * (1 - r["escuro_frio"] * _peso_frio(a, np))[..., None], 0, 1)
    return Image.fromarray(np.clip(np.rint(a * 255), 0, 255).astype(np.uint8), "RGB")


def _cor_fria(a, np):
    """0 a 1: quanto o pixel é de matiz FRIO (~75° a 300°) e tem croma. Neutros e quentes dão 0. Não depende do brilho."""
    mx = a.max(2)
    mn = a.min(2)
    c = mx - mn
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    cs = np.maximum(c, 1e-6)
    h = np.where(mx == r, ((g - b) / cs) % 6, np.where(mx == g, (b - r) / cs + 2, (r - g) / cs + 4)) * 60.0
    # janela suave: sobe de 55° a 85° e desce de 285° a 315°
    sobe = np.clip((h - 55.0) / 30.0, 0, 1)
    desce = np.clip((315.0 - h) / 30.0, 0, 1)
    return np.minimum(sobe, desce) * np.clip(c / 0.15, 0, 1)


def _peso_frio(a, np):
    """0 a 1: cor fria, escura e com croma (peso 1 até luma 0,40, cai a 0 em 0,60)."""
    return _cor_fria(a, np) * np.clip((FRIO_L_MAX - _luma(a)) / 0.20, 0, 1)


def rgb_para_cmyk(rgb, preto_frio=0.0, tac=TAC, preto_mate=0.0):
    """ndarray uint8 (h,w,3) -> ndarray uint8 (h,w,4). GCR própria; limite de tinta total sem ruído de JPEG.
    preto_mate > 0 (experimental): K leve (até ~30%) nas cores frias claras, mantendo os brilhos mais claros sem K.
    preto_frio > 0: nas cores frias escuras, K sobe a ((0,62 - luma)/0,62)^0,55 (luma 0,34 -> K~64; luma 0,21 -> K~80),
    para o preto cobrir a prata em vez de só ciano/magenta translúcidos."""
    import numpy as np
    a = rgb.astype(np.float32) / 255
    c0 = 1 - a
    k0 = c0.min(2, keepdims=True)
    k = k0 ** GCR_EXP
    pf = np.asarray(preto_frio, np.float32)            # número, ou mapa (h,w) com a força em cada pixel
    if pf.ndim == 2:
        pf = pf[..., None]
    if np.any(pf):
        kl = (np.clip((0.62 - _luma(a)) / 0.62, 0, 1) ** 0.55)[..., None] * 0.95
        k = np.maximum(k, pf * _peso_frio(a, np)[..., None] * kl)
    pm = np.asarray(preto_mate, np.float32)           # EXPERIMENTAL: K leve nas cores frias CLARAS (campo verde/azul claro), para o metal brilhar menos ali
    if pm.ndim == 2:
        pm = pm[..., None]
    if np.any(pm):
        L = _luma(a)
        km = np.clip((0.92 - L) / 0.30, 0, 1) * np.clip((L - 0.38) / 0.10, 0, 1) * 0.30      # ~K 21% em luma 0,71; 0 acima de 0,92
        k = np.maximum(k, pm * (_cor_fria(a, np) * km)[..., None])
    cmy = np.where(k < 0.9999, (c0 - k) / np.maximum(1 - k, 1e-6), 0)
    c = np.concatenate([np.clip(cmy, 0, 1), k], 2)
    soma = c[..., :3].sum(-1)
    perm = np.maximum(tac / 100 - c[..., 3], 0)
    f = np.where(soma > perm, perm / np.maximum(soma, 1e-6), 1)
    c[..., :3] *= f[..., None]
    c = c * 255
    c[..., :3] = np.floor(c[..., :3] + 1e-4)    # CMY para baixo: o total em inteiros nunca passa do limite
    c[..., 3] = np.rint(c[..., 3])
    return np.clip(c, 0, 255).astype(np.uint8)


def _fatia(v, y0, y1):
    return v[y0:y1] if hasattr(v, "ndim") and v.ndim == 2 else v


def _flate_cmyk_em_faixas(pagina, preto_frio, faixa=256, preto_mate=0.0):
    """Flate + predictor PNG 'Up' da página convertida, por faixas (memória limitada). Devolve bytes comprimidos."""
    import numpy as np
    w, h = pagina.size
    comp = zlib.compressobj(9)
    saida = io.BytesIO()
    anterior = None
    for y0 in range(0, h, faixa):
        y1 = min(y0 + faixa, h)
        rgb = np.asarray(pagina.crop((0, y0, w, y1)), np.uint8)
        c = rgb_para_cmyk(rgb, _fatia(preto_frio, y0, y1), preto_mate=_fatia(preto_mate, y0, y1)).reshape(y1 - y0, w * 4)
        a = c.astype(np.int16)
        up = np.empty_like(a)
        up[0] = (a[0] - (anterior if anterior is not None else 0)) & 255
        up[1:] = (a[1:] - a[:-1]) & 255
        anterior = a[-1].copy()
        linhas = np.concatenate([np.full((y1 - y0, 1), 2, np.uint8), up.astype(np.uint8)], 1)
        saida.write(comp.compress(linhas.tobytes()))
    saida.write(comp.flush())
    return saida.getvalue()


def exportar_pdf_cmyk(pagina, destino, receita=None, dpi=300.0, mapa_preto=None, preto_mate=None):
    """PDF de uma página inteira em CMYK (DeviceCMYK, sem perfil), imagem sem perda. `pagina` é a página RGB já pronta (com Níveis).
    mapa_preto: ndarray (h,w) com a força do preto frio em cada pixel (folhas com receitas misturadas, como a de validação)."""
    r = RECEITAS.get(receita) if receita else None
    preto_frio = mapa_preto if mapa_preto is not None else (r or {}).get("preto_frio", 0.0)
    if preto_mate is None:
        preto_mate = (r or {}).get("preto_mate", 0.0)
    w, h = pagina.size
    dados = _flate_cmyk_em_faixas(pagina, preto_frio, preto_mate=preto_mate)
    wpt, hpt = w * 72 / dpi, h * 72 / dpi
    objs = []
    objs.append(b"<</Type/Catalog/Pages 2 0 R>>")
    objs.append(b"<</Type/Pages/Kids[3 0 R]/Count 1>>")
    objs.append(f"<</Type/Page/Parent 2 0 R/MediaBox[0 0 {wpt:.3f} {hpt:.3f}]/Contents 4 0 R/Resources<</XObject<</Im0 5 0 R>>>>>>".encode())
    cont = f"q {wpt:.3f} 0 0 {hpt:.3f} 0 0 cm /Im0 Do Q".encode()
    objs.append(b"<</Length %d>>\nstream\n" % len(cont) + cont + b"\nendstream")
    dic = (f"<</Type/XObject/Subtype/Image/Width {w}/Height {h}/ColorSpace/DeviceCMYK/BitsPerComponent 8"
           f"/Filter/FlateDecode/DecodeParms<</Predictor 15/Colors 4/BitsPerComponent 8/Columns {w}>>/Length {len(dados)}>>\nstream\n").encode()
    objs.append(dic + dados + b"\nendstream")
    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    pos = []
    for i, o in enumerate(objs, 1):
        pos.append(len(out))
        out += f"{i} 0 obj\n".encode() + o + b"\nendobj\n"
    xr = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    for p in pos:
        out += f"{p:010d} 00000 n \n".encode()
    out += f"trailer\n<</Size {len(objs) + 1}/Root 1 0 R>>\nstartxref\n{xr}\n%%EOF\n".encode()
    Path(destino).parent.mkdir(parents=True, exist_ok=True)
    Path(destino).write_bytes(bytes(out))
    return destino

"""Faca em curvas (PDF vetorial, sem imagem) gerada a partir do mesmo layout da montagem (nucleo/formatos.py).

Cada slot tem um retângulo de quinas arredondadas (faca A3 real medida: linha de corte 752,4x1041,6 px em pé, raio 36,5, traço 0,6 pt magenta, centrada na imagem 816x1110), desenhado
com curvas de Bézier. Sem dependências; a página tem o tamanho exato da folha (A3 841,92x1190,64 pt; A4 paisagem 841,92x595,2 pt).
"""
from pathlib import Path

from .formatos import FORMATOS, RAIO_CORTE, TRACO_PX, grade

K = 0.5522847498  # Bézier de um quarto de círculo


def _retangulo(x0, y0, x1, y1, r):
    """Operadores PDF de um retângulo arredondado (y já em coordenadas PDF)."""
    k = r * (1 - K)
    return (f"{x0 + r:.3f} {y0:.3f} m {x1 - r:.3f} {y0:.3f} l {x1 - k:.3f} {y0:.3f} {x1:.3f} {y0 + k:.3f} {x1:.3f} {y0 + r:.3f} c "
            f"{x1:.3f} {y1 - r:.3f} l {x1:.3f} {y1 - k:.3f} {x1 - k:.3f} {y1:.3f} {x1 - r:.3f} {y1:.3f} c "
            f"{x0 + r:.3f} {y1:.3f} l {x0 + k:.3f} {y1:.3f} {x0:.3f} {y1 - k:.3f} {x0:.3f} {y1 - r:.3f} c "
            f"{x0:.3f} {y0 + r:.3f} l {x0:.3f} {y0 + k:.3f} {x0 + k:.3f} {y0:.3f} {x0 + r:.3f} {y0:.3f} c h")


def gerar(formato, destino, margens_mm=None, cor=(0, 1, 0, 0), espessura_pt=TRACO_PX * 72 / 300):
    """Grava o PDF da faca. cor em CMYK (padrão: magenta 100%, o mais comum para linha de corte)."""
    f = FORMATOS[formato] if isinstance(formato, str) else formato
    g = grade(f, margens_mm)
    W, H = f.pagina
    pt = 72 / 300
    ops = [f"{espessura_pt:.3f} w", " ".join(str(c) for c in cor) + " K"]
    for s in g["slots"]:
        x0, y0, x1, y1 = s["corte"]
        ops.append(_retangulo(x0 * pt, (H - y1) * pt, x1 * pt, (H - y0) * pt, RAIO_CORTE * pt) + " S")
    conteudo = "\n".join(ops).encode("ascii")
    mb = f"[0 0 {W * pt:.2f} {H * pt:.2f}]"
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            f"<< /Type /Page /Parent 2 0 R /MediaBox {mb} /CropBox {mb} /Contents 4 0 R /Resources << >> >>".encode(),
            b"<< /Length %d >>\nstream\n" % len(conteudo) + conteudo + b"\nendstream"]
    out, pos = bytearray(b"%PDF-1.4\n"), []
    for n, o in enumerate(objs, 1):
        pos.append(len(out))
        out += f"{n} 0 obj\n".encode() + o + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode() + b"".join(f"{p:010d} 00000 n \n".encode() for p in pos)
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    Path(destino).parent.mkdir(parents=True, exist_ok=True)
    Path(destino).write_bytes(bytes(out))
    return destino

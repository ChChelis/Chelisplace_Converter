"""Montagem de páginas A3 (3508x4961, 300 dpi, 18 slots de 3x6) sem Photoshop.

Posições e rotação vêm de docs/referencia_processo.md (medidas do PSD). Pontos ainda a
confirmar visualmente contra o Photoshop: sentido da rotação, fonte/posição do texto lateral
e o espaçamento exato (o PSD tem ±3 px de variação entre camadas).
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from . import foil_cor, formatos

PAGINA = (3508, 4961)
COLUNAS, LINHAS = 3, 6
POR_PAGINA = COLUNAS * LINHAS
PASSO_X = 1111
PASSO_Y = 828.6
GIRAR = 90  # graus anti-horários; trocar para -90 se a arte sair de cabeça para baixo
TEXTO_X = 3391  # faixa lateral direita do PSD
NOME_BASE_Y = 4437      # nome ancorado embaixo: o texto cresce para cima a partir daqui
PROGRESSO_CENTRO_Y = 4697
NOME_PT, PROGRESSO_PT = 20, 24  # pontos a 300 dpi (Consolas no PSD)
NIVEIS = (15, 255, 1.03)  # Níveis 1 do PSD: saída 15-255, gama 1,03 (medido no relatório de validação)
QUALIDADE_PDF = 100
FONTES_MONO = (r"C:\Windows\Fonts\consola.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf")


def posicao(slot):
    """Canto superior esquerdo do slot (0-based), em px da página."""
    linha, coluna = divmod(slot, COLUNAS)
    return round(coluna * PASSO_X), round(linha * PASSO_Y)


def planejar(raiz, pares=(), preenchimento=(), extras=(), por_pagina=POR_PAGINA):
    """Devolve páginas (listas de 18 caminhos ou None).

    raiz: caminhos em ordem alfabética; preenchimento: [(caminho, cópias)] logo depois da raiz;
    pares: consecutivos nos últimos slots, na ordem recebida (frente seguida do verso, como no Photoshop).
    extras: imagens que não estão no XML; ficam depois dos pares, também no fim, na ordem recebida.
    Se o total não fecha um múltiplo de 18, os slots em branco ficam SÓ NA ÚLTIMA PÁGINA, antes dos últimos pares/extras
    que cabem nela. Assim nenhuma página do meio fica pela metade, mesmo com dezenas de pares e extras no fim.
    Um par pode ser dividido entre duas páginas (decisão do Chelis).
    """
    fila = sorted(raiz, key=lambda p: Path(p).name.lower())
    for caminho, copias in preenchimento:
        fila += [caminho] * copias
    cauda = list(pares) + list(extras)
    itens = fila + cauda
    total = len(itens)
    n_pag = max(1, math.ceil(total / por_pagina))
    resto = total % por_pagina
    if resto:
        k = min(len(cauda), resto)  # quantos itens do fim da cauda ficam depois dos brancos, na última página
        # os brancos vão logo antes desses k itens; um par pode ficar dividido entre duas páginas (frente numa, verso na seguinte)
        slots = itens[:total - k] + [None] * (por_pagina - resto) + itens[total - k:]
    else:
        slots = list(itens)
    slots += [None] * (n_pag * por_pagina - len(slots))
    return [slots[i:i + por_pagina] for i in range(0, len(slots), por_pagina)]


def progresso(paginas):
    """'X/T' acumulado ao fim de cada página, sem zeros à esquerda (como o Photoshop exporta: 18/108)."""
    total = sum(1 for p in paginas for s in p if s)
    saida, acum = [], 0
    for p in paginas:
        acum += sum(1 for s in p if s)
        saida.append(f"{acum}/{total}")
    return saida


def _fonte(tamanho_px, fonte=None):
    for caminho in ([fonte] if fonte else []) + list(FONTES_MONO):
        try:
            return ImageFont.truetype(caminho, tamanho_px)
        except OSError:
            continue
    return ImageFont.load_default(tamanho_px)


def _texto_vertical(pagina, texto, x, y, pt, ancora, fonte=None):
    """Texto lido de baixo para cima. ancora='base': y é a borda de baixo; 'centro': y é o meio."""
    f = _fonte(round(pt * 300 / 72), fonte)
    caixa = f.getbbox(texto)
    img = Image.new("L", (caixa[2] + 4, caixa[3] + 4), 255)
    ImageDraw.Draw(img).text((2, 2), texto, font=f, fill=0)
    img = img.rotate(90, expand=True)
    topo = y - img.height if ancora == "base" else y - img.height // 2
    pagina.paste(img.convert("RGB"), (x, topo))


def aplicar_niveis(im, niveis=NIVEIS):
    """Ajuste de Níveis do PSD (preto de saída sobe, gama), igual nos três canais."""
    preto, branco, gama = niveis
    lut = [round(preto + (branco - preto) * (v / 255) ** (1 / gama)) for v in range(256)]
    return im.point(lut * 3)


def renderizar(slots, cliente="", progresso_txt="", girar=GIRAR, fonte=None, formato="A3", margens_mm=None, receita=None, niveis=NIVEIS):
    """niveis: ajuste de Níveis do Magic (padrão); None = sem Níveis (Lorcana, decisão do Chelis). Vale só no A3.
    slots: itens da página (caminho da imagem 816x1110 pronta, ou None). A3: 18 slots como sempre; A4: 8 slots (nucleo/formatos.py).

    Em qualquer formato a imagem do slot NÃO muda de tamanho: no A4 a margem só recorta (fica branco) o que não cabe.
    """
    if formato != "A3":
        return _renderizar_formato(slots, formatos.FORMATOS[formato], margens_mm, receita)
    pagina = Image.new("RGB", PAGINA, "white")
    for i, caminho in enumerate(slots):
        if not caminho:
            continue
        with Image.open(caminho) as im:
            im = im.convert("RGB").rotate(girar, expand=True)
            pagina.paste(im, posicao(i))
    if niveis is not None:
        pagina = aplicar_niveis(pagina, niveis)
    if cliente:
        _texto_vertical(pagina, cliente, TEXTO_X, NOME_BASE_Y, NOME_PT, "base", fonte)
    if progresso_txt:
        _texto_vertical(pagina, progresso_txt, TEXTO_X, PROGRESSO_CENTRO_Y, PROGRESSO_PT, "centro", fonte)
    return pagina


def _renderizar_formato(slots, f, margens_mm, receita=None):
    """receita: tratamento de cor do foil (nucleo/foil_cor.py), aplicado em cada carta antes dos Níveis; None = como antes."""
    g = formatos.grade(f, margens_mm)
    pagina = Image.new("RGB", f.pagina, "white")
    for caminho, s in zip(slots, g["slots"]):
        if not caminho:
            continue
        ix, iy = s["pos"]
        x0, y0, x1, y1 = (round(v) for v in s["recorte"])
        with Image.open(caminho) as im:
            im = foil_cor.tratar(im.convert("RGB"), receita)
            if f.girar % 360:
                im = im.rotate(f.girar, expand=True)
            x0, y0 = max(x0, ix), max(y0, iy)
            x1, y1 = min(x1, ix + im.width), min(y1, iy + im.height)
            if x1 > x0 and y1 > y0:
                pagina.paste(im.crop((x0 - ix, y0 - iy, x1 - ix, y1 - iy)), (x0, y0))
    return aplicar_niveis(pagina)  # sem texto lateral no A4 (economiza área de impressão)


def exportar_pdf(pagina, destino, qualidade=QUALIDADE_PDF):
    """PDF da página (A3 841,9 x 1190,6 pt; A4 paisagem 841,9 x 595,2 pt), JPEG sem subamostragem de cor: é para impressão."""
    Path(destino).parent.mkdir(parents=True, exist_ok=True)
    pagina.save(destino, "PDF", resolution=300.0, quality=qualidade, subsampling=0)
    return destino


def montar_pedido(raiz, pasta_saida, cliente, pares=(), preenchimento=(), extras=(), formato="A3", margens_mm=None, receita_foil=None, **kw):
    """receita_foil (só A4 = foil): nome de uma receita de nucleo/foil_cor.py. Com ela, cada folha sai em dois PDFs (_RGB e _CMYK).
    Sem ela (padrão), nada muda: um PDF RGB por página, como sempre. O A3 nunca usa receita."""
    por_pagina = formatos.FORMATOS[formato].por_pagina
    paginas = planejar(raiz, pares, preenchimento, extras, por_pagina=por_pagina)
    prog = progresso(paginas)
    foil = formato != "A3" and receita_foil is not None
    pdfs = []
    for n, (slots, p) in enumerate(zip(paginas, prog), 1):
        img = renderizar(slots, cliente, p, formato=formato, margens_mm=margens_mm, receita=receita_foil if foil else None, **kw)
        if foil:
            pdfs.append(exportar_pdf(img, Path(pasta_saida) / f"{n:03d}_{cliente}_RGB.pdf"))
            pdfs.append(foil_cor.exportar_pdf_cmyk(img, Path(pasta_saida) / f"{n:03d}_{cliente}_CMYK.pdf", receita_foil))
        else:
            pdfs.append(exportar_pdf(img, Path(pasta_saida) / f"{n:03d}_{cliente}.pdf"))
    return pdfs

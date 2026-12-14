"""Pontes para o site (Pyodide): entradas e saídas só com tipos simples (str, int, list, dict)."""
import json
from pathlib import Path

from . import checagem, ficha, ficha_pdf, formatos, imagem, montagem, orcamento, pix, xml_mpc


def orcar(frentes, versos, modo, precos=None):
    return json.dumps(orcamento.calcular(int(frentes), int(versos), modo, precos))


def orcamento_padrao():
    return json.dumps({m: orcamento.padrao(m) for m in (*orcamento.TABELAS, orcamento.MODO_FOLHA_A4)})


def orcar_misto(grupos):
    return json.dumps(orcamento.calcular_misto(grupos))


def checar(pasta, xml_path, faltantes_path=None, ignorar=None):
    """Relatório da checagem em JSON. Só lê; as ações são decididas pela página.

    ignorar: IDs de pares que o Chelis mandou ignorar (não são exigidos nem cobrados).
    """
    ignorar = set(ignorar or [])
    total = xml_mpc.ler(xml_path)
    ped = checagem.sem_ids(total, ignorar)
    r = checagem.analisar(pasta, ped, ignorar)
    nomes = checagem.exigido(total)[1]
    nome = lambda i: nomes.get(i, i)
    duplicar = [[r.existentes[i][0], checagem.nome_copia(r.existentes[i][0], n)]
                for i, extra in r.a_duplicar.items() for n in range(1, extra + 1)]
    if faltantes_path and r.faltando:
        checagem.xml_dos_faltantes(ped, r, faltantes_path)
    return json.dumps(dict(
        total=sum(r.exigido.values()), ok=r.ok,
        faltando=[[nome(i), n] for i, n in r.faltando.items()],
        faltando_ids=[[i, nome(i), n] for i, n in r.faltando.items()],
        # cópias a mais: mantém as de nome mais curto (a original) e lista as demais para mover para copias_a_mais/
        excesso_mover=[[i, sorted(r.existentes[i], key=lambda f: (len(f), f))[r.exigido[i]:]] for i in r.excesso],
        a_duplicar=[[nome(i), n] for i, n in r.a_duplicar.items()],
        excesso=[[nome(i), n] for i, n in r.excesso.items()],
        fora_da_lista=r.fora_da_lista, sem_id=r.sem_id, verso_padrao=r.verso_padrao,
        duplicar=duplicar,
        pares=[[r.existentes[f][0], r.existentes[v][0]] for f, v in r.pares
               if f in r.existentes and v in r.existentes],
        pares_incompletos=[[nome(f), nome(v), f, v] for f, v in r.pares
                           if f not in r.existentes or v not in r.existentes],
        pares_ignorados=[[nome(f), nome(v), f, v] for f, v in checagem.pares(total)
                         if f in ignorar or v in ignorar]))


def redimensionar_pasta(entrada, saida):
    """Redimensiona todas as imagens de `entrada` para `saida`; devolve os nomes gerados."""
    feitos = []
    for f in sorted(Path(entrada).iterdir()):
        if f.suffix.lower() in checagem.EXTENSOES:
            feitos.append(imagem.redimensionar(f, Path(saida) / (f.stem + ".png")).name)
    return feitos


def plano(n_raiz, n_pares, formato="A3"):
    """Quantas páginas e o progresso de cada uma (para mostrar antes de montar)."""
    pag = montagem.planejar(["x"] * n_raiz, ["p"] * n_pares, por_pagina=formatos.FORMATOS[formato].por_pagina)
    return json.dumps(dict(paginas=len(pag), progresso=montagem.progresso(pag)))


def receitas_foil():
    """Receitas de cor do foil (nome, rótulo) e a padrão, para a página montar o seletor."""
    from . import foil_cor
    return json.dumps(dict(padrao=foil_cor.RECEITA_PADRAO, receitas=[[k, foil_cor.NOMES[k]] for k in foil_cor.RECEITAS]))


def info_formato(formato, margens_mm=None):
    """Slots por página, margem usada e avisos de sangria (para a página mostrar antes de montar)."""
    f = formatos.FORMATOS[formato]
    g = formatos.grade(f, margens_mm)
    return json.dumps(dict(por_pagina=f.por_pagina, nivel=g["nivel"], avisos=g["avisos"], margem_padrao_mm=list(f.margem_mm),
                           retida_mm=list(g["retida_mm"]), natural_mm=list(g["natural_mm"])))


def montar(pasta_raiz, pasta_pares, pasta_saida, cliente, xml_path=None, pasta_extras=None, formato="A3", margens_mm=None, receita_foil=None, sem_niveis=False):
    """Monta os PDFs; devolve os caminhos. Pares vão para os últimos slots, na ordem do XML se ele vier."""
    lista = lambda p: sorted(x for x in Path(p).iterdir() if x.suffix.lower() == ".png") if Path(p).exists() else []
    pares = lista(pasta_pares)
    if xml_path and pares:
        por_nome = {p.name: p for p in pares}
        ordem = checagem.ordem_pares(xml_mpc.ler(xml_path), list(por_nome))
        pares = [por_nome[n] for n in ordem] + [p for p in pares if p.name not in ordem]
    extras = lista(pasta_extras) if pasta_extras else []  # a página numera os nomes para fixar a ordem
    pdfs = montagem.montar_pedido(lista(pasta_raiz), pasta_saida, cliente, pares=pares, extras=extras, formato=formato, margens_mm=margens_mm, receita_foil=receita_foil, **({"niveis": None} if sem_niveis else {}))
    return json.dumps([str(p) for p in pdfs])


def gerar_ficha(cliente, telefone, fontes, alteracoes, conclusao, modo, precos, chave_pix, pago=None, descontos=None, slots_orc=None, grupos=None):
    md, r = ficha.gerar(cliente, telefone, fontes, alteracoes, conclusao, modo, precos, chave_pix or "<CHAVE_PIX>", pago, descontos, slots_orc, grupos)
    return json.dumps(dict(markdown=md, orcamento=r))


def pix_payload(chave, nome, cidade, valor=None):
    return pix.payload(chave, nome, cidade, valor)


def pix_pdf(matriz, codigo, cliente, valor, saida):
    pix.pdf_cobranca(matriz, codigo, cliente, valor, saida)
    return saida


def ficha_pdf_arquivo(md, imagens, miniaturas, matriz, saida):
    ficha_pdf.gerar(md, dict(imagens), {k: list(v) for k, v in dict(miniaturas).items()}, matriz, saida)
    return saida


def sangria_arquivo(entrada, modo, saida, previa):
    """Corrige a sangria de uma imagem (precisa de numpy/scipy) e grava o PNG corrigido e a prévia antes/depois."""
    from . import sangria
    img = sangria.corrigir(entrada, modo)
    sangria.salvar(img, saida)
    Path(previa).write_bytes(sangria.previa(entrada, img))
    return saida


def zipar(pasta, saida):
    """ZIP com os arquivos de uma pasta (para baixar as imagens corrigidas quando a pasta do pedido não aceita gravação)."""
    import zipfile
    with zipfile.ZipFile(saida, "w", zipfile.ZIP_STORED) as z:
        for f in sorted(Path(pasta).iterdir()):
            z.write(f, f.name)
    return saida


def sangria_modos(entrada, pasta_saida):
    """Os três modos da correção de sangria (precisa de numpy/scipy)."""
    from . import sangria
    sangria.gerar_modos(entrada, pasta_saida)
    return pasta_saida


def sangria_um_modo(entrada, saida, modo):
    """Correção de sangria em um modo só (sem as miniaturas). Grava o PNG final em `saida`."""
    from . import sangria
    sangria.salvar(sangria.corrigir(entrada, modo), saida)
    return saida


def lorcana_preparar(entrada, saida, raridade="", nivel="media"):
    """Imagem do Lorcast (arquivo) -> PNG 816x1110 com sangria e nitidez (precisa de numpy/scipy). Grava em `saida`."""
    from . import lorcana
    Path(saida).write_bytes(lorcana.preparar_carta(entrada, raridade, nivel))
    return saida


def lorcana_xml(cartas, titulo="Lorcana"):
    from . import lorcana
    return lorcana.xml_da_lista(cartas, titulo)

"""Orçamento do pedido (fórmulas da skill /clientrundown). Preços ficam em TABELAS, fáceis de mudar."""
import math
from decimal import ROUND_HALF_UP, Decimal

TABELAS = {
    "normal": dict(kit_slots=108, kit_preco=135.0, avulso=1.6667, kit_pag=6),
    "foil": dict(kit_slots=180, kit_preco=330.0, avulso=2.44441, kit_pag=10),
}
IMPRESSAO_PAGINA = 14.0      # normal: R$ por página
FOIL_KIT_IMPRESSAO = 121.99  # foil: por kit de 10 páginas
FOIL_PAGINA_EXTRA = 24.99
COLAGEM_SLOT = 0.13
SLOTS_POR_PAGINA = 18
SLOTS_POR_FOLHA_A4 = 8       # folha A4 foil: 4x2 cartas (nucleo/formatos.py)
MODO_FOLHA_A4 = "foil_a4"    # cada folha A4 é cobrada inteira (o preço vem do campo "folha_preco"; vazio = ainda sem preço)


def inteiro(x):
    """Arredonda para o inteiro mais próximo (meio sobe). Regra assumida; ver docs/nucleo.md."""
    return int(Decimal(str(x)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def padrao(modo="normal"):
    """Preços de partida de um modo (cópia editável): kits [{slots, preco}], avulso, impressão e colagem."""
    if modo == MODO_FOLHA_A4:  # folha A4: sem kit por enquanto; preço da folha e custo de impressão da folha começam vazios (None)
        return dict(kits=[], avulso=0, colagem=COLAGEM_SLOT, folha_preco=None, impressao_folha=None)
    t = TABELAS[modo]
    d = dict(kits=[dict(slots=t["kit_slots"], preco=t["kit_preco"])], avulso=t["avulso"], colagem=COLAGEM_SLOT)
    if modo == "normal":
        d["impressao_pagina"] = IMPRESSAO_PAGINA
    else:
        d.update(impressao_kit=FOIL_KIT_IMPRESSAO, impressao_pagina_extra=FOIL_PAGINA_EXTRA)
    return d


def calcular(frentes, versos=0, modo="normal", precos=None):
    """frentes/versos = unidades; cada verso distinto conta +1 slot.

    precos (opcional) troca a tabela: kits [{slots, preco}] (usa o maior que cabe, depois o próximo...),
    avulso por slot, colagem por slot e custos de impressão. O que faltar vem de padrao(modo).
    """
    p = {**padrao(modo), **(precos or {})}
    slots = int(frentes) + int(versos)
    if modo == MODO_FOLHA_A4:
        return _calcular_folhas_a4(slots, p)
    paginas = math.ceil(slots / SLOTS_POR_PAGINA)
    kits_def = sorted((k for k in p["kits"] if k["slots"] > 0), key=lambda k: -k["slots"])
    resto, kits, pago, usados = slots, 0, 0.0, []
    for k in kits_def:
        n, resto = divmod(resto, int(k["slots"]))
        if n:
            kits += n
            pago += n * float(k["preco"])
            usados.append(dict(slots=int(k["slots"]), qtd=n, preco=float(k["preco"])))
    kit_final = None
    if resto and p.get("resto_em_kit") and kits_def:
        # o que sobra vira um kit fechado do MENOR tamanho (ex.: sobraram 14 → 1 kit de 18), cobrado pelo preço dele
        menor = kits_def[-1]
        qtd = math.ceil(resto / int(menor["slots"]))
        kit_final = dict(slots=resto, kit=int(menor["slots"]), qtd=qtd, preco=inteiro(qtd * float(menor["preco"])))
    elif resto:
        kit_final = dict(slots=resto, kit=None, qtd=1, preco=inteiro(resto * float(p["avulso"])))  # sem kit menor: cobra por slot avulso
    pago = inteiro(pago) + (kit_final["preco"] if kit_final else 0)
    if modo == "normal":
        impressao = paginas * float(p["impressao_pagina"])
    else:
        pag_kits = sum(u["qtd"] * u["slots"] for u in usados) // SLOTS_POR_PAGINA
        n_kits_base = sum(u["qtd"] for u in usados)
        impressao = n_kits_base * float(p["impressao_kit"]) + max(paginas - pag_kits, 0) * float(p["impressao_pagina_extra"])
    # a colagem é paga pelos adesivos da PÁGINA inteira (páginas × 18), mesmo que o pedido não a complete: os slots que sobram
    # (completados às custas do pedido) também precisam ser colados
    colagem = inteiro(paginas * SLOTS_POR_PAGINA * float(p["colagem"]))
    return dict(slots=slots, paginas=paginas, kits=kits, usados=usados, kit_final=kit_final, resto=resto, pago=pago,
                impressao=round(impressao, 2), colagem=colagem,
                lucro=round(pago - impressao - colagem, 2))


def _numero(v):
    try:
        return float(v) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None


def _calcular_folhas_a4(slots, p):
    """Folha A4 foil: 8 slots por folha, cada folha cobrada inteira ao cliente (mesmo que não complete) pelo preço da folha.

    A colagem é paga pelos adesivos da folha inteira (folhas x 8 x valor por adesivo). Preço ou custo de impressão vazios
    (a gráfica ainda não passou) valem 0 e vêm listados em `faltam_precos`, para a página avisar.
    """
    paginas = math.ceil(slots / SLOTS_POR_FOLHA_A4)
    preco, custo = _numero(p.get("folha_preco")), _numero(p.get("impressao_folha"))
    faltam = [k for k, v in (("folha_preco", preco), ("impressao_folha", custo)) if v is None]
    pago = inteiro(paginas * (preco or 0))
    impressao = round(paginas * (custo or 0), 2)
    colagem = inteiro(paginas * SLOTS_POR_FOLHA_A4 * float(p["colagem"]))
    return dict(slots=slots, paginas=paginas, formato="A4", slots_por_pagina=SLOTS_POR_FOLHA_A4, adesivos=paginas * SLOTS_POR_FOLHA_A4,
                kits=0, usados=[], kit_final=None, resto=0, folha_preco=preco, pago=pago, impressao=impressao, colagem=colagem,
                lucro=round(pago - impressao - colagem, 2), faltam_precos=faltam)


def calcular_misto(grupos):
    """Pedido com partes em formatos diferentes (ex.: 2 folhas A3 normais + 1 folha A4 foil).

    grupos: lista de dict(frentes, versos, modo, precos). Cada grupo é calculado sozinho (as suas folhas, os seus preços) e o total soma
    tudo. `adesivos` = adesivos a colar (folhas x slots por folha de cada formato): o tempo e o valor da colagem acompanham esse número.
    """
    partes = [calcular(g.get("frentes", 0), g.get("versos", 0), g.get("modo", "normal"), g.get("precos")) for g in grupos]
    for g, r in zip(grupos, partes):
        r.setdefault("formato", "A3")
        r.setdefault("slots_por_pagina", SLOTS_POR_PAGINA)
        r.setdefault("adesivos", r["paginas"] * SLOTS_POR_PAGINA)
        r["modo"] = g.get("modo", "normal")
    soma = lambda k: sum(r[k] for r in partes)
    return dict(grupos=partes, slots=soma("slots"), paginas_a3=sum(r["paginas"] for r in partes if r["formato"] == "A3"),
                paginas_a4=sum(r["paginas"] for r in partes if r["formato"] == "A4"), adesivos=soma("adesivos"),
                pago=soma("pago"), impressao=round(soma("impressao"), 2), colagem=soma("colagem"), lucro=round(soma("lucro"), 2),
                faltam_precos=sorted({k for r in partes for k in r.get("faltam_precos", [])}))

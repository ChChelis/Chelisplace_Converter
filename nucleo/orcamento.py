"""Orçamento do pedido (fórmulas da skill /clientrundown). Preços ficam em TABELAS, fáceis de mudar."""
import math
from decimal import ROUND_HALF_UP, Decimal

TABELAS = {
    # Vinil Adesivo Leitoso (não foil, A3): lote de 100 a R$ 1,50 (150), mas o kit conta 108 slots (o preço já cobre o pedido ir "mal" até 108); unidade 2,00 (folha de 18 = 36)
    "normal": dict(kit_slots=108, kit_preco=150.0, avulso=2.0, kit_pag=6),
    # Lorcana (A3, mesma faca e custos do normal): o deck tem 60 cartas, então o kit é de 4 folhas (72 slots) a R$ 90 = R$ 1,50 por carta de 60; avulso 2,00 (decisão do Chelis, 14/12/2026)
    "lorcana": dict(kit_slots=72, kit_preco=90.0, avulso=2.0, kit_pag=4),
    "foil": dict(kit_slots=180, kit_preco=330.0, avulso=2.44441, kit_pag=10),
}
MODOS_A3 = ("normal", "lorcana")  # página A3 de 18, impressão por página (o foil A3 antigo é outra conta)
IMPRESSAO_PAGINA = 14.0      # normal: R$ por página
FOIL_KIT_IMPRESSAO = 121.99  # foil: por kit de 10 páginas
FOIL_PAGINA_EXTRA = 24.99
COLAGEM_SLOT = 0.13
SLOTS_POR_PAGINA = 18
SLOTS_POR_FOLHA_A4 = 8       # folha A4 foil: 4x2 cartas (nucleo/formatos.py)
MODO_FOLHA_A4 = "foil_a4"    # cada folha A4 é cobrada inteira (o preço vem do campo "folha_preco"; vazio = ainda sem preço)
# Custo por adesivo (dez/2026, vale daqui para frente). Impressão, papel e colagem pagam a folha inteira (folhas x slots por folha);
# caixa e bulk contam só os slots do pedido (sem caixa o pedido, é só lucro). Vinil Adesivo Leitoso (A3): impressão 14/18 já embutida o papel.
CAIXA_SLOT = 0.04
CAIXA_SLOT_A4 = 0.10         # no foil a caixa pesa mais por adesivo: a gráfica cobra o mesmo até 5 folhas (40 slots), então não dilui melhor que isso
BULK_SLOT = 0.05
IMPRESSAO_SLOT_A4 = 1.275    # Vinil Adesivo Holográfico (foil, A4): pior faixa da gráfica, 10,20 por folha / 8 slots
PAPEL_SLOT_A4 = 0.375         # R$ 3 por folha A4 ÷ 8 slots
PRECO_ADESIVO_A4 = 10.0       # Vinil Adesivo Holográfico (foil, A4): adesivo avulso (1 unidade) a R$ 10,00, enquanto for A4 (não cobre o custo da folha com 1 unidade: decisão do Chelis, ver docs/memoria_projeto.md)
PRECO_KIT_A4 = 675.0          # no lote de 100: 6,75 por adesivo; conta 104 slots (13 folhas de 8), como o Leitoso conta 108 (6 páginas) para o lote de 100
KIT_SLOTS_A4 = 104
# Faixas da gráfica para a folha A4 (R$ por folha), pelo número de folhas ARREDONDADO PARA CIMA: [de, até (None = sem limite), preço]
FAIXAS_A4 = [[1, 5, 10.20], [6, 10, 9.20], [11, 50, 7.20], [51, 100, 6.00], [101, None, 5.80]]


def inteiro(x):
    """Arredonda para o inteiro mais próximo (meio sobe). Regra assumida; ver docs/nucleo.md."""
    return int(Decimal(str(x)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def padrao(modo="normal"):
    """Preços de partida de um modo (cópia editável): kits [{slots, preco}], avulso, impressão e colagem."""
    if modo == MODO_FOLHA_A4:  
        return dict(kits=[dict(slots=KIT_SLOTS_A4, preco=PRECO_KIT_A4)], avulso=PRECO_ADESIVO_A4, colagem=COLAGEM_SLOT, impressao_slot=IMPRESSAO_SLOT_A4,
                    papel=PAPEL_SLOT_A4, caixa=CAIXA_SLOT_A4, bulk=BULK_SLOT, faixas_a4=[list(f) for f in FAIXAS_A4])
    t = TABELAS[modo]
    d = dict(kits=[dict(slots=t["kit_slots"], preco=t["kit_preco"])], avulso=t["avulso"], colagem=COLAGEM_SLOT)
    if modo in MODOS_A3:
        d.update(impressao_pagina=IMPRESSAO_PAGINA, papel=0.0, caixa=CAIXA_SLOT, bulk=BULK_SLOT)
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
    a4 = modo == MODO_FOLHA_A4
    paginas = math.ceil(slots / (SLOTS_POR_FOLHA_A4 if a4 else SLOTS_POR_PAGINA))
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
        avulso_total = inteiro(resto * float(p["avulso"]))
        menor = kits_def[-1] if kits_def else None
        if menor and avulso_total > float(menor["preco"]):  # nunca cobra mais por menos slots: o avulso é limitado ao preço do menor kit (ex.: 100 slots = o kit de 108, R$ 150, e não 100 x 2)
            kit_final = dict(slots=resto, kit=int(menor["slots"]), qtd=1, preco=inteiro(menor["preco"]))
        else:
            kit_final = dict(slots=resto, kit=None, qtd=1, preco=avulso_total)  # sem kit menor: cobra por slot avulso
    pago = inteiro(pago) + (kit_final["preco"] if kit_final else 0)
    if a4:  # o preço é por adesivo (kit/avulso), como no Leitoso; as folhas incompletas ficam por conta do Chelis (completar, oferecer mais, esperar outros pedidos)
        return _fechar_a4(slots, paginas, p, dict(kits=kits, usados=usados, kit_final=kit_final, resto=resto, pago=pago))
    if modo in MODOS_A3:
        impressao = paginas * float(p["impressao_pagina"])
    else:
        pag_kits = sum(u["qtd"] * u["slots"] for u in usados) // SLOTS_POR_PAGINA
        n_kits_base = sum(u["qtd"] for u in usados)
        impressao = n_kits_base * float(p["impressao_kit"]) + max(paginas - pag_kits, 0) * float(p["impressao_pagina_extra"])
    # a colagem é paga pelos adesivos da PÁGINA inteira (páginas × 18), mesmo que o pedido não a complete: os slots que sobram
    # (completados às custas do pedido) também precisam ser colados
    colagem = inteiro(paginas * SLOTS_POR_PAGINA * float(p["colagem"]))
    papel, caixa, bulk = _outros_custos(slots, paginas * SLOTS_POR_PAGINA, p)
    custo = round(impressao + papel + colagem + caixa + bulk, 2)
    return dict(slots=slots, paginas=paginas, kits=kits, usados=usados, kit_final=kit_final, resto=resto, pago=pago,
                impressao=round(impressao, 2), impressao_real=round(impressao, 2), papel=papel, colagem=colagem, caixa=caixa, bulk=bulk,
                custo=custo, custo_real=custo, lucro=round(pago - custo, 2))


def _numero(v):
    try:
        return float(v) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None


def _outros_custos(slots, adesivos_folhas, p):
    """Papel (folhas inteiras), caixa e bulk (só os slots do pedido), em R$."""
    return (round(adesivos_folhas * float(p.get("papel") or 0), 2), round(slots * float(p.get("caixa") or 0), 2), round(slots * float(p.get("bulk") or 0), 2))


def preco_folha_a4(folhas, faixas=None):
    """R$ por folha que a gráfica cobra para esse número de folhas (já arredondado para cima)."""
    for de, ate, preco in (faixas or FAIXAS_A4):
        if folhas >= de and (ate is None or folhas <= ate):
            return float(preco)
    return float((faixas or FAIXAS_A4)[-1][2])


def _fechar_a4(slots, paginas, p, preco):
    """Custos do Vinil Adesivo Holográfico (foil, A4, 8 por folha); o valor cobrado (`preco`) vem do kit/avulso.

    Impressão, papel e colagem pagam a folha inteira (folhas x 8 x valor por adesivo); caixa e bulk contam só os slots do pedido.
    A impressão da tabela usa 1,275 por adesivo (10,20 por folha, a pior faixa da gráfica) para todos os pedidos; `impressao_real`
    usa a faixa da gráfica para o número de folhas (arredondado para cima) e serve para saber o custo verdadeiro antes de dar desconto.
    """
    adesivos = paginas * SLOTS_POR_FOLHA_A4
    impressao = round(adesivos * float(_numero(p.get("impressao_slot")) or 0), 2)
    faixa = preco_folha_a4(paginas, p.get("faixas_a4")) if paginas else 0.0
    impressao_real = round(paginas * faixa, 2)
    colagem = inteiro(adesivos * float(p["colagem"]))
    papel, caixa, bulk = _outros_custos(slots, adesivos, p)
    custo = round(impressao + papel + colagem + caixa + bulk, 2)
    return dict(slots=slots, paginas=paginas, formato="A4", slots_por_pagina=SLOTS_POR_FOLHA_A4, adesivos=adesivos,
                impressao=impressao, impressao_real=impressao_real, faixa_folha=faixa, papel=papel, colagem=colagem, caixa=caixa, bulk=bulk,
                custo=custo, custo_real=round(custo - impressao + impressao_real, 2), lucro=round(preco["pago"] - custo, 2),
                faltam_precos=[], **preco)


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
                pago=soma("pago"), impressao=round(soma("impressao"), 2), impressao_real=round(soma("impressao_real"), 2),
                papel=round(soma("papel"), 2), colagem=soma("colagem"), caixa=round(soma("caixa"), 2), bulk=round(soma("bulk"), 2),
                custo=round(soma("custo"), 2), custo_real=round(soma("custo_real"), 2), lucro=round(soma("lucro"), 2),
                faltam_precos=sorted({k for r in partes for k in r.get("faltam_precos", [])}))

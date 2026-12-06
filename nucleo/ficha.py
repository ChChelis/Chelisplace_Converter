"""Ficha do Obsidian (`Pedido <Cliente>.md`), modelo do /clientrundown (docs/referencia_processo.md §5)."""
from . import orcamento



def _lista(itens):
    """Itens numerados; cada item é um nome ou {nome, id}. Cópias repetidas ficam linha a linha."""
    return "\n".join(f"{i}. {x['nome'] if isinstance(x, dict) else x}" for i, x in enumerate(itens, 1))


def _n(x):
    """Número em pt-BR para a parte confidencial: inteiro sem casas, senão até 4 casas com vírgula."""
    x = float(x)
    return str(int(x)) if x == int(x) else f"{x:.4f}".rstrip("0").rstrip(".").replace(".", ",")


def raciocinio(r, p, slots, descontos, pago, partes=None, modo="normal", precos=None):
    """Linhas (confidenciais) que explicam o preço: divisão em kits, descontos possíveis e custo."""
    a4 = r.get("formato") == "A4"
    L = ["Como o valor foi calculado", f"\t- {slots} slots = {r['paginas']} " + ("folhas A4 de Vinil Adesivo Holográfico (foil, 8 slots cada)" if a4 else "páginas A3 de Vinil Adesivo Leitoso (não foil)")]
    if a4:
        L.append(f"\t- {r['paginas']} folha(s) A4 × {_n(r['folha_preco']) if r.get('folha_preco') is not None else '?'} (cada folha é cobrada inteira) = {_n(r['pago'])}")
    for u in r["usados"]:
        L.append(f"\t- {u['qtd']} × kit de {u['slots']} slots ({_n(u['qtd'] * u['slots'] / orcamento.SLOTS_POR_PAGINA)} pág.) = {_n(u['qtd'] * u['preco'])}")
    kf = r.get("kit_final")
    if kf:
        if kf["kit"]:
            L.append(f"\t- {kf['qtd']} × kit final de {kf['kit']} slots (sobraram {kf['slots']}) = {_n(kf['preco'])}")
        else:
            L.append(f"\t- {kf['slots']} slots avulsos × {_n(p['avulso'])} = {_n(kf['preco'])}")
    L.append(f"\t- Valor da tabela = {_n(r['pago'])}")
    if partes and len(partes) > 1:  # vários pedidos juntos: kits incompletos se completam
        sep = [(t, orcamento.calcular(n, 0, modo, precos)["pago"]) for t, n in partes]
        soma = sum(v for _, v in sep)
        L.append("Pedidos separados × juntos")
        L += [f"\t- {t} ({n} slots) sozinho = {_n(v)}" for (t, n), (_, v) in zip(partes, sep)]
        L.append(f"\t- Soma separados = {_n(soma)}; juntos ({slots} slots) = {_n(r['pago'])}; economia = {_n(soma - r['pago'])}")
    if pago != r["pago"]:
        L.append(f"\t- Valor cobrado = {_n(pago)} ({'desconto de ' + _n(r['pago'] - pago) if pago < r['pago'] else 'acréscimo de ' + _n(pago - r['pago'])} sobre a tabela)")
    custo = r.get("custo_real", r["impressao"] + r["colagem"])   # com a impressão REAL da gráfica (faixa por nº de folhas): é o custo verdadeiro antes de dar desconto
    lucro_tab = r["pago"] - custo
    kits = [k["preco"] / k["slots"] for k in p["kits"] if k["slots"] > 0]
    d = descontos or {}
    taxa = float(d["slot"]) if d.get("slot") else (min(kits) if kits else 0)
    pct = float(d["pct"]) if d.get("pct") is not None else 10.0
    if taxa:
        preco = orcamento.inteiro(slots * taxa)
        L.append("Descontos possíveis (sobre o valor da tabela)")
        L.append(f"\t- Todos os slots a {_n(round(taxa, 4))}: {slots}x{_n(round(taxa, 4))} = {_n(preco)} (desconto de {_n(r['pago'] - preco)}; lucro {_n(preco - custo)})")
        cede = orcamento.inteiro(r["pago"] * pct / 100)  # a % é do valor do pedido (não do lucro: o cliente nunca vê o lucro)
        L.append(f"\t- Desconto de {_n(pct)}% sobre o pedido ({_n(round(r['pago'] * pct / 100, 2))} → {_n(cede)}): {_n(r['pago'] - cede)} (lucro {_n(lucro_tab - cede)})")
    return L


def gerar(cliente, telefone, fontes, alteracoes, conclusao, modo, precos, chave_pix="<CHAVE_PIX>", pago=None, descontos=None, slots_orc=None, grupos=None):
    """fontes: [{titulo, frentes:[...], versos:[...]}]; alteracoes: [{titulo, itens:[{texto, ...}]}].

    descontos: {slot, pct} (preço por slot do desconto e % do lucro); slots_orc: slots do orçamento (se diferir da lista).
    grupos: pedido misto (ex.: A3 normal + A4 foil), lista de dict(frentes, versos, modo, precos): o valor é a soma dos grupos.
    Devolve (markdown, resumo do orçamento). Tudo antes de '#### Confidencial' vai ao cliente; o raciocínio do preço fica dentro dele.
    """
    slots = sum(len(f.get("frentes", [])) + len(f.get("versos", [])) for f in fontes)
    n_orc = slots_orc if slots_orc is not None else slots
    p = {**orcamento.padrao(modo), **(precos or {})}
    r = orcamento.calcular(n_orc, 0, modo, precos) if not grupos else orcamento.calcular_misto(grupos)
    if pago is None:
        pago = r["pago"]
    L = ["#### Nome", cliente, "#### Número", telefone, f"### Pedido: {slots} slots"]
    for n, f in enumerate(fontes, 1):
        fr, ve = f.get("frentes", []), f.get("versos", [])
        L.append(f"#### {n}. {f['titulo']} → {len(fr) + len(ve)} slots")
        if f.get("nota"):
            L.append(f["nota"])
        if ve:
            L += ["##### Frentes", _lista(fr), "##### Versos", _lista(ve)]
        else:
            L.append(_lista(fr))
    if alteracoes:
        L.append("### Alterações")
        for a in alteracoes:
            L.append(f"#### {a['titulo']}")
            linhas = []
            for i, it in enumerate(a["itens"], 1):
                linhas.append(f"{i}. {it['texto']}")  # texto puro: as miniaturas aparecem só na página e no PDF
            L.append("\n".join(linhas))
    if conclusao:
        L += ["#### Conclusão", conclusao]
    if grupos:
        return _fim_misto(L, r, pago, chave_pix), r
    pag = r["paginas"]
    col = float(p["colagem"])
    if modo == "normal":
        imp = f"{pag}x{_n(p['impressao_pagina'])} = {_n(r['impressao'])}"
    else:
        imp = _n(r["impressao"])
    L += [f"### Valor do pedido: {_n(pago)} reais", "#### Confidencial", f"Pago = {_n(pago)}"]
    partes = [(f["titulo"], len(f.get("frentes", [])) + len(f.get("versos", []))) for f in fontes]
    L += raciocinio(r, p, n_orc, descontos, pago, partes if slots_orc is None or slots_orc == slots else None, modo, precos)
    L += ["Custo", f"\t- Impressão: {imp}"] + _linhas_real(r) + _linhas_custo(r, f"{r['paginas']} {'folhas A4' if r.get('formato') == 'A4' else 'páginas'} x {r.get('slots_por_pagina', orcamento.SLOTS_POR_PAGINA)} adesivos x{_n(col)}", pago) + ["### Pix", chave_pix]
    return "\n".join(L) + "\n", r


def _linhas_grupo(rotulo, g):
    """Como o valor de UM grupo (A3 normal ou A4 foil) foi calculado."""
    if g.get("formato") == "A4":
        pre = _n(g["folha_preco"]) if g.get("folha_preco") is not None else "?"
        return [f"\t- {rotulo}: {g['slots']} slots = {g['paginas']} folha(s) A4 de 8 × {pre} (cada folha é cobrada inteira) = {_n(g['pago'])}"]
    L = [f"\t- {rotulo}: {g['slots']} slots = {g['paginas']} página(s) A3"]
    for u in g["usados"]:
        L.append(f"\t\t- {u['qtd']} × kit de {u['slots']} slots = {_n(u['qtd'] * u['preco'])}")
    kf = g.get("kit_final")
    if kf:
        L.append(f"\t\t- {kf['qtd']} × kit final de {kf['kit']} slots (sobraram {kf['slots']}) = {_n(kf['preco'])}" if kf["kit"] else f"\t\t- {kf['slots']} slots avulsos = {_n(kf['preco'])}")
    return L


def _fim_misto(L, r, pago, chave_pix):
    """Valor, raciocínio e custo de um pedido com Vinil Adesivo Leitoso (não foil, A3) e Vinil Adesivo Holográfico (foil, A4)."""
    L += [f"### Valor do pedido: {_n(pago)} reais", "#### Confidencial", f"Pago = {_n(pago)}", "Como o valor foi calculado (pedido misto)"]
    for g in r["grupos"]:
        L += _linhas_grupo("Vinil Adesivo Holográfico (foil, A4)" if g.get("formato") == "A4" else "Vinil Adesivo Leitoso (não foil, A3)", g)
    L.append(f"\t- Valor da tabela = {_n(r['pago'])}")
    if pago != r["pago"]:
        L.append(f"\t- Valor cobrado = {_n(pago)} ({'desconto de ' + _n(r['pago'] - pago) if pago < r['pago'] else 'acréscimo de ' + _n(pago - r['pago'])} sobre a tabela)")
    if r["faltam_precos"]:
        L.append("\t- ATENÇÃO: faltam preencher na tabela: " + ", ".join(r["faltam_precos"]))
    L += ["Custo", f"\t- Impressão: {_n(r['impressao'])}"] + _linhas_real(r) + _linhas_custo(
        r, f"{r['adesivos']} adesivos ({r['paginas_a3']} págs A3 x 18 + {r['paginas_a4']} folhas A4 x 8)", pago) + ["### Pix", chave_pix]
    return "\n".join(L) + "\n"


def _linhas_real(r):
    """Impressão REAL na gráfica (faixa pelo número de folhas) quando difere da usada na tabela de preços."""
    if r.get("impressao_real") is None or abs(r["impressao_real"] - r["impressao"]) < 0.005:
        return []
    return [f"\t- Impressão real na gráfica: {_n(r['impressao_real'])} ({_n(round(r['impressao_real'] - r['impressao'], 2))} em relação à tabela; os descontos acima usam o real)"]


def _linhas_custo(r, colagem_txt, pago):
    """Papel, colagem, caixa, bulk e o lucro (tabela × custo real)."""
    L = []
    if r.get("papel"):
        L.append(f"\t- Papel: {_n(r['papel'])}")
    L.append(f"\t- Colagem: {colagem_txt} = {_n(r['colagem'])}")
    L += [f"\t- Caixa: {_n(r.get('caixa', 0))}", f"\t- Bulk: {_n(r.get('bulk', 0))}"]
    custo = r.get("custo", r["impressao"] + r["colagem"])
    L.append(f"\t- Lucro: {_n(pago)}-{_n(custo)} = {_n(round(pago - custo, 2))}")
    return L

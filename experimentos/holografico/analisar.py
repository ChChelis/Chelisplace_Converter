"""Efeito de cada fator (curva, calor, saturação) e interações a partir do avaliacao.csv preenchido.
Uso: python experimentos/holografico/analisar.py [avaliacao.csv]
Efeito principal = média das 4 cartas COM o fator - média das 4 SEM. Interação 2x = média onde os dois fatores coincidem - média onde diferem
(ou, na 3x, produto dos sinais). Notas vazias são ignoradas."""
import csv, itertools, json, sys
from pathlib import Path

AQUI = Path(__file__).parent
arq = Path(sys.argv[1]) if len(sys.argv) > 1 else AQUI / "avaliacao.csv"
mapa = json.loads((AQUI / "mapa_slots.json").read_text(encoding="utf-8"))["slots"]
FAT = ("curva", "calor", "saturacao")
COLS = ["nota_preto", "nota_vivacidade_meio_tom", "nota_holo_preservado", "nota_legibilidade_texto"]
linhas = list(csv.DictReader(open(arq, encoding="utf-8-sig")))


def nota(r, c):
    try: return float(str(r[c]).replace(",", "."))
    except (ValueError, KeyError): return None


def media(v): return sum(v) / len(v) if v else float("nan")


cartas = {r["codigo"]: r for r in linhas if r["codigo"].startswith("S")}
print(f"Cartas com alguma nota: {sum(any(nota(r, c) is not None for c in COLS) for r in cartas.values())}/8\n")
for c in COLS:
    dados = {s: nota(cartas[f"S{s}"], c) for s in mapa if f"S{s}" in cartas and nota(cartas[f"S{s}"], c) is not None}
    print(f"== {c}  (n={len(dados)})")
    if len(dados) < 8: print("   (faltam notas: efeitos só valem com as 8 cartas)")
    sinal = lambda s, f: 1 if mapa[s][f] else -1
    for f in FAT:
        com = [v for s, v in dados.items() if sinal(s, f) > 0]; sem = [v for s, v in dados.items() if sinal(s, f) < 0]
        print(f"   {f:10s} efeito {media(com) - media(sem):+.2f}   (com {media(com):.2f} / sem {media(sem):.2f})")
    for a, b in itertools.combinations(FAT, 2):
        pos = [v for s, v in dados.items() if sinal(s, a) * sinal(s, b) > 0]; neg = [v for s, v in dados.items() if sinal(s, a) * sinal(s, b) < 0]
        print(f"   {a}×{b:10s} interação {media(pos) - media(neg):+.2f}")
    pos = [v for s, v in dados.items() if sinal(s, "curva") * sinal(s, "calor") * sinal(s, "saturacao") > 0]
    neg = [v for s, v in dados.items() if sinal(s, "curva") * sinal(s, "calor") * sinal(s, "saturacao") < 0]
    print(f"   3 fatores  interação {media(pos) - media(neg):+.2f}")
    if dados:
        melhor = max(dados, key=dados.get); print(f"   melhor carta: slot {melhor} ({mapa[melhor]['descricao']}) nota {dados[melhor]:g}")
print("\n== Pretos (nota_preto): ranking")
pretos = sorted(((nota(r, "nota_preto"), r["codigo"], r["descricao"]) for r in linhas if r["codigo"].startswith("B") and nota(r, "nota_preto") is not None), reverse=True)
for n, cod, d in pretos: print(f"   {cod}: {n:g}  {d}")
print("\n== Realces: primeiro H com nota_holo_preservado <= 3 sugere onde os pontinhos já incomodam")
for r in linhas:
    if r["codigo"].startswith("H") and nota(r, "nota_holo_preservado") is not None: print(f"   {r['codigo']} {r['descricao']}: holo {r['nota_holo_preservado']}")

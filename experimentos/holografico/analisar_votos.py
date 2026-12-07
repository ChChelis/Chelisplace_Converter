"""Lê o documento de votos da página de votação (JSON baixado com ArtifactData) e mostra o efeito de cada fator.
Uso: python experimentos/holografico/analisar_votos.py caminho/rodada1.json
Efeito principal = média das cartas COM o fator - média das SEM (4 contra 4; a carta 5 vale 3 em tudo por definição).
Interação de 2 fatores = média onde coincidem - média onde diferem."""
import itertools, json, sys
from pathlib import Path

AQUI = Path(__file__).parent
FAT = ("curva", "calor", "saturacao")
PERG = {"p": "preto", "v": "vivacidade do meio-tom", "h": "holo preservado", "t": "texto pequeno"}
mapa = json.loads((AQUI / "mapa_slots.json").read_text(encoding="utf-8"))["slots"]
d = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
if "data" in d and "notas" not in d: d = d["data"]          # tolera o envelope do ArtifactData
media = lambda v: sum(v) / len(v) if v else float("nan")
sinal = lambda s, f: 1 if mapa[str(s)][f] else -1

print(f"PDF impresso: {d.get('pdf') or '?'} | orientação: {d.get('orientacao') or '?'} | luz: {', '.join(d.get('luz', [])) or '?'}")
print(f"Concluído: {d.get('concluido')} ({d.get('enviado_em', '-')})\n")
tot = {}
for k, nome in PERG.items():
    notas = {s: (d.get("notas", {}).get(f"S{s}", {}) or {}).get(k) for s in range(1, 9)}
    ok = {s: v for s, v in notas.items() if v}
    print(f"== {nome} (cartas com nota: {len(ok)}/8)")
    if len(ok) < 8: print("   (faltam notas)")
    for f in FAT:
        com = [v for s, v in ok.items() if sinal(s, f) > 0]; sem = [v for s, v in ok.items() if sinal(s, f) < 0]
        e = media(com) - media(sem); tot.setdefault(f, []).append(e)
        print(f"   {f:10s} efeito {e:+.2f}  (com {media(com):.2f} / sem {media(sem):.2f})")
    for a, b in itertools.combinations(FAT, 2):
        pos = [v for s, v in ok.items() if sinal(s, a) * sinal(s, b) > 0]; neg = [v for s, v in ok.items() if sinal(s, a) * sinal(s, b) < 0]
        print(f"   {a}×{b} interação {media(pos) - media(neg):+.2f}")
    if ok:
        mel = max(ok, key=ok.get); print(f"   melhor carta: {mel} ({mapa[str(mel)]['descricao']}) nota {ok[mel]}")
print("\n== Resumo: efeito médio por fator (soma das 4 perguntas / 4)")
for f in FAT:
    v = [x for x in tot.get(f, []) if x == x]; print(f"   {f:10s} {media(v):+.2f}")
print("   (> +0,5 ajuda; < -0,5 piora; entre os dois, empate → fica de fora)")
print("\n== Pretos (nota 1-5, maior melhor)")
for c, n in sorted(((c, n) for c, n in (d.get("pretos") or {}).items() if n), key=lambda x: -x[1]): print(f"   {c}: {n}")
print(f"\n== Realces: primeiro com pontinhos visíveis: {d.get('realce') or '?'}  (H1=2%, H2=4%, H3=6%, H4=8%, H5=10%, H6=15%)")
print("\n== Gráfica")
for k in ("g_cmyk", "g_tinta", "g_perfil", "g_rip"): print(f"   {k}: {d.get(k) or '-'}")
print(f"\nObservações: {d.get('obs') or '-'}\nFotos/vídeos anexados: {len(d.get('fotos', []))}")

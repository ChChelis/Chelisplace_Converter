# Teste holográfico A4 (experimento, não toca em `nucleo/`)

Folha A4 (2480×3508 px, 300 dpi) com 8 cartas da mesma arte em fatorial 2×2×2 (curva, calor, saturação) e faixas de apoio (pretos, rampas, realces).

## Regenerar
```
python experimentos/holografico/gerar.py        # PDFs, prévias, mapa, avaliacao.csv
python experimentos/holografico/verificar.py    # confere tamanho, CMYK lido de volta, TAC, ordem dos slots
python experimentos/holografico/analisar.py     # depois de preencher avaliacao.csv
```
Precisa de numpy, Pillow, pypdf, pypdfium2 (prévia) e `pdfimages` (verificar). Parâmetros no topo de `gerar.py`.

## Arquivos
- `teste_A4_cmyk.pdf`: caminho A (CMYK com valores controlados). `teste_A4_rgb.pdf`: caminho B (RGB como hoje, sRGB embutido). Mande o que a gráfica aceitar.
- `previa_*.png`: prévia. **A prévia CMYK não tem a cor real** (o renderizador converte CMYK de forma ingênua; pretos aparecem amarronzados).
- `mapa_slots.json/.md`: slot → combinação. Número do slot impresso (preto, 6 pt) no canto da sangria de cada carta.
- `avaliacao.csv` + `analisar.py`: notas 1–5 (preto, vivacidade do meio-tom, holo preservado, legibilidade, observações) e efeitos.
- `candidatas.jpg`: as 3 artes candidatas. `recomendacoes_nucleo.md`: o que mudaria no `nucleo/` (não aplicado).

## Arte escolhida
Pasta do Drive `FelipeDuca_Foil` (200+ arquivos, 3264×4440 = 4× o canvas 816×1110; o conector só baixa arquivos até 10 MB, então a maioria dos PNG ficou inacessível). **Só olhei uma amostra (5 cartas)**, não a pasta toda. Escolhida: `Shared Animosity (Normal) [LTC] (1FFHxHs_6X_WcagyJbRTqm7wKDIzwUJnM).jpg`: sombra com detalhe (cavalaria à esquerda), meios-tons grandes (céu de pôr do sol), caixa clara de pergaminho com texto, laranja/vermelho saturado, texto pequeno (créditos). Descartadas: Temur Sabertooth (sem caixa clara nem sombra profunda), Sylvan Library (verde, sem luzes claras). O gerador reduz 4× direto para 816×1110. A imagem não foi commitada (3 MB); baixe pelo Drive e passe `--arte caminho`.
Rodada 2: falta escolher uma arte escura e uma clara (não vi o bastante da pasta para indicar).

## Fórmulas (no RGB, antes dos Níveis; ordem: saturação → curva → calor → Níveis 15–255 gama 1,03 → conversão)
- **Saturação** (≈ Vibrance +40, hipótese minha): `s' = s·(1+0,40·(1−s))` em HSV (handoff: 0,25; subi para ficar acima do limiar visível); matiz e valor (máximo dos canais) preservados.
- **Curva**: `V' = V^0,7` sobre o brilho V = max(R,G,B), com matiz e saturação HSV mantidos (clareia meios-tons; 0 e 1 fixos). Parâmetro `EXPOENTE_CURVA`.
- **Calor** (equivalente impresso do Multiply com camada rosa; redesenhado): `w = exp(−((L−0,30)/0,22)²) · (1−0,5·s)` (L = luma Rec.709 do valor codificado, s = saturação HSV); `G *= 1−0,20·w`, `B *= 1−0,12·w`. Pesa sombras e meios-tons escuros e deixa as luzes (prata nua); cores saturadas recebem metade. **Valores 4× os do handoff (0,05/0,03), escolha minha** para o efeito ser detectável (com 0,10/0,06 a diferença era ~2 níveis). Nenhum dos valores de calor, curva ou saturação tem validação em impressão; vieram de uma conversa de planejamento, como pontos de partida.
- **Níveis**: `montagem.aplicar_niveis` (importado, não copiado), só nas cartas. O preto da arte vira RGB 15, como hoje.

## Conversão para CMYK (caminho A) — LIMITE IMPORTANTE
Neste ambiente **não havia perfil ICC CMYK** (nem FOGRA39). Foi usada **conversão própria** (aproximação, não é a de um perfil): `c0=1−R` etc.; `K = k0^1,6` (k0 = min(c0,m0,y0)); `CMY = (c0−K)/(1−K)`; CMY reduzidos proporcionalmente para total ≤ 260−3 % (margem para o ruído do JPEG). Efeito: preto RGB 0 vira K100 puro; RGB 15 vira um preto composto (~K91 + CMY 37). `Image.convert("CMYK")` do Pillow **não** é usado.
O caminho ICC existe em `rgb_para_cmyk` (Pillow `ImageCms`, relativa colorimétrica + compensação de ponto preto) e liga ao definir `PERFIL_ICC` (ou achar `CoatedFOGRA39.icc` no Windows); **está implementado mas não foi testado aqui**.

## PDF
Escrito direto (sem Pillow PDF): cartas como JPEG qualidade 100 sem subamostragem (CMYK com `/Decode [1 0 1 0 1 0 1 0]`, convenção Adobe do Pillow), faixas e etiquetas como **vetor** com os valores `k` exatos. Sem OutputIntent. Caminho B: cartas e faixas em RGB com sRGB embutido (`EMBUTIR_SRGB=False` tira o perfil).

## Faixas de apoio
Direita (259 px): seta TOPO/UP, pretos B1–B8, recorte X1 da carta de referência (slot 5), rampas RC/RM/RY (0–100 %). Inferior (206 px): rampa K1–K11 (0–100 %) e realces H1–H6 (2, 4, 6, 8, 10, 15 %). **Os patches ficam menores que 3×3 cm** (≈1×0,8 cm na direita, 1×1,1 cm embaixo): é o que cabe nas sobras da folha. Pretos: B7 = RGB 15 pela conversão, B8 = RGB 0 pela conversão (no caminho B os pretos são RGB 0…30 e dois tintados). Nada passa de 260 % (o gerador avisa e omite o que passar).

## Limites conhecidos
- A folha A4 ocupa a página inteira: impressoras de toner costumam ter margem não imprimível de ~4 mm. Pergunte à gráfica se ela imprime em folha maior e apara.
- Mesmo passo e rotação da produção (cartas coladas, 12 px de vão vertical).
- Hipóteses de calor, curva e conversão são pontos de partida; o teste impresso decide.

## Dezembro/2026: do teste para o site
- Receita `misto` (mistura por tom, slots 6 + 8) e `misto_preto` (hipótese) passaram para `nucleo/foil_cor.py`; ver `docs/site.md`.
- **Exposição ao "problema do Oculus"** (cor fria, escura e saturada, onde a tinta translúcida sobre a prata vira cor clara): métrica calibrada com as 8 cartas da página impressa (Oculus 0,42; as outras 7 entre 0,06 e 0,19). Aplicada a 196 das imagens do pedido do Felipe (primeira página da pasta do Drive, 80%): `felipe_risco.csv` e `felipe_exposicao_alta.jpg`. Calibração com **um único caso ruim**: indica exposição, não prevê falha.

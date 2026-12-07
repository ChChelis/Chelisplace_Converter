# Recomendações para o `nucleo/` (NÃO aplicadas)

Só valem depois do resultado impresso e com aprovação explícita do Chelis. Hipóteses a confirmar:

1. **Modo de cor do PDF** (`montagem.exportar_pdf`): se B1/B7/B8 (pretos) e a rampa K mostrarem preto melhor em CMYK que em RGB, exportar CMYK com conversão por perfil (não `convert("CMYK")`), se a gráfica confirmar que não reconverte.
2. **Níveis (`NIVEIS = 15–255, gama 1,03`)**: o preto de saída 15 pode virar preto composto/cinza no RIP. Se RGB 0 (B8 / B1 no caminho B) ficar melhor que RGB 15, reavaliar o preto de saída 15 (ou aplicar Níveis só em cartas e não no preto).
3. **Pré-tratamento da imagem** (`imagem.preparar` ou etapa nova): incluir curva de meios-tons / calor / saturação conforme o fator vencedor (`analisar.py`).
4. **Realces**: se H1–H4 mostrarem pontinhos feios, zerar luzes abaixo de ~8 % (deixa a prata nua).
5. **Conversão CMYK→RGB sem perfil** em `imagem.preparar`: se a origem for CMYK, converter com perfil.

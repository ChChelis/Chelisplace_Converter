import unittest

from nucleo import orcamento


class TestOrcamentoA4(unittest.TestCase):
    def test_a3_nao_muda(self):
        r = orcamento.calcular(100, 8, "normal")
        self.assertEqual((r["slots"], r["paginas"], r["colagem"]), (108, 6, round(6 * 18 * 0.13)))
        self.assertNotIn("formato", r)

    def test_folha_a4_8_por_folha_cobrada_inteira_e_custo_novo(self):
        r = orcamento.calcular(10, 0, "foil_a4", dict(folha_preco=30.0))
        self.assertEqual((r["paginas"], r["formato"], r["adesivos"]), (2, "A4", 16))   # 10 slots = 2 folhas (a 2ª incompleta, paga inteira)
        self.assertEqual(r["pago"], 60)
        self.assertEqual(r["impressao"], round(16 * 1.275, 2))   # 10,20 por folha: a pior faixa da gráfica, para todos os pedidos
        self.assertEqual(r["papel"], 6.0)                        # R$ 3 por folha = 0,375 por adesivo, folha inteira (16 adesivos)
        self.assertEqual(r["colagem"], round(2 * 8 * 0.13))      # colagem pela folha inteira
        self.assertEqual((r["caixa"], r["bulk"]), (0.4, 0.5))    # só os 10 slots do pedido
        self.assertEqual(r["custo"], round(20.4 + 6.0 + r["colagem"] + 0.4 + 0.5, 2))
        self.assertEqual(r["lucro"], round(60 - r["custo"], 2))
        self.assertEqual(r["faltam_precos"], [])

    def test_leitoso_a3_custo_por_adesivo(self):
        r = orcamento.calcular(100, 8, "normal")   # 108 slots = 6 páginas
        self.assertEqual((r["impressao"], r["papel"], r["caixa"], r["bulk"]), (84.0, 0.0, 4.32, 5.4))
        self.assertEqual(r["colagem"], round(108 * 0.13))
        self.assertEqual(r["custo"], round(84 + r["colagem"] + 4.32 + 5.4, 2))

    def test_faixas_da_grafica_pelo_numero_de_folhas_arredondado_para_cima(self):
        f = orcamento.preco_folha_a4
        self.assertEqual([f(n) for n in (1, 5, 6, 10, 11, 50, 51, 100, 101, 400)], [10.2, 10.2, 9.2, 9.2, 7.2, 7.2, 6.0, 6.0, 5.8, 5.8])
        for slots, folhas, faixa in ((97, 13, 7.2), (88, 11, 7.2), (80, 10, 9.2), (81, 11, 7.2), (40, 5, 10.2), (41, 6, 9.2)):   # 12,1 / 12,5 / 12,8 viram 13
            r = orcamento.calcular(slots, 0, "foil_a4")
            self.assertEqual((r["paginas"], r["faixa_folha"]), (folhas, faixa))

    def test_impressao_real_na_faixa_vs_tabela_para_saber_o_custo_antes_do_desconto(self):
        r = orcamento.calcular(8 * 12 + 1, 0, "foil_a4", dict(folha_preco=20.0))   # 13 folhas
        self.assertEqual(r["paginas"], 13)
        self.assertEqual(r["impressao"], round(13 * 8 * 1.275, 2))   # 132,60 provisionado (10,20 por folha)
        self.assertEqual(r["impressao_real"], round(13 * 7.2, 2))    # 93,60 de verdade
        self.assertEqual(round(r["custo"] - r["custo_real"], 2), 39.0)

    def test_holografico_adesivo_avulso_9_a_folha_de_8_sai_por_72(self):
        r = orcamento.calcular(10, 0, "foil_a4")   # 2 folhas, cada uma cobrada inteira
        self.assertEqual((r["folha_preco"], r["pago"], r["faltam_precos"]), (72.0, 144, []))
        self.assertEqual(orcamento.calcular(9, 0, "foil_a4")["pago"], 144)   # 9 slots = 2 folhas, as duas pagas inteiras

    def test_sem_preco_nenhum_avisa_em_vez_de_inventar(self):
        r = orcamento.calcular(16, 0, "foil_a4", dict(preco_adesivo=None, folha_preco=None))
        self.assertEqual((r["paginas"], r["pago"]), (2, 0))
        self.assertEqual(r["faltam_precos"], ["preco_adesivo"])
        self.assertEqual(orcamento.padrao("foil_a4")["preco_adesivo"], 9.0)
        self.assertEqual(orcamento.padrao("foil_a4")["papel"], 0.375)

    def test_equivalencias_a3_a4(self):
        # 72 slots: 4 folhas A3 ou 9 folhas A4; colagem igual (mesmo valor por adesivo)
        a3, a4 = orcamento.calcular(72, 0, "normal"), orcamento.calcular(72, 0, "foil_a4")
        self.assertEqual((a3["paginas"], a4["paginas"]), (4, 9))
        self.assertEqual(a3["colagem"], a4["colagem"])
        # 16 slots: 1 folha A3 (2 em branco) ou 2 folhas A4 (nenhum em branco)
        self.assertEqual((orcamento.calcular(16, 0, "normal")["paginas"], orcamento.calcular(16, 0, "foil_a4")["paginas"]), (1, 2))

    def test_misto_2_folhas_a3_e_1_a4(self):
        r = orcamento.calcular_misto([dict(frentes=36, versos=0, modo="normal"),
                                      dict(frentes=5, versos=0, modo="foil_a4", precos=dict(folha_preco=40.0))])
        self.assertEqual((r["paginas_a3"], r["paginas_a4"]), (2, 1))
        self.assertEqual(r["adesivos"], 2 * 18 + 8)   # 44 adesivos a colar
        n = orcamento.calcular(36, 0, "normal")
        self.assertEqual(r["pago"], n["pago"] + 40)
        self.assertEqual(r["colagem"], n["colagem"] + round(8 * 0.13))
        self.assertEqual(r["faltam_precos"], [])


    def test_ficha_a4_fala_em_folhas_e_8_adesivos(self):
        from nucleo import ficha
        md, r = ficha.gerar("Ana", "", [dict(titulo="x", frentes=["a"] * 10, versos=[])], [], "", "foil_a4", dict(folha_preco=40.0))
        self.assertIn("2 folhas A4 de Vinil Adesivo Holográfico (foil, 8 slots cada)", md)
        self.assertIn("Colagem: 2 folhas A4 x 8 adesivos", md)
        self.assertEqual(r["pago"], 80)


    def test_ficha_de_pedido_misto_soma_os_grupos_e_explica(self):
        from nucleo import ficha
        grupos = [dict(frentes=36, versos=0, modo="normal"), dict(frentes=5, versos=0, modo="foil_a4", precos=dict(folha_preco=40.0))]
        md, r = ficha.gerar("Ana", "", [dict(titulo="x", frentes=["a"] * 41, versos=[])], [], "", "normal", None, pago=None, grupos=grupos)
        n = orcamento.calcular(36, 0, "normal")["pago"]
        self.assertEqual(r["pago"], n + 40)
        self.assertIn(f"### Valor do pedido: {n + 40} reais", md)
        self.assertIn("pedido misto", md)
        self.assertIn("1 folha(s) A4 de 8 × 40", md)
        self.assertIn("44 adesivos (2 págs A3 x 18 + 1 folhas A4 x 8)", md)


if __name__ == "__main__":
    unittest.main()

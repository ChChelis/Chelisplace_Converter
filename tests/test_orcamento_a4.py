import unittest

from nucleo import orcamento


class TestOrcamentoA4(unittest.TestCase):
    def test_a3_nao_muda(self):
        r = orcamento.calcular(100, 8, "normal")
        self.assertEqual((r["slots"], r["paginas"], r["colagem"]), (108, 6, round(6 * 18 * 0.13)))
        self.assertNotIn("formato", r)

    def test_folha_a4_8_por_folha_cobrada_inteira(self):
        r = orcamento.calcular(10, 0, "foil_a4", dict(folha_preco=30.0, impressao_folha=5.0))
        self.assertEqual((r["paginas"], r["formato"], r["adesivos"]), (2, "A4", 16))   # 10 slots = 2 folhas (a 2ª incompleta, paga inteira)
        self.assertEqual(r["pago"], 60)
        self.assertEqual(r["impressao"], 10.0)
        self.assertEqual(r["colagem"], round(2 * 8 * 0.13))   # colagem pela folha inteira
        self.assertEqual(r["faltam_precos"], [])
        self.assertEqual(r["lucro"], round(60 - 10.0 - r["colagem"], 2))

    def test_precos_vazios_avisam_em_vez_de_inventar(self):
        r = orcamento.calcular(16, 0, "foil_a4")
        self.assertEqual((r["paginas"], r["pago"], r["impressao"]), (2, 0, 0.0))
        self.assertEqual(r["faltam_precos"], ["folha_preco", "impressao_folha"])
        self.assertIsNone(orcamento.padrao("foil_a4")["folha_preco"])

    def test_equivalencias_a3_a4(self):
        # 72 slots: 4 folhas A3 ou 9 folhas A4; colagem igual (mesmo valor por adesivo)
        a3, a4 = orcamento.calcular(72, 0, "normal"), orcamento.calcular(72, 0, "foil_a4")
        self.assertEqual((a3["paginas"], a4["paginas"]), (4, 9))
        self.assertEqual(a3["colagem"], a4["colagem"])
        # 16 slots: 1 folha A3 (2 em branco) ou 2 folhas A4 (nenhum em branco)
        self.assertEqual((orcamento.calcular(16, 0, "normal")["paginas"], orcamento.calcular(16, 0, "foil_a4")["paginas"]), (1, 2))

    def test_misto_2_folhas_a3_e_1_a4(self):
        r = orcamento.calcular_misto([dict(frentes=36, versos=0, modo="normal"),
                                      dict(frentes=5, versos=0, modo="foil_a4", precos=dict(folha_preco=40.0, impressao_folha=6.0))])
        self.assertEqual((r["paginas_a3"], r["paginas_a4"]), (2, 1))
        self.assertEqual(r["adesivos"], 2 * 18 + 8)   # 44 adesivos a colar
        n = orcamento.calcular(36, 0, "normal")
        self.assertEqual(r["pago"], n["pago"] + 40)
        self.assertEqual(r["colagem"], n["colagem"] + round(8 * 0.13))
        self.assertEqual(r["faltam_precos"], [])


    def test_ficha_a4_fala_em_folhas_e_8_adesivos(self):
        from nucleo import ficha
        md, r = ficha.gerar("Ana", "", [dict(titulo="x", frentes=["a"] * 10, versos=[])], [], "", "foil_a4", dict(folha_preco=40.0, impressao_folha=6.0))
        self.assertIn("2 folhas A4 (8 slots cada)", md)
        self.assertIn("Colagem: 2 folhas A4 x 8 adesivos", md)
        self.assertEqual(r["pago"], 80)


    def test_ficha_de_pedido_misto_soma_os_grupos_e_explica(self):
        from nucleo import ficha
        grupos = [dict(frentes=36, versos=0, modo="normal"), dict(frentes=5, versos=0, modo="foil_a4", precos=dict(folha_preco=40.0, impressao_folha=6.0))]
        md, r = ficha.gerar("Ana", "", [dict(titulo="x", frentes=["a"] * 41, versos=[])], [], "", "normal", None, pago=None, grupos=grupos)
        n = orcamento.calcular(36, 0, "normal")["pago"]
        self.assertEqual(r["pago"], n + 40)
        self.assertIn(f"### Valor do pedido: {n + 40} reais", md)
        self.assertIn("pedido misto", md)
        self.assertIn("1 folha(s) A4 de 8 × 40", md)
        self.assertIn("44 adesivos (2 págs A3 x 18 + 1 folhas A4 x 8)", md)


if __name__ == "__main__":
    unittest.main()

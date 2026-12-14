import io
import tempfile
import unittest
from pathlib import Path

from PIL import Image

from nucleo import checagem, lorcana, montagem, orcamento, web, xml_mpc


def carta_falsa(tam=(1468, 2048)):
    """Carta no estilo do Lorcast: borda preta reta, sem alfa, arte colorida no meio."""
    im = Image.new("RGB", tam, (1, 1, 1))
    w, h = tam
    for x in range(int(w * 0.06), int(w * 0.94)):
        for y in range(int(h * 0.04), int(h * 0.55), 7):
            im.putpixel((x, y), (200, (x * 3) % 255, 90))
    b = io.BytesIO()
    im.save(b, "PNG")
    return b.getvalue()


class TestOrcamentoLorcana(unittest.TestCase):
    def test_kit_de_60_a_90_e_avulso_2(self):
        r = orcamento.calcular(60, 0, "lorcana")
        self.assertEqual((r["paginas"], r["pago"], r["kits"]), (4, 90, 0))       # 60 slots: o avulso (120) é limitado ao preço do kit
        self.assertEqual(r["kit_final"]["kit"], 72)
        self.assertEqual(orcamento.calcular(72, 0, "lorcana")["pago"], 90)       # kit fechado: R$ 1,25 por slot
        self.assertEqual(orcamento.calcular(120, 0, "lorcana")["pago"], 180)     # 1 kit + 48 slots (limitados a outro kit)
        self.assertEqual(orcamento.calcular(10, 0, "lorcana")["pago"], 20)       # poucas cartas: avulso 2,00
        self.assertAlmostEqual(r["lucro"], 19.6, places=2)                       # mesmo custo do normal (4 páginas)

    def test_normal_continua_igual(self):
        r = orcamento.calcular(100, 0, "normal")
        self.assertEqual((r["pago"], r["paginas"]), (150, 6))
        self.assertEqual(orcamento.padrao("normal")["kits"], [dict(slots=108, preco=150.0)])
        self.assertEqual(orcamento.padrao("lorcana")["kits"], [dict(slots=72, preco=90.0)])
        self.assertEqual(orcamento.padrao("lorcana")["avulso"], 2.0)

    def test_ficha_do_lorcana_gera(self):
        md = web.gerar_ficha("Teste", "", [dict(titulo="Lorcana", frentes=[dict(nome="X")] * 60, versos=[])], [], "", "lorcana", {}, "CHAVE")
        self.assertIn("Valor do pedido: 90 reais", md)


class TestPreparar(unittest.TestCase):
    def test_modo_por_raridade(self):
        self.assertEqual(lorcana.modo_sangria("Enchanted"), "borda")
        self.assertEqual(lorcana.modo_sangria("Iconic"), "borda")
        self.assertEqual(lorcana.modo_sangria("Legendary"), "preto")
        self.assertEqual(lorcana.modo_sangria(None), "preto")

    def test_carta_pronta_tem_tamanho_e_dpi_do_slot(self):
        png = lorcana.preparar_carta(carta_falsa(), "Common")
        im = Image.open(io.BytesIO(png))
        self.assertEqual((im.size, im.mode), ((816, 1110), "RGB"))
        self.assertAlmostEqual(im.info["dpi"][0], 299.9994, places=1)

    def test_imagem_do_large_menor_tambem_serve(self):
        im = Image.open(io.BytesIO(lorcana.preparar_carta(carta_falsa((674, 940)), "Rare")))
        self.assertEqual(im.size, (816, 1110))

    def test_nitidez_media_realca_borda_e_nenhuma_nao_mexe(self):
        base = Image.new("RGB", (60, 60), (100, 100, 100))
        for x in range(30, 60):
            for y in range(60):
                base.putpixel((x, y), (180, 180, 180))
        nenhuma = lorcana.nitidez(base, "nenhuma")
        self.assertEqual(nenhuma.tobytes(), base.tobytes())
        media = lorcana.nitidez(base, "media")
        self.assertGreater(media.getpixel((31, 30))[0], 180)   # o lado claro da borda fica mais claro (halo de nitidez)
        self.assertLess(media.getpixel((28, 30))[0], 100)
        with self.assertRaises(ValueError):
            lorcana.nitidez(base, "xyz")


class TestXmlEChecagem(unittest.TestCase):
    CARTAS = [dict(id="crd_" + "a" * 32, nome="Elsa - Spirit of Winter", qtd=2), dict(id="crd_" + "b" * 32, nome="Tod - Clever Fox & Co", qtd=3)]

    def test_xml_lido_como_o_do_mpc(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "p.xml"
            p.write_text(web.lorcana_xml(self.CARTAS, "Deck <teste>"), encoding="utf-8")
            ped = xml_mpc.ler(p)
            self.assertEqual([(c.id, c.slots, c.nome) for c in ped.frentes],
                             [("crd_" + "a" * 32, [0, 1], "Elsa - Spirit of Winter"), ("crd_" + "b" * 32, [2, 3, 4], "Tod - Clever Fox & Co")])
            self.assertEqual(ped.versos, [])
            pasta = Path(d) / "img"
            pasta.mkdir()
            (pasta / ("Elsa - Spirit of Winter (crd_" + "a" * 32 + ").png")).write_bytes(b"x")
            r = checagem.analisar(pasta, ped)
            self.assertEqual(r.exigido, {"crd_" + "a" * 32: 2, "crd_" + "b" * 32: 3})
            self.assertEqual(r.a_duplicar, {"crd_" + "a" * 32: 1})   # falta a 2ª cópia da Elsa
            self.assertEqual(list(r.faltando), ["crd_" + "b" * 32])  # o Tod não está na pasta


class TestMontagemSemNiveis(unittest.TestCase):
    def test_preto_puro_sobe_com_niveis_e_fica_sem(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "c.png"
            Image.new("RGB", montagem.IMAGEM if hasattr(montagem, "IMAGEM") else (816, 1110), (0, 0, 0)).save(p)
            com = montagem.renderizar([str(p)])
            sem = montagem.renderizar([str(p)], niveis=None)
            x, y = montagem.posicao(0)
            self.assertGreaterEqual(com.getpixel((x + 400, y + 400))[0], 14)   # Níveis do Magic: saída 15
            self.assertEqual(sem.getpixel((x + 400, y + 400)), (0, 0, 0))

    def test_web_montar_sem_niveis(self):
        with tempfile.TemporaryDirectory() as d:
            raiz, pares, saida = Path(d, "r"), Path(d, "p"), Path(d, "s")
            raiz.mkdir()
            Image.new("RGB", (816, 1110), (0, 0, 0)).save(raiz / "a.png")
            import json
            pdfs = json.loads(web.montar(str(raiz), str(pares), str(saida), "T", None, None, "A3", None, None, True))
            self.assertEqual(len(pdfs), 1)
            self.assertTrue(Path(pdfs[0]).stat().st_size > 1000)


if __name__ == "__main__":
    unittest.main()

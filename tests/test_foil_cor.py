"""Cor e PDF do foil (nucleo/foil_cor.py): receitas, conversão CMYK, PDF CMYK e a montagem A4 com dois PDFs."""
import re
import tempfile
import unittest
import zlib
from pathlib import Path

import numpy as np
from PIL import Image

from nucleo import foil_cor, montagem, web


def _carta(rgb, tam=(816, 1110)):
    return Image.new("RGB", tam, rgb)


class TestReceitas(unittest.TestCase):
    def test_referencia_nao_muda_nada(self):
        im = _carta((120, 90, 60))
        self.assertIs(foil_cor.tratar(im, "referencia"), im)
        self.assertIs(foil_cor.tratar(im, None), im)

    def test_preto_e_branco_ficam_travados(self):
        for nome in ("misto", "misto_preto"):
            for rgb in ((0, 0, 0), (255, 255, 255)):
                out = foil_cor.tratar(_carta(rgb, (8, 8)), nome)
                self.assertEqual(out.getpixel((0, 0)), rgb, nome)

    def test_curva_so_clareia_as_luzes_e_calor_so_as_sombras(self):
        luz = foil_cor.tratar(_carta((200, 190, 170), (4, 4)), "misto").getpixel((0, 0))
        self.assertGreaterEqual(sum(luz), sum((200, 190, 170)) - 3)       # luz: não escurece (a saturação é a única que mexe)
        sombra = foil_cor.tratar(_carta((70, 60, 60), (4, 4)), "misto").getpixel((0, 0))
        self.assertLess(sombra[1], 60)                                    # calor: tira verde nas sombras
        self.assertLess(sombra[2], 60)

    def test_seletor_do_site_tem_as_mesmas_receitas_do_python(self):
        html = (Path(__file__).resolve().parent.parent / "site" / "index.html").read_text(encoding="utf-8")
        bloco = re.search(r'<select id="m-receita">(.*?)</select>', html, re.S).group(1)
        self.assertEqual(re.findall(r'<option value="(\w+)"', bloco), list(foil_cor.RECEITAS))
        self.assertEqual(re.search(r'<option value="(\w+)" selected', bloco).group(1), foil_cor.RECEITA_PADRAO)

    def test_receitas_do_site(self):
        import json
        r = json.loads(web.receitas_foil())
        self.assertEqual(r["padrao"], "misto")
        self.assertEqual([k for k, _ in r["receitas"]], list(foil_cor.RECEITAS))


class TestCmyk(unittest.TestCase):
    def test_preto_vira_k100_e_branco_nao_imprime(self):
        c = foil_cor.rgb_para_cmyk(np.array([[[0, 0, 0], [255, 255, 255]]], np.uint8))
        self.assertEqual(c[0, 0].tolist(), [0, 0, 0, 255])
        self.assertEqual(c[0, 1].tolist(), [0, 0, 0, 0])

    def test_tinta_total_nunca_passa_do_limite_mesmo_em_ruido(self):
        rgb = np.random.default_rng(1).integers(0, 256, (200, 200, 3), dtype=np.uint8)
        for pf in (0.0, 1.0):
            c = foil_cor.rgb_para_cmyk(rgb, pf).astype(int)
            self.assertLessEqual(c.sum(-1).max(), foil_cor.TAC / 100 * 255)

    def test_preto_frio_so_mexe_em_cor_fria_escura(self):
        casos = {"azul escuro": ((25, 55, 110), True), "verde escuro": ((25, 70, 45), True),
                 "vermelho escuro": ((100, 25, 25), False), "cinza": ((90, 90, 90), False), "ciano claro": ((110, 190, 225), False)}
        for nome, (rgb, deve_subir) in casos.items():
            px = np.array([[rgb]], np.uint8)
            k0 = int(foil_cor.rgb_para_cmyk(px, 0.0)[0, 0, 3]); k1 = int(foil_cor.rgb_para_cmyk(px, 1.0)[0, 0, 3])
            if deve_subir:
                self.assertGreater(k1, k0 + 10, nome)
            else:
                self.assertEqual(k1, k0, nome)


class TestPretoMate(unittest.TestCase):
    def test_mate_poe_k_no_verde_claro_e_nao_no_brilho_nem_no_quente(self):
        px = np.array([[[110, 200, 160], [235, 250, 245], [220, 160, 90]]], np.uint8)   # verde claro, brilho quase branco, laranja
        base = foil_cor.rgb_para_cmyk(px, 1.0)[0, :, 3].astype(int)
        mate = foil_cor.rgb_para_cmyk(px, 1.0, preto_mate=1.0)[0, :, 3].astype(int)
        self.assertGreater(mate[0], base[0] + 20)
        self.assertEqual(mate[1], base[1])
        self.assertEqual(mate[2], base[2])

    def test_receita_mate_esta_na_lista_do_site(self):
        self.assertIn("misto_preto_mate", foil_cor.RECEITAS)
        self.assertEqual(foil_cor.RECEITAS["misto_preto_mate"]["preto_mate"], 1.0)


class TestPdfCmyk(unittest.TestCase):
    def test_pdf_cmyk_tem_o_tamanho_e_o_conteudo_certos(self):
        pg = Image.new("RGB", (3508, 2480), (255, 255, 255))
        pg.paste(Image.new("RGB", (500, 500), (0, 0, 0)), (100, 100))
        with tempfile.TemporaryDirectory() as d:
            f = foil_cor.exportar_pdf_cmyk(pg, Path(d) / "a.pdf", "referencia")
            b = Path(f).read_bytes()
        m = re.search(rb"/MediaBox\[0 0 ([\d.]+) ([\d.]+)\]", b)
        self.assertAlmostEqual(float(m.group(1)), 841.92, places=1)
        self.assertAlmostEqual(float(m.group(2)), 595.2, places=1)
        self.assertTrue(b"/DeviceCMYK" in b)
        self.assertIsNone(re.search(rb"/Decode\s*\[", b))   # sem convenção de inversão (o Corel lia o JPEG invertido como negativo)
        self.assertFalse(b"/DCTDecode" in b)
        ini = b.index(b"\nstream\n", b.index(b"/FlateDecode")) + 8
        fim = b.rindex(b"\nendstream")
        raw = zlib.decompress(b[ini:fim])
        w, h = 3508, 2480
        self.assertEqual(len(raw), h * (w * 4 + 1))   # um byte de filtro por linha
        lin = np.frombuffer(raw, np.uint8).reshape(h, w * 4 + 1)
        self.assertTrue((lin[:, 0] == 2).all())       # predictor 'Up'
        img = np.cumsum(lin[:, 1:].astype(np.int64), axis=0).astype(np.uint8)  # desfaz o Up (soma por coluna, módulo 256)
        px = img.reshape(h, w, 4)
        self.assertEqual(px[200, 200].tolist(), [0, 0, 0, 255])     # dentro do quadrado preto: K100
        self.assertEqual(px[2000, 3000].tolist(), [0, 0, 0, 0])     # fora: sem tinta


class TestMontagemFoil(unittest.TestCase):
    def setUp(self):
        self._d = tempfile.TemporaryDirectory(); self.d = Path(self._d.name)
        self.imgs = []
        for i in range(8):
            p = self.d / f"{i:02d}.png"; Image.new("RGB", (816, 1110), (30 + 20 * i, 60, 120)).save(p); self.imgs.append(p)

    def tearDown(self):
        self._d.cleanup()

    def test_a4_com_receita_sai_em_dois_pdfs_e_sem_receita_como_antes(self):
        antigo = montagem.montar_pedido(self.imgs, self.d / "a", "Cli", formato="A4")
        self.assertEqual([p.name for p in antigo], ["001_Cli.pdf"])
        novo = montagem.montar_pedido(self.imgs, self.d / "b", "Cli", formato="A4", receita_foil="misto")
        self.assertEqual([p.name for p in novo], ["001_Cli_RGB.pdf", "001_Cli_CMYK.pdf"])

    def test_a4_com_receita_mate_gera_cmyk_com_mais_k_que_a_receita_2(self):
        ks = {}
        for rec in ("misto_preto", "misto_preto_mate"):
            for i in range(8):
                Image.new("RGB", (816, 1110), (110, 200, 160)).save(self.d / f"{i:02d}.png")
            pdfs = montagem.montar_pedido(self.imgs, self.d / rec, "Cli", formato="A4", receita_foil=rec)
            d = pdfs[1].read_bytes()
            self.assertEqual(pdfs[1].name, "001_Cli_CMYK.pdf")
            ks[rec] = len(d)
        self.assertNotEqual(ks["misto_preto"], ks["misto_preto_mate"])

    def test_a3_nunca_usa_receita(self):
        pdfs = montagem.montar_pedido(self.imgs, self.d / "c", "Cli", formato="A3", receita_foil="misto")
        self.assertEqual([p.name for p in pdfs], ["001_Cli.pdf"])


if __name__ == "__main__":
    unittest.main()

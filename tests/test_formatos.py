import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from nucleo import faca, formatos as F, montagem


class TestFormatos(unittest.TestCase):
    def test_a3_continua_identico_ao_historico(self):
        g = F.grade(F.FORMATOS["A3"])
        self.assertEqual(len(g["slots"]), 18)
        self.assertEqual([s["pos"] for s in g["slots"]], [montagem.posicao(i) for i in range(18)])
        self.assertEqual(g["nivel"], "completa")

    def test_a4_tem_8_slots_em_pe_dentro_da_area_util_com_a_margem_padrao(self):
        a4 = F.FORMATOS["A4"]
        g = F.grade(a4)
        self.assertEqual(a4.por_pagina, 8)
        self.assertEqual((a4.colunas, a4.linhas, a4.girar), (4, 2, 0))
        self.assertEqual(a4.imagem, (816, 1110))
        self.assertEqual(g["nivel"], "completa")
        m = F.mm_para_px(10)
        for s in g["slots"]:
            x, y = s["pos"]
            self.assertGreaterEqual(x, m - 1); self.assertGreaterEqual(y, m - 1)
            self.assertLessEqual(x + 816, 3508 - m + 1); self.assertLessEqual(y + 1110, 2480 - m + 1)

    def test_margem_nunca_muda_o_tamanho_da_imagem_so_o_recorte(self):
        a4 = F.FORMATOS["A4"]
        for m in (0, 5, 10, 11, 12, 13):
            g = F.grade(a4, (m,) * 4)
            for s in g["slots"]:
                x0, y0, x1, y1 = s["recorte"]
                self.assertLessEqual(x1 - x0, 816 + 1e-6)
                self.assertLessEqual(y1 - y0, 1110 + 1e-6)

    def test_margem_dentro_da_area_util(self):
        for m in (5, 11, 12):
            g = F.grade(F.FORMATOS["A4"], (m,) * 4)
            mp = F.mm_para_px(m)
            for s in g["slots"]:
                x0, y0, x1, y1 = s["recorte"]
                self.assertGreaterEqual(x0, mp - 1e-6); self.assertGreaterEqual(y0, mp - 1e-6)
                self.assertLessEqual(x1, 3508 - mp + 1e-6); self.assertLessEqual(y1, 2480 - mp + 1e-6)

    def test_niveis_de_aviso_crescem_com_a_margem(self):
        a4 = F.FORMATOS["A4"]
        niveis = [F.grade(a4, (m,) * 4)["nivel"] for m in (0, 10, 11, 13, 15)]
        self.assertEqual(niveis, ["completa", "completa", "reduzida", "baixa", "invalida"])
        self.assertTrue(F.grade(a4, (11,) * 4)["avisos"])
        self.assertFalse(F.grade(a4, (10,) * 4)["avisos"])

    def test_recortes_vizinhos_nao_se_sobrepoem(self):
        for m in (10, 12):
            sl = F.grade(F.FORMATOS["A4"], (m,) * 4)["slots"]
            for a in range(8):
                for b in range(a + 1, 8):
                    ra, rb = sl[a]["recorte"], sl[b]["recorte"]
                    ox = min(ra[2], rb[2]) - max(ra[0], rb[0]); oy = min(ra[3], rb[3]) - max(ra[1], rb[1])
                    self.assertFalse(ox > 1e-6 and oy > 1e-6, (m, a, b))

    def test_faca_do_foil_a4_e_maior_e_a_do_a3_nao_muda(self):
        """Pedido do Chelis (20/12/2026): faca do foil +1 mm na largura e +1 mm na altura (0,5 mm de cada lado)."""
        self.assertEqual(F.FORMATOS["A3"].corte, (F.CORTE[1], F.CORTE[0]))
        w, h = F.FORMATOS["A4"].corte
        self.assertAlmostEqual(F.px_para_mm(w - F.CORTE[0]), 1.0)
        self.assertAlmostEqual(F.px_para_mm(h - F.CORTE[1]), 1.0)
        g = F.grade(F.FORMATOS["A4"])
        self.assertEqual(g["nivel"], "completa")
        for s in g["slots"]:  # a faca maior continua dentro da imagem do slot (sangria ainda passa de 1 mm)
            x, y = s["pos"]; x0, y0, x1, y1 = s["corte"]
            self.assertGreater(x0 - x, F.MM_PX); self.assertGreater(y0 - y, F.MM_PX)
            self.assertGreater(x + 816 - x1, F.MM_PX); self.assertGreater(y + 1110 - y1, F.MM_PX)

    def test_margens_por_lado(self):
        g = F.grade(F.FORMATOS["A4"], (1, 1, 5, 0))
        self.assertGreaterEqual(min(s["recorte"][0] for s in g["slots"]), F.mm_para_px(5) - 1e-6)


class TestFaca(unittest.TestCase):
    def test_pdf_vetorial_sem_imagem_com_media_box_certa(self):
        with tempfile.TemporaryDirectory() as d:
            for nome, n, mb in (("A4", 8, "841.92 595.20"), ("A3", 18, "841.92 1190.64")):
                p = Path(faca.gerar(nome, Path(d) / f"{nome}.pdf"))
                b = p.read_bytes()
                self.assertNotIn(b"/Image", b); self.assertNotIn(b"/XObject", b)
                self.assertIn(f"/MediaBox [0 0 {mb}]".encode(), b)
                conteudo = b.split(b"stream\n")[1].split(b"\nendstream")[0].decode()
                self.assertEqual(conteudo.count(" c "), 4 * n)  # 4 curvas por slot
                self.assertEqual(conteudo.count(" S"), n)

    @unittest.skipUnless(shutil.which("pdftoppm"), "pdftoppm ausente")
    def test_faca_a4_desenha_no_lugar_da_grade(self):
        from PIL import Image
        with tempfile.TemporaryDirectory() as d:
            p = faca.gerar("A4", Path(d) / "f.pdf")
            subprocess.run(["pdftoppm", "-r", "300", "-png", "-singlefile", str(p), str(Path(d) / "f")], check=True)
            im = Image.open(Path(d) / "f.png").convert("L")
        self.assertEqual(im.size, (3508, 2480))
        x0, y0, x1, y1 = F.grade(F.FORMATOS["A4"])["slots"][0]["corte"]
        dentro = im.crop((int(x0) - 6, int(y0) - 6, int(x1) + 7, int(y1) + 7))
        bb = dentro.point(lambda v: 255 if v < 200 else 0).getbbox()
        self.assertIsNotNone(bb)
        self.assertLessEqual(abs(bb[0] - 6), 3); self.assertLessEqual(abs(bb[1] - 6), 3)
        self.assertLessEqual(abs(bb[2] - (x1 - x0 + 6)), 4); self.assertLessEqual(abs(bb[3] - (y1 - y0 + 6)), 4)

    @unittest.skipUnless(shutil.which("pdftoppm"), "pdftoppm ausente")
    def test_faca_a3_gerada_bate_com_a_faca_real_medida(self):
        """Medido em 000 - FACA_UNICA.pdf (dez/2026): o 1º recorte ocupa x 32..1077, y 30..786 (traço de ~2,5 px incluído)."""
        from PIL import Image
        with tempfile.TemporaryDirectory() as d:
            p = faca.gerar("A3", Path(d) / "f.pdf")
            subprocess.run(["pdftoppm", "-r", "300", "-png", "-singlefile", str(p), str(Path(d) / "f")], check=True)
            im = Image.open(Path(d) / "f.png").convert("L")
        bb = im.crop((0, 0, 1100, 820)).point(lambda v: 255 if v < 200 else 0).getbbox()
        for obtido, esperado in zip(bb, (32, 30, 1078, 787)):
            self.assertLessEqual(abs(obtido - esperado), 2)


if __name__ == "__main__":
    unittest.main()


class TestMontagemA4(unittest.TestCase):
    def setUp(self):
        import numpy as np
        from PIL import Image
        self.d = Path(tempfile.mkdtemp())
        rng = np.random.default_rng(1)
        self.imgs = []
        for i in range(8):
            a = rng.integers(20, 235, (1110, 816, 3), dtype="uint8")
            p = self.d / f"{i}.png"
            Image.fromarray(a).save(p)
            self.imgs.append(p)

    def test_planejar_com_8_por_pagina_brancos_so_na_ultima(self):
        pag = montagem.planejar([f"{i:02d}.png" for i in range(11)], por_pagina=8)
        self.assertEqual([len(p) for p in pag], [8, 8])
        self.assertTrue(all(s for s in pag[0]))
        self.assertEqual(sum(1 for s in pag[1] if s is None), 5)

    def test_pagina_a4_tem_o_tamanho_certo_e_o_slot_nao_muda_de_tamanho(self):
        import numpy as np
        from PIL import Image
        pg = montagem.renderizar(self.imgs, formato="A4", margens_mm=(10, 10, 10, 10))
        self.assertEqual(pg.size, (3508, 2480))
        g = F.grade(F.FORMATOS["A4"], (10, 10, 10, 10))
        for i, s in enumerate(g["slots"]):
            ix, iy = s["pos"]
            esperado = montagem.aplicar_niveis(Image.open(self.imgs[i]).convert("RGB"))
            obtido = pg.crop((ix, iy, ix + 816, iy + 1110))
            r = s["recorte"]
            if r[0] <= ix and r[2] >= ix + 816 and r[1] <= iy and r[3] >= iy + 1110:   # slot inteiro: pixel a pixel igual à imagem
                self.assertEqual(int(np.abs(np.asarray(esperado, int) - np.asarray(obtido, int)).max()), 0)

    def test_margem_maior_deixa_branco_e_nada_e_impresso_fora_da_area_util(self):
        import numpy as np
        m = 12
        pg = np.asarray(montagem.renderizar(self.imgs, formato="A4", margens_mm=(m, m, m, m)))
        mp = round(F.mm_para_px(m))
        for faixa in (pg[:mp - 1], pg[-mp + 1:], pg[:, :mp - 1], pg[:, -mp + 1:]):
            self.assertTrue((faixa == 255).all())
        self.assertFalse((pg[mp + 5:-mp - 5, mp + 5:-mp - 5] == 255).all())

    def test_pdf_a4_paisagem_e_sem_texto_lateral(self):
        pdfs = montagem.montar_pedido(self.imgs, self.d / "saida", "Cli", formato="A4", margens_mm=(10, 10, 10, 10))
        self.assertEqual(len(pdfs), 1)
        import re
        b = Path(pdfs[0]).read_bytes()
        m = re.search(rb"/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]", b)
        self.assertIsNotNone(m)
        self.assertAlmostEqual(float(m.group(1)), 841.92, places=1)
        self.assertAlmostEqual(float(m.group(2)), 595.2, places=1)

    def test_a3_continua_com_18_slots_e_pagina_a3(self):
        pag = montagem.planejar([f"{i:02d}.png" for i in range(19)])
        self.assertEqual([len(p) for p in pag], [18, 18])


class TestSiteBateComNucleo(unittest.TestCase):
    def test_formatos_js_igual_ao_python(self):
        import re
        js = (Path(__file__).resolve().parent.parent / "site" / "formatos.js").read_text(encoding="utf-8")
        for nome in ("A3", "A4"):
            m = re.search(nome + r": \{ nome: \"" + nome + r"\", porPagina: (\d+), margemPadrao: (null|\[[^\]]*\])", js)
            self.assertIsNotNone(m, nome)
            self.assertEqual(int(m.group(1)), F.FORMATOS[nome].por_pagina)
            esperado = "null" if not any(F.FORMATOS[nome].margem_mm) else str(list(F.FORMATOS[nome].margem_mm))
            self.assertEqual(m.group(2), esperado)

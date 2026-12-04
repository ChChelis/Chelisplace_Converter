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

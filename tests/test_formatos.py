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

    def test_a4_tem_9_slots_dentro_da_folha_sem_margem(self):
        a4 = F.FORMATOS["A4"]
        g = F.grade(a4)
        self.assertEqual(a4.por_pagina, 9)
        self.assertEqual(g["nivel"], "completa")
        for s in g["slots"]:
            x, y = s["pos"]
            self.assertGreaterEqual(x, 0); self.assertGreaterEqual(y, 0)
            self.assertLessEqual(x + 1110, 3508); self.assertLessEqual(y + 816, 2480)

    def test_margem_nunca_muda_o_tamanho_da_imagem_so_o_passo(self):
        a4 = F.FORMATOS["A4"]
        self.assertEqual(a4.imagem, (1110, 816))
        for m in (0, 2, 5, 6.5):
            g = F.grade(a4, (m,) * 4)
            self.assertEqual(g["passo"][0], 1111)  # horizontal sobra espaço: só o vertical encolhe
            for s in g["slots"]:
                x0, y0, x1, y1 = s["recorte"]
                self.assertLessEqual(x1 - x0, 1110 + 1e-6)
                self.assertLessEqual(y1 - y0, 816 + 1e-6)

    def test_margem_dentro_da_area_util(self):
        m = 5
        g = F.grade(F.FORMATOS["A4"], (m,) * 4)
        mp = F.mm_para_px(m)
        for s in g["slots"]:
            x0, y0, x1, y1 = s["recorte"]
            self.assertGreaterEqual(x0, mp - 1e-6); self.assertGreaterEqual(y0, mp - 1e-6)
            self.assertLessEqual(x1, 3508 - mp + 1e-6); self.assertLessEqual(y1, 2480 - mp + 1e-6)

    def test_niveis_de_aviso_crescem_com_a_margem(self):
        a4 = F.FORMATOS["A4"]
        niveis = [F.grade(a4, (m,) * 4)["nivel"] for m in (0, 1, 3, 6, 8)]
        self.assertEqual(niveis, ["completa", "completa", "reduzida", "baixa", "invalida"])
        self.assertTrue(F.grade(a4, (3,) * 4)["avisos"])
        self.assertFalse(F.grade(a4, (0,) * 4)["avisos"])

    def test_recortes_vizinhos_nao_se_sobrepoem(self):
        g = F.grade(F.FORMATOS["A4"], (5,) * 4)
        sl = g["slots"]
        for a in range(9):
            for b in range(a + 1, 9):
                ra, rb = sl[a]["recorte"], sl[b]["recorte"]
                ox = min(ra[2], rb[2]) - max(ra[0], rb[0]); oy = min(ra[3], rb[3]) - max(ra[1], rb[1])
                self.assertFalse(ox > 1e-6 and oy > 1e-6, (a, b))

    def test_margens_por_lado(self):
        g = F.grade(F.FORMATOS["A4"], (1, 1, 20, 0))  # esquerda 20 mm: ainda cabe na horizontal (3 colunas)
        self.assertGreaterEqual(min(s["recorte"][0] for s in g["slots"]), F.mm_para_px(20) - 1e-6)


class TestFaca(unittest.TestCase):
    def test_pdf_vetorial_sem_imagem_com_media_box_certa(self):
        with tempfile.TemporaryDirectory() as d:
            for nome, n, mb in (("A4", 9, "841.92 595.20"), ("A3", 18, "841.92 1190.64")):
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


if __name__ == "__main__":
    unittest.main()

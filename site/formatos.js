"use strict";
// Formatos de folha da montagem. Os números têm de bater com nucleo/formatos.py (há um teste Python que confere).
// A3: 18 slots (3x6, sem margem). A4: 8 slots (4x2 em pé), margem da folha em mm (cima, baixo, esquerda, direita).
const FORMATOS_FOLHA = {
  A3: { nome: "A3", porPagina: 18, margemPadrao: null },
  A4: { nome: "A4", porPagina: 8, margemPadrao: [10, 10, 10, 10] },
};
const MARGEM_MAX_MM = 30;
// Aceita lista de 4 valores (texto ou número); vazio/inválido cai no padrão; limita a 0..30 mm; devolve números com 1 casa.
function normalizarMargens(v, padrao = FORMATOS_FOLHA.A4.margemPadrao) {
  const lista = Array.isArray(v) ? v : [];
  return padrao.map((p, i) => {
    const n = Number(String(lista[i] ?? "").replace(",", "."));
    return lista[i] === "" || lista[i] == null || !Number.isFinite(n) ? p : Math.round(Math.min(Math.max(n, 0), MARGEM_MAX_MM) * 10) / 10;
  });
}
const slotsPorPagina = (formato) => (FORMATOS_FOLHA[formato] || FORMATOS_FOLHA.A3).porPagina;
if (typeof module !== "undefined") module.exports = { FORMATOS_FOLHA, normalizarMargens, slotsPorPagina, MARGEM_MAX_MM };

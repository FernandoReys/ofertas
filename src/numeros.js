// Converte os números do jeito que a Shopee escreve em número de verdade:
// "135,99" → 135.99 · "R$65,28" → 65.28 · "1.234,56" → 1234.56 · "83%" → 83 · "672" → 672
// "6mil+" → 6000 · "1,5mil+" → 1500. Texto vazio ou inválido → null.
export function paraNumero(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v ?? '').trim().replace(/^R\$/i, '').replace(/[%+\s]/g, '');
  if (!s) return null;
  let fator = 1;
  const mil = s.match(/^(.*?)mil$/i);
  if (mil) (s = mil[1]), (fator = 1000);
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,56
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // 1.234 (milhar)
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return Math.round(Number(s) * fator * 100) / 100;
}

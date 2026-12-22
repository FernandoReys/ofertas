// Leitor de CSV: aceita campos entre aspas (com vírgula, aspas "" e quebra de linha dentro), \n ou \r\n e BOM do UTF-8.
export function linhasCsv(texto) {
  const t = String(texto ?? '').replace(/^\uFEFF/, '');
  const linhas = [];
  let campo = '';
  let linha = [];
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') (campo += '"'), i++;
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') linha.push(campo), (campo = '');
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo), linhas.push(linha), (linha = []), (campo = '');
    } else campo += c;
  }
  if (campo || linha.length) linha.push(campo), linhas.push(linha);
  return linhas;
}

// Nome de coluna comparável: sem acento, minúsculo, espaços simples.
export const nomeColuna = (s) =>
  String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

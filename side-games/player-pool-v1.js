/* Same fields and order as the source, without repeating keys for every player. */
window.loadPlayerRows = async function loadPlayerRows(url) {
  const response = await fetch(url, {cache:'no-cache'});
  if (!response.ok) throw new Error('Oyuncu havuzu yüklenemedi');
  const {keys, rows} = await response.json();
  if (!Array.isArray(keys) || !Array.isArray(rows) || !rows.length ||
      !keys.includes('id') || !keys.includes('name') ||
      !keys.every(k => /^[a-z][a-zA-Z_]*$/.test(k))) throw new Error('Oyuncu havuzu biçimi');
  let start = performance.now();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i], player = {};
    if (!Array.isArray(row) || row.length !== keys.length) throw new Error('Oyuncu alanları');
    for (let j = 0; j < keys.length; j++) if (row[j] != null) player[keys[j]] = row[j];
    rows[i] = player;
    if (i % 512 === 0 && performance.now() - start >= 8) {
      await new Promise(resolve => setTimeout(resolve, 0));
      start = performance.now();
    }
  }
  return rows;
};

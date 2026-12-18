const params = new URLSearchParams(location.search);
if (params.get('exam') === 'opic' && !['legacy', 'id', 'question'].some((key) => params.has(key))) {
  await import('./opic/desk');
} else {
  await import('./english');
}
export {};

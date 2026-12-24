// Loads the data files a page needs. A file that fails to load comes back as null,
// and the page shows "Data unavailable" for the figures that depend on it.
export async function loadJson(path) {
  try {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    return await res.json();
  } catch (e) {
    console.warn(`Could not load ${path}`);
    return null;
  }
}

/** loadData(['federal', 'population']) -> { federal, population } from data/*.json */
export async function loadData(names) {
  const values = await Promise.all(names.map((n) => loadJson(`data/${n}.json`)));
  return Object.fromEntries(names.map((n, i) => [n, values[i]]));
}

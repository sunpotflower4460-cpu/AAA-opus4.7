const sheets = new Map([
  ["fude", () => import("../fonts/fude.css")],
  ["boku", () => import("../fonts/boku.css")],
  ["tegaki", () => import("../fonts/tegaki.css")],
]);

const loading = new Map<string, Promise<void>>();

export function loadBrushFont(brush: string): Promise<void> {
  const load = sheets.get(brush);
  if (!load) return Promise.resolve();
  const current = loading.get(brush);
  if (current) return current;
  const request = load().then(() => {}, () => { loading.delete(brush); });
  loading.set(brush, request);
  return request;
}

export function loadBrushPreviews() {
  for (const brush of sheets.keys()) void loadBrushFont(brush);
}

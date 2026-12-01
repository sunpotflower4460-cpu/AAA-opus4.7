import { useRef, useState } from "react";

const LICENSE_FILES = [
  "/licenses/fonts-OFL.txt",
  "/licenses/tsuzuri/ShipporiMincho-OFL.txt",
  "/licenses/tsuzuri/YujiMai-OFL.txt",
  "/licenses/tsuzuri/KaiseiOpti-OFL.txt",
  "/licenses/tsuzuri/ZenKurenaido-OFL.txt",
  "/licenses/tsuzuri/Yomogi-OFL.txt",
  "/licenses/third-party-notices.txt",
];

async function readLicenses() {
  const texts = await Promise.all(LICENSE_FILES.map(async (path) => {
    const response = await fetch(path);
    if (!response.ok) throw new Error("licenses");
    return response.text();
  }));
  return texts.join("\n\n────────\n\n");
}

/**
 * 同梱ライセンスをアプリ内で読む。
 * iOS の WebView では、同梱ページを新しい画面で開くリンクが動かないため、その場で本文を示す。
 */
export function LicenseTexts({ label, loading, failed }: { label: string; loading: string; failed: string }) {
  const [result, setResult] = useState<{ text: string } | "failed" | null>(null);
  const reading = useRef(false);

  function load() {
    if (reading.current || (result !== null && result !== "failed")) return;
    reading.current = true;
    setResult(null);
    void readLicenses()
      .then((text) => setResult({ text }), () => setResult("failed"))
      .finally(() => { reading.current = false; });
  }

  return (
    <details className="zanshin-licenses" onToggle={(event) => { if (event.currentTarget.open) load(); }}>
      <summary>{label}</summary>
      {result === null || result === "failed"
        ? <p role="status">{result === null ? loading : failed}</p>
        : <pre dir="ltr" lang="en">{result.text}</pre>}
    </details>
  );
}

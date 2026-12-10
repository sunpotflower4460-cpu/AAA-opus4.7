import { useEffect, useRef, type ReactNode } from "react";
import { observePaperTouch } from "../lib/paperTouch";
import { ZanshinMoon } from "./ZanshinMoon";

type Props = {
  children: ReactNode;
};

/**
 * アプリ全体のレイアウト。
 * - iPhone 優先（390px 前後で美しく）
 * - PC では中央に最大 720px で収まる
 * - 上下のセーフエリアを尊重する
 * - Phase 29: ごく薄い「間」の基準線で画面間の呼吸を揃える
 */
export function AppShell({ children }: Props) {
  const statusCover = useRef<HTMLDivElement>(null);

  // iOS pans the visible area when the keyboard opens; keep the cover at its top edge.
  useEffect(() => {
    const viewport = window.visualViewport;
    const cover = statusCover.current;
    if (!viewport || !cover) return undefined;
    const follow = () => {
      cover.style.transform = viewport.offsetTop > 0 ? `translateY(${viewport.offsetTop}px)` : "";
    };
    follow();
    viewport.addEventListener("scroll", follow);
    viewport.addEventListener("resize", follow);
    return () => {
      viewport.removeEventListener("scroll", follow);
      viewport.removeEventListener("resize", follow);
    };
  }, []);

  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = shell.current;
    if (root) return observePaperTouch(root);
  }, []);

  return (
    <div ref={shell} className="relative min-h-screen min-h-[100dvh] w-full">
      <div className="zanshin-fibers" aria-hidden="true" />
      <div className="zanshin-status-cover" aria-hidden="true" ref={statusCover} />
      <ZanshinMoon />
      <div className="zanshin-ma-axis" aria-hidden="true" />
      <div
        className="
          relative z-[1] mx-auto flex min-h-screen min-h-[100dvh] w-full max-w-zanshin flex-col
          px-gr-4 safe-top safe-bottom
        "
      >
        {children}
      </div>
    </div>
  );
}

export default AppShell;

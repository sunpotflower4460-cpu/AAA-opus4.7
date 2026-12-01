import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

/**
 * アプリ内「このアプリについて」の事実。外部通信はしない。
 */
export const SUPPORT_EMAIL = "forestinfarm@outlook.jp";
export const SUPPORT_ISSUES_URL = "https://github.com/sunpotflower4460-cpu/AAA-opus4.7/issues";

export type AppVersionInfo = { version: string; build: string | null };

/**
 * 問い合わせに添えるバージョン。ネイティブでは実際のアプリ情報、Web では「開発ビルド」。
 * 取得できなかった時は推測した番号を出さず、取得できなかったと伝える。
 */
export async function getAppVersionInfo(): Promise<AppVersionInfo | "web" | null> {
  if (!Capacitor.isNativePlatform()) return "web";
  try {
    const info = await CapacitorApp.getInfo();
    return { version: info.version, build: info.build ?? null };
  } catch {
    return null;
  }
}

# App Store 提出資料 · 残心 / Zanshin 1.0

掲載の主言語は日本語、追加ロケールは英語（米国）の候補です。アプリは iOS の言語設定とアプリ内の言語指定に対応します。[日英受入記録](multilingual/ACCEPTANCE.md)

| 項目 | ソース上の候補 |
|---|---|
| Bundle ID | `com.zanshin.notes` |
| Version / Build | `1.0` / `1` |
| 端末 | iPhone、縦向き。deployment target は iOS 14.0 |
| アプリの表示言語 | 日本語・英語。対応するシステム候補がない場合は英語 |
| ホーム画面名 | 日本語は「残心」、英語は「Zanshin」 |
| カテゴリ候補 | 仕事効率化 / Productivity |
| 初版の価格と機能 | 無料。メモ、基本の一冊、基本PDF、原文の書き出しとJSONバックアップ・復元。広告・アプリ内課金・アカウント・クラウド同期なし |
| プライバシー | React と Capacitor を使用。文章と設定を端末内で処理・保存。書き出し先は利用者が iOS の共有画面で選ぶ |
| SKU 候補 | `zanshin-notes-ios` |

## 日本語

| 項目 | 草案 |
|---|---|
| アプリ名 | 残心 - Zanshin Notes |
| サブタイトル | 静かに書き、読み返すメモ帳 |
| プロモーション | 書いたあとにも、心が残る。和紙のような紙面にメモを書き、縦書きでも横書きでも読み返せます。 |
| キーワード | メモ帳,縦書き,筆文字,日記帳,書き留め,創作ノート,和紙風,小冊子,PDF |

### 説明

残心は、静かに書き、読み返すためのメモアプリです。和紙のような紙面に、日々の思いや創作の一行を残せます。タイトルは任意で、書いた内容は端末に自動で保存されます。

- 読み返し画面で縦書きと横書きを選べます。
- メモを題名や本文で検索できます。よく読むメモは金のしるしで先頭に留められます。
- 明朝・筆・墨・手書きの四つから筆あとを選べます。
- 「メモを本にする」でメモを基本の一冊にまとめ、全文をPDFに書き出せます。
- PDFは紙面を確かめながら、文字サイズ、行・段の間隔、綴じ代を調整できます。
- メモと冊子をバックアップファイルに保存し、内容を確認してから復元できます。
- 削除した直前の一件は、アプリを開いたままなら10秒以内に元に戻せます。
- アプリの表示は日本語と英語から選べます。

アカウント登録は不要です。無料で使え、広告はありません。メモは端末内に保存されます。

## English (US)

| Field | Draft |
|---|---|
| App name | Zanshin Notes |
| Subtitle | A quiet place for your words |
| Promotional text | Write a little. Return whenever you like. Revisit your notes in horizontal or vertical reading on a quiet, paper-like page. |
| Keywords | journal,memo,writing,diary,paper,vertical,notebook,calm,booklet,offline,pdf |

### Description

Zanshin is a quiet place to write and revisit your notes. Save a passing thought or work on a draft on a page inspired by Japanese paper. A title is optional, and your changes save automatically on your device.

- Choose horizontal or vertical reading.
- Search note titles and text. Pin important notes to the top with a gold mark.
- Choose Mincho, Brush, Ink, or Handwriting.
- Make a basic book from your notes and export the entire text as a PDF.
- Adjust text size, spacing, and the gutter while you preview the PDF pages.
- Save notes and books to a backup file and review its contents before restoring.
- Undo your most recent deletion within 10 seconds while the app stays open.
- Use the app in English or Japanese.

Zanshin is free and has no ads or sign-up. Your notes stay on your device.

## App Review Notes

Zanshin is a free, offline iPhone writing app. You can start on a fresh install without an account. The support section shows a contact email and an optional link to GitHub Issues in the external browser. This release offers a basic book, basic PDF and local backup. In-app purchase is disabled in this build.

1. Open About this app (「このアプリについて」) and set Language (「言語」) to English if desired. Read the privacy policy opens the policy in the app.
2. Tap New note (「メモを書く」), enter a title and some text, and wait for Saved (「保存済み」). Tap Back to notes, reopen the note, and switch between Horizontal and Vertical. Edit and pin the note or search for it from the list.
3. From the list, open Make a book from notes (「メモを本にする」). Sample PDF opens a real PDF preview. For your own book, tap Choose notes, select the note, then tap Preview book and Save and open PDF. Tap Export PDF to open the iOS share sheet.
4. From Make a book from notes, open Backup and restore (「バックアップと復元」) to export a JSON backup or review a file for restore. The app processes notes and books locally, and the reviewer chooses the destination for an exported file.
5. With a test note, choose Edit, then Delete this note and confirm. Tap Undo within 10 seconds while the app is open.

## URL・画像・Archive

| 項目 | 候補と確認 |
|---|---|
| Privacy Policy URL | [日本語](../public/privacy.html)・[English](../public/privacy-en.html) をログイン不要の HTTPS で公開し、各 URL を登録 |
| Support URL | [日本語](../public/support.html)・[English](../public/support-en.html) を公開。公開の [GitHub Issues](https://github.com/sunpotflower4460-cpu/AAA-opus4.7/issues) と、両言語のページに掲載した連絡先メール（forestinfarm@outlook.jp）。Apple はサポートページに実際の連絡先を求めるため、登録前に公開サイトで表示と受信を確認する |
| App Privacy の回答候補 | データ収集なし。アプリから運営者や SDK 提供者に文章・識別子などを送らない構成。共有先は利用者が選択。サポートページの公開方法や追加 SDK が変わった場合は再照合 |
| 年齢区分の回答候補 | 一般向け。作品例は日常の短文。公開投稿、アプリ内の自由な Web 閲覧、広告、チャット、位置情報共有、交際機能なし。年齢区分は Apple の質問票で確定 |
| 画像 | 日本語・英語の iPhone 実画面。必須の Dynamic Island 中モデルには iPhone 17 Pro の縦 1206 × 2622 px を使う。透過チャンネルを含めない。各言語6枚（読み返し・編集・一覧・筆あと・本づくり・PDF） |
| 輸出コンプライアンス | `ITSAppUsesNonExemptEncryption=false`。アプリのバックアップは JSON。出荷時の依存関係・配信先で Apple の質問票に照合 |
| 配信設定 | 実在する審査連絡先、著作権者、Apple Developer チーム、配信地域、アプリ名・SKU の利用可否を App Store Connect で照合 |

[Apple の掲載情報](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/) · [App Privacy](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/) · [年齢区分](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/) · [スクリーンショット仕様](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) · [輸出コンプライアンス](https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance/)

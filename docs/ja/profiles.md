---
slug: profiles
source: docs/PROFILES.md
source_sha256: sha256:5ba0d5e686209b3425e22884038f7086f5c2172a94f22b84c04e44aa6c3e26e4
---
# プロファイル

セッション作成時の既定のプロファイルは `supervisor` です。目標と確認方法を伝えると、スーパーバイザーが作業を計画し、タスクを割り当てて結果を確認します。

## 役割を選ぶ

表は各役割で使えるツールを示しています。`supervisor` の Codex サンドボックスでは作業領域への書き込みが許可されていますが、スーパーバイザーのツールと指示はファイルの読み取りと作業の調整に限定されています。変更作業はすべて `developer` または `frontend` に委任します。

| プロファイル | タスク例 | 権限 |
| --- | --- | --- |
| `supervisor` | 修正と独立したレビューを手配する | 読み取りと調整 |
| `developer` | 不具合を修正し回帰テストを追加する | 作業領域への書き込み |
| `reviewer` | 差分を調べ、影響やテストの不足を報告する | 読み取り専用 |
| `architect` | 移行案を比較し導入手順を設計する | 読み取り専用 |
| UX/UI デザイナー (`frontend`) | スマートフォンでの注文の流れを設計し、依頼があれば実装してキーボード操作を確認する | 作業領域への書き込み |
| `investigator` | 障害の原因を調べ再現手順を示す | 読み取り専用 |

セッションの作成時やエージェントの追加時に、6 種類の組み込みプロファイルごとにプロバイダーとモデルを選べます。アカウントで利用できるモデルを選択してください。実行できる操作はプロバイダーのツールによって決まります。

起動前にプロバイダーにログインしてください。CLI 接続前でもプロファイルを保存できます。

## プロファイルのカスタマイズ

**設定 → プロファイル** で新規作成するか、既存の役割をテンプレートにします。名前と役割を決め、権限と標準の指示を確認します。自分の指示を追加してプロバイダーとモデルを選び、保存します。セッション作成時にカスタムプロファイルから選択してください。

エディターは Codex、Claude Code、Gemini CLI、Kimi CLI（Linux）、DeepSeek API、DeepSeek Harness、保存済みの Model API 接続に対応します。他の CLI には専用エージェントが必要です。混成チームでは組み込みの監督役を選びます。実行中のエージェントは元の版を使い続けます。

## インポートとエクスポート

インポートの前にスキーマを確認してファイルを検証します。プロバイダーの認証情報は別に管理してください。

```bash
threadcells profiles schema
threadcells profiles example
threadcells profiles export
threadcells profiles validate /path/to/profile.json
threadcells profiles import /path/to/profile.json
```

[容量の上限](resource-model.md) · [ワークフローと結果](workflows-and-results.md)

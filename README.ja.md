# claude-mods

[English](README.md) | 日本語

Claude Code の mod 集です。mod は、フックモジュールで動作を変えるプラグインです。
このリポジトリはプラグインのマーケットプレイスなので、mod を 1 つずつインストールできます。

## mod のインストール

Claude Code のターミナルセッションの入力欄で、次を実行します。

```
/plugin install <mod> --marketplace ba0918/claude-mods
```

マーケットプレイスの追加を聞かれたら `y` で答え、スコープを選びます。

## mod の一覧

- [agent-rows](plugins/agent-rows/README.ja.md): 入力欄の下のエージェント一覧の各行に、モデル、
  effort、コンテキストのゲージ、経過時間を、行の間でそろった列で示します。
- [timeline](plugins/timeline/README.ja.md): セッションごとにモデルが保つタスクツリーを、入力欄の
  上のバー、ペイン、更新ごとのカード、稼働中の全セッションの一覧で示します。

## ライセンス

MIT です。[LICENSE](LICENSE) を参照してください。ほかの著作物を移した mod は、その著作物の
告知を mod 自身の `THIRD_PARTY_NOTICES.md` に収めています。

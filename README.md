# @dimension-studios/ai-changelog

[![npm version](https://img.shields.io/npm/v/%40dimension-studios%2Fai-changelog?style=flat-square)](https://www.npmjs.com/package/@dimension-studios/ai-changelog) [![CI](https://github.com/dimension-studios-inc/ai-changelog/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/dimension-studios-inc/ai-changelog/actions/workflows/check.yml) [![Release](https://github.com/dimension-studios-inc/ai-changelog/actions/workflows/release.yml/badge.svg)](https://github.com/dimension-studios-inc/ai-changelog/actions/workflows/release.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square)](./LICENSE)

AI-written release announcements for semantic-release. Generate one concise changelog message from the titles and descriptions of the pull requests merged in the release, then publish it to Discord, Slack, or both. Each line links the pull requests it comes from, and a line that cites none of the release's pull requests is dropped.

## Contents

- [Install](#install)
- [Quick Start](#quick-start)
- [Configuration](#configuration)
- [Publishers](#publishers)
- [Retry Notifications](#retry-notifications)
- [CI and Testing](#ci-and-testing)
- [License](#license)

## Install

```sh
npm install --save-dev @dimension-studios/ai-changelog
```

## Quick Start

Add the plugin to the semantic-release plugins:

```js
export default {
  branches: ["main"],
  plugins: [
    "@semantic-release/commit-analyzer",
    "@semantic-release/release-notes-generator",
    "@dimension-studios/ai-changelog",
  ],
}
```

Set the required CI secrets:

```sh
GITHUB_TOKEN=...
AI_GATEWAY_API_KEY=...
AI_CHANGELOG_DISCORD_WEBHOOK=https://discord.com/api/webhooks/...
AI_CHANGELOG_SLACK_WEBHOOK=https://hooks.slack.com/services/...
```

At least one publisher webhook is required unless `dryRun` is enabled.

The plugin finds the pull requests from the commit subjects of the release (`... (#123)` for a squash merge, `Merge pull request #123` for a merge commit) and reads their title and description from the GitHub API with `GITHUB_TOKEN`, which needs read access to pull requests. Commits without a pull request number are not read.

## Configuration

```js
export default {
  plugins: [
    [
      "@dimension-studios/ai-changelog",
      {
        branches: ["main"],
        model: "openai/gpt-5.4-nano",
        prompt: "Write concise release notes for non-developer readers.",
        discordWebhookUrl: process.env.AI_CHANGELOG_DISCORD_WEBHOOK,
        slackWebhookUrl: process.env.AI_CHANGELOG_SLACK_WEBHOOK,
        includePaths: ["src/", "packages/"],
        excludePaths: ["packages/generated/"],
        dryRun: false,
      },
    ],
  ],
}
```

### Required Options

At least one publisher webhook is required unless `dryRun` is enabled.

| Option              | Default                         | Description                                          |
| ------------------- | ------------------------------- | ---------------------------------------------------- |
| `discordWebhookUrl` | `AI_CHANGELOG_DISCORD_WEBHOOK`  | Discord webhook URL.                                 |
| `slackWebhookUrl`   | `AI_CHANGELOG_SLACK_WEBHOOK`    | Slack incoming webhook URL.                          |
| `gatewayApiKey`     | `AI_GATEWAY_API_KEY`            | Vercel AI Gateway API key.                           |
| `githubToken`       | `GITHUB_TOKEN`, then `GH_TOKEN` | GitHub token that reads the release's pull requests. |

### Optional Options

| Option         | Default                              | Description                                                            |
| -------------- | ------------------------------------ | ---------------------------------------------------------------------- |
| `model`        | `openai/gpt-5.4-nano`                | AI SDK Gateway model ID.                                               |
| `prompt`       | built-in release announcement prompt | System prompt used to generate the announcement title and description. |
| `branches`     | `["main"]`                           | Branches allowed to publish announcements.                             |
| `includePaths` | all paths                            | Git path prefixes; a pull request counts only if it changes one.       |
| `excludePaths` | common generated/build files         | Extra git paths that do not count.                                     |
| `dryRun`       | `false`                              | Generate and log payloads without posting.                             |

## Publishers

### Discord

Discord messages are sent as embeds with the generated title and description.

```js
export default {
  plugins: [
    // ...other semantic-release plugins
    [
      "@dimension-studios/ai-changelog",
      {
        discordWebhookUrl: process.env.AI_CHANGELOG_DISCORD_WEBHOOK,
      },
    ],
  ],
}
```

### Slack

Slack messages use Block Kit:

- `header` block for the generated title
- Markdown `section` block for the generated description
- `context` block with version and branch metadata
- top-level `text` fallback for notifications and accessibility

```js
export default {
  plugins: [
    // ...other semantic-release plugins
    [
      "@dimension-studios/ai-changelog",
      {
        slackWebhookUrl: process.env.AI_CHANGELOG_SLACK_WEBHOOK,
      },
    ],
  ],
}
```

Create a Slack incoming webhook from your Slack app settings, then store the generated URL as `AI_CHANGELOG_SLACK_WEBHOOK`.

### Discord and Slack

```js
export default {
  plugins: [
    // ...other semantic-release plugins
    [
      "@dimension-studios/ai-changelog",
      {
        discordWebhookUrl: process.env.AI_CHANGELOG_DISCORD_WEBHOOK,
        slackWebhookUrl: process.env.AI_CHANGELOG_SLACK_WEBHOOK,
      },
    ],
  ],
}
```

## Retry Notifications

If semantic-release succeeds but AI generation or webhook delivery fails, retry the notification without rerunning the
release:

```sh
npx ai-changelog retry --branch main
```

By default, the retry command uses the latest reachable git tag, regenerates the AI announcement from the previous tag to
that release tag, and posts to every configured publisher. Use `--version` for a specific release:

```sh
npx ai-changelog retry --version 1.0.1 --branch main
```

Retry only one publisher when the other message was already posted:

```sh
npx ai-changelog retry --version 1.0.1 --branch main --publisher slack
npx ai-changelog retry --version 1.0.1 --branch main --publisher discord
```

Use `--dry-run` to verify the generated payloads without posting:

```sh
npx ai-changelog retry --version 1.0.1 --branch main --dry-run
```

The retry command reads the same environment variables as the semantic-release plugin:

```sh
GITHUB_TOKEN=...
AI_GATEWAY_API_KEY=...
AI_CHANGELOG_DISCORD_WEBHOOK=https://discord.com/api/webhooks/...
AI_CHANGELOG_SLACK_WEBHOOK=https://hooks.slack.com/services/...
```

You can also override those values for a single local run with `--github-token`, `--gateway-api-key`,
`--discord-webhook-url`, and `--slack-webhook-url`.

### GitHub Actions Retry

To make retries available from the GitHub Actions UI, add a manual workflow in your repository that checks out full git
history, installs dependencies, builds the package, and runs `ai-changelog retry`. Expose only the retry-specific inputs
operators need:

- `version`: leave blank to retry the latest tag, or enter a version such as `1.0.1`.
- `branch`: the branch name shown in Slack/Discord metadata, for example `main`.
- `publisher`: `both`, `slack`, or `discord`.
- `dry_run`: preview payloads without sending webhook requests.

Use the same `GITHUB_TOKEN`, `AI_GATEWAY_API_KEY`, `AI_CHANGELOG_DISCORD_WEBHOOK`, and `AI_CHANGELOG_SLACK_WEBHOOK` secrets as your
release workflow so retries use the same model and webhook configuration.

For example:

```yaml
name: Retry AI Changelog

on:
  workflow_dispatch:
    inputs:
      version:
        description: "Release version. Leave blank to use the latest tag."
        required: false
        type: string
      branch:
        description: "Branch name to show in Slack/Discord metadata."
        required: true
        default: main
        type: string
      publisher:
        description: "Notification target to retry."
        required: true
        default: both
        type: choice
        options: [both, slack, discord]
      dry_run:
        description: "Generate payloads without posting to webhooks."
        required: true
        default: false
        type: boolean

permissions:
  contents: read
  pull-requests: read

jobs:
  retry:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - name: Retry changelog notification
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          AI_GATEWAY_API_KEY: ${{ secrets.AI_GATEWAY_API_KEY }}
          AI_CHANGELOG_DISCORD_WEBHOOK: ${{ secrets.AI_CHANGELOG_DISCORD_WEBHOOK }}
          AI_CHANGELOG_SLACK_WEBHOOK: ${{ secrets.AI_CHANGELOG_SLACK_WEBHOOK }}
          RETRY_VERSION: ${{ inputs.version }}
          RETRY_BRANCH: ${{ inputs.branch }}
          RETRY_PUBLISHER: ${{ inputs.publisher }}
          RETRY_DRY_RUN: ${{ inputs.dry_run }}
        run: |
          args=(retry --branch "$RETRY_BRANCH" --publisher "$RETRY_PUBLISHER" --dry-run "$RETRY_DRY_RUN")
          if [ -n "$RETRY_VERSION" ]; then
            args+=(--version "$RETRY_VERSION")
          fi
          npx ai-changelog "${args[@]}"
```

## CI and Testing

Use `dryRun: true` when validating the plugin in CI. The plugin still reads the release's pull requests and generates notification payloads, but it does not call any webhooks.

```js
export default {
  plugins: [
    // ...other semantic-release plugins
    [
      "@dimension-studios/ai-changelog",
      {
        dryRun: true,
      },
    ],
  ],
}
```

This package is verified with:

```sh
bun run check
bun run type-check
bun run knip
bun run test
bun run build
```

## License

MIT

#!/usr/bin/env node

import { realpathSync } from "node:fs"
import { fileURLToPath } from "node:url"

import {
  DEFAULT_MODEL,
  type PublisherSelection,
  type RetryOptions,
  retryReleaseAnnouncement,
} from "./retry"

const publisherSelections: ReadonlySet<string> = new Set<PublisherSelection>([
  "both",
  "discord",
  "slack",
])

function isPublisherSelection(value: string): value is PublisherSelection {
  return publisherSelections.has(value)
}

function readValue(args: string[], index: number, flag: string) {
  const value = args[index + 1]
  if (!value || value.startsWith("--")) {
    throw new Error(`Missing value for ${flag}`)
  }

  return value
}

function readBoolean(value: string | undefined) {
  switch (value) {
    case undefined:
    case "true":
      return true
    case "false":
      return false
    default:
      throw new Error(`Expected boolean value, received ${value}`)
  }
}

function readOptionalValue(args: string[], index: number) {
  const value = args[index + 1]
  if (!value || value.startsWith("--")) return undefined
  return value
}

function realpathOrOriginal(path: string) {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

export function isCliEntrypoint(argvPath = process.argv[1], moduleUrl = import.meta.url) {
  if (!argvPath) return false

  return realpathOrOriginal(argvPath) === fileURLToPath(moduleUrl)
}

function printRetryHelp() {
  console.info(`Usage: ai-changelog retry [options]

Options:
  --version <version>          Release version, for example 1.0.1
  --tag <tag>                  Release tag, for example v1.0.1
  --branch <branch>            Branch name to show in notification metadata
  --publisher <target>         both, slack, or discord (default: both)
  --dry-run [true|false]       Generate payloads without posting
  --gateway-api-key <key>      Override AI_GATEWAY_API_KEY
  --github-token <token>       Override GITHUB_TOKEN and GH_TOKEN
  --discord-webhook-url <url>  Override AI_CHANGELOG_DISCORD_WEBHOOK
  --slack-webhook-url <url>    Override AI_CHANGELOG_SLACK_WEBHOOK
  --model <model>              AI Gateway model (default: ${DEFAULT_MODEL})
  --prompt <prompt>            Override the system prompt
  --include-path <path>        Include git path; repeat or comma-separate
  --exclude-path <path>        Exclude git path; repeat or comma-separate
  --help                       Show this help
`)
}

export function parseRetryArgs(args: string[]): RetryOptions {
  const parsed: RetryOptions = {
    branchName: "",
    publisher: "both",
    model: DEFAULT_MODEL,
  }

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]

    switch (arg) {
      case "--version":
        parsed.version = readValue(args, index, arg)
        index += 1
        break
      case "--tag":
        parsed.tag = readValue(args, index, arg)
        index += 1
        break
      case "--branch":
        parsed.branchName = readValue(args, index, arg)
        index += 1
        break
      case "--publisher": {
        const publisher = readValue(args, index, arg)
        if (!isPublisherSelection(publisher)) {
          throw new Error("--publisher must be one of both, slack, or discord")
        }
        parsed.publisher = publisher
        index += 1
        break
      }
      case "--dry-run": {
        const value = readOptionalValue(args, index)
        parsed.dryRun = readBoolean(value)
        if (value) index += 1
        break
      }
      case "--gateway-api-key":
        parsed.gatewayApiKey = readValue(args, index, arg)
        index += 1
        break
      case "--github-token":
        parsed.githubToken = readValue(args, index, arg)
        index += 1
        break
      case "--discord-webhook-url":
        parsed.discordWebhookUrl = readValue(args, index, arg)
        index += 1
        break
      case "--slack-webhook-url":
        parsed.slackWebhookUrl = readValue(args, index, arg)
        index += 1
        break
      case "--model":
        parsed.model = readValue(args, index, arg)
        index += 1
        break
      case "--prompt":
        parsed.prompt = readValue(args, index, arg)
        index += 1
        break
      case "--include-path":
        parsed.includePaths = [...(parsed.includePaths ?? []), readValue(args, index, arg)]
        index += 1
        break
      case "--exclude-path":
        parsed.excludePaths = [...(parsed.excludePaths ?? []), readValue(args, index, arg)]
        index += 1
        break
      case "--help":
        printRetryHelp()
        throw new Error("__HELP__")
      default:
        throw new Error(`Unknown option ${arg}`)
    }
  }

  if (parsed.version && parsed.tag) {
    throw new Error("Use either --version or --tag, not both")
  }

  if (!parsed.branchName.trim()) {
    throw new Error("Missing required --branch")
  }

  return parsed
}

async function main() {
  const [command, ...args] = process.argv.slice(2)

  if (command !== "retry") {
    console.error("Usage: ai-changelog retry [options]")
    process.exitCode = 1
    return
  }

  try {
    const options = parseRetryArgs(args)
    await retryReleaseAnnouncement({
      options,
      logger: console,
    })
  } catch (error) {
    if (error instanceof Error && error.message === "__HELP__") return
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}

if (isCliEntrypoint()) {
  await main()
}

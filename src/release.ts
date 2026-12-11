import { buildPrompt, generateAnnouncement, renderAnnouncement } from "./ai"
import { collectReleasePullRequests, runGit } from "./git"
import { fetchPullRequests, parseGitHubRepository } from "./github"
import { createDiscordPublisher } from "./publishers/discord"
import { createSlackPublisher } from "./publishers/slack"
import type { Publisher, PublisherResult, ReleaseInput, ResolvedConfig } from "./shared/types"

const MAX_PULL_REQUESTS = 200

function createPublishers(config: ResolvedConfig): Publisher[] {
  const publishers: Publisher[] = []

  if (config.discordWebhookUrl) {
    publishers.push(createDiscordPublisher({ webhookUrl: config.discordWebhookUrl }))
  }

  if (config.slackWebhookUrl) {
    publishers.push(createSlackPublisher({ webhookUrl: config.slackWebhookUrl }))
  }

  if (publishers.length === 0 && config.dryRun) {
    publishers.push(createDiscordPublisher({ webhookUrl: "dry-run" }))
  }

  return publishers
}

function combinePublisherResults(results: PublisherResult[]) {
  if (results.some((result) => result.sent)) return { sent: true as const }

  return results[0] ?? { sent: false as const, reason: "empty-output" as const }
}

export async function sendReleaseNotesForRange(input: ReleaseInput) {
  if (!input.config.branches.includes(input.branchName)) {
    input.logger.log(`Skipping release message for unsupported branch ${input.branchName}`)
    return { sent: false as const, reason: "unsupported-branch" as const }
  }

  const releasePullRequests = await collectReleasePullRequests({
    from: input.from,
    to: input.to,
    config: input.config,
  })
  input.logger.log(
    `Found ${releasePullRequests.length} pull requests between ${input.from} and ${input.to}`,
  )
  if (releasePullRequests.length === 0) {
    input.logger.log("Skipping release message because no pull request touches an included path")
    return { sent: false as const, reason: "empty-output" as const }
  }

  const kept = releasePullRequests.slice(0, MAX_PULL_REQUESTS)
  if (kept.length < releasePullRequests.length) {
    input.logger.warn(
      `Only the ${MAX_PULL_REQUESTS} most recent pull requests are sent to the model, ` +
        `${releasePullRequests.length - MAX_PULL_REQUESTS} older ones are left out`,
    )
  }

  const { found, missing } = await fetchPullRequests({
    repository: parseGitHubRepository(await runGit(["remote", "get-url", "origin"])),
    numbers: kept.map((pullRequest) => pullRequest.number),
    token: input.config.githubToken,
  })
  if (found.size === 0) {
    throw new Error(
      `None of the ${missing.length} pull requests of the release were found on GitHub: ` +
        "check that the token can read this repository's pull requests " +
        "and that the (#N) numbers of the commits are pull requests",
    )
  }
  if (missing.length > 0) {
    input.logger.warn(`Pull requests not found in this repository: ${missing.join(", ")}`)
  }

  const pullRequests = kept.flatMap((pullRequest) => {
    const details = found.get(pullRequest.number)
    return details ? [{ ...details, files: pullRequest.files }] : []
  })

  const generated = await generateAnnouncement({
    gatewayApiKey: input.config.gatewayApiKey,
    model: input.config.model,
    prompt: buildPrompt({ version: input.version, pullRequests }),
    systemPrompt: input.config.prompt,
    logger: input.logger,
  })
  const announcement = renderAnnouncement({
    announcement: generated,
    version: input.version,
    pullRequests: found,
    logger: input.logger,
  })

  const publishers = createPublishers(input.config)
  const results = await Promise.all(
    publishers.map((publisher) =>
      publisher.publish({
        announcement,
        branchName: input.branchName,
        version: input.version,
        dryRun: input.config.dryRun,
        logger: input.logger,
      }),
    ),
  )

  return combinePublisherResults(results)
}

import { beforeEach, describe, expect, it, vi } from "vitest"

import type { ResolvedConfig } from "../src/shared/types"

const mocks = vi.hoisted(() => {
  const collectReleasePullRequests = vi.fn()
  const runGit = vi.fn()
  const fetchPullRequests = vi.fn()
  const buildPrompt = vi.fn()
  const generateAnnouncement = vi.fn()
  const renderAnnouncement = vi.fn()
  const discordPublish = vi.fn()
  const slackPublish = vi.fn()
  const createDiscordPublisher = vi.fn(() => ({ name: "discord", publish: discordPublish }))
  const createSlackPublisher = vi.fn(() => ({ name: "slack", publish: slackPublish }))

  return {
    buildPrompt,
    collectReleasePullRequests,
    createDiscordPublisher,
    createSlackPublisher,
    discordPublish,
    fetchPullRequests,
    generateAnnouncement,
    runGit,
    renderAnnouncement,
    slackPublish,
  }
})

vi.mock("../src/git", () => ({
  collectReleasePullRequests: mocks.collectReleasePullRequests,
  runGit: mocks.runGit,
}))

vi.mock("../src/github", () => ({
  fetchPullRequests: mocks.fetchPullRequests,
  parseGitHubRepository: () => ({ owner: "org", repo: "repo" }),
}))

vi.mock("../src/ai", () => ({
  buildPrompt: mocks.buildPrompt,
  generateAnnouncement: mocks.generateAnnouncement,
  renderAnnouncement: mocks.renderAnnouncement,
}))

vi.mock("../src/publishers/discord", () => ({
  createDiscordPublisher: mocks.createDiscordPublisher,
}))

vi.mock("../src/publishers/slack", () => ({
  createSlackPublisher: mocks.createSlackPublisher,
}))

const config: ResolvedConfig = {
  discordWebhookUrl: "https://discord.example/webhook",
  slackWebhookUrl: "https://slack.example/webhook",
  gatewayApiKey: "key",
  githubToken: "github-token",
  model: "xai/grok-3-beta",
  prompt: "system prompt",
  branches: ["main"],
  includePaths: [],
  excludePaths: [],
  dryRun: false,
}

const pullRequest = {
  number: 12,
  title: "fix: thing",
  body: "Why",
  url: "https://github.com/org/repo/pull/12",
}

describe("sendReleaseNotesForRange", () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockClear()

    mocks.collectReleasePullRequests.mockResolvedValue([
      { number: 12, files: ["src/index.ts"] },
      { number: 13, files: ["src/other.ts"] },
    ])
    mocks.runGit.mockResolvedValue("git@github.com:org/repo.git")
    mocks.fetchPullRequests.mockResolvedValue({
      found: new Map([[12, pullRequest]]),
      missing: [13],
    })
    mocks.buildPrompt.mockReturnValue("prompt")
    mocks.generateAnnouncement.mockResolvedValue({ title: "Release", sections: [] })
    mocks.renderAnnouncement.mockReturnValue({ title: "Release", description: "Shipped" })
    mocks.discordPublish.mockResolvedValue({ sent: true })
    mocks.slackPublish.mockResolvedValue({ sent: true })
  })

  it("skips unsupported branches before reading the release", async () => {
    const { sendReleaseNotesForRange } = await import("../src/release")

    const result = await sendReleaseNotesForRange({
      from: "from",
      to: "to",
      version: "1.2.3",
      branchName: "dev",
      logger: console,
      config,
    })

    expect(result).toEqual({ sent: false, reason: "unsupported-branch" })
    expect(mocks.collectReleasePullRequests).not.toHaveBeenCalled()
    expect(mocks.generateAnnouncement).not.toHaveBeenCalled()
  })

  it("skips a release with no pull request before calling GitHub or the model", async () => {
    mocks.collectReleasePullRequests.mockResolvedValue([])
    const { sendReleaseNotesForRange } = await import("../src/release")

    const result = await sendReleaseNotesForRange({
      from: "from",
      to: "to",
      version: "1.2.3",
      branchName: "main",
      logger: console,
      config,
    })

    expect(result).toEqual({ sent: false, reason: "empty-output" })
    expect(mocks.fetchPullRequests).not.toHaveBeenCalled()
    expect(mocks.generateAnnouncement).not.toHaveBeenCalled()
  })

  it("writes one announcement from the pull requests found and publishes it everywhere", async () => {
    const { sendReleaseNotesForRange } = await import("../src/release")

    const result = await sendReleaseNotesForRange({
      from: "from",
      to: "to",
      version: "1.2.3",
      branchName: "main",
      logger: console,
      config,
    })

    expect(result).toEqual({ sent: true })
    expect(mocks.fetchPullRequests).toHaveBeenCalledWith({
      repository: { owner: "org", repo: "repo" },
      numbers: [12, 13],
      token: "github-token",
    })
    expect(mocks.buildPrompt).toHaveBeenCalledWith({
      version: "1.2.3",
      pullRequests: [{ ...pullRequest, files: ["src/index.ts"] }],
    })
    expect(mocks.generateAnnouncement).toHaveBeenCalledWith(
      expect.objectContaining({ prompt: "prompt", systemPrompt: "system prompt" }),
    )
    for (const publish of [mocks.discordPublish, mocks.slackPublish]) {
      expect(publish).toHaveBeenCalledWith(
        expect.objectContaining({
          announcement: { title: "Release", description: "Shipped" },
          version: "1.2.3",
        }),
      )
    }
  })

  it("fails when GitHub finds none of the pull requests instead of posting nothing", async () => {
    mocks.fetchPullRequests.mockResolvedValue({ found: new Map(), missing: [12, 13] })
    const { sendReleaseNotesForRange } = await import("../src/release")

    await expect(
      sendReleaseNotesForRange({
        from: "from",
        to: "to",
        version: "1.2.3",
        branchName: "main",
        logger: console,
        config,
      }),
    ).rejects.toThrow("None of the 2 pull requests of the release were found on GitHub")
    expect(mocks.generateAnnouncement).not.toHaveBeenCalled()
  })
})

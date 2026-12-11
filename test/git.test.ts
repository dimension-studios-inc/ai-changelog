import { describe, expect, it, vi } from "vitest"

import {
  collectReleasePullRequests,
  EMPTY_TREE_GIT_HEAD,
  isIncludedPath,
  pullRequestNumber,
} from "../src/git"
import type { ResolvedConfig } from "../src/shared/types"

const config: ResolvedConfig = {
  discordWebhookUrl: "webhook",
  gatewayApiKey: "key",
  githubToken: "github-token",
  model: "xai/grok-3-beta",
  prompt: "prompt",
  branches: ["main"],
  includePaths: ["src/"],
  excludePaths: ["src/generated/"],
  dryRun: false,
}

describe("git helpers", () => {
  it("filters included paths", () => {
    expect(isIncludedPath("src/index.ts", config)).toBe(true)
    expect(isIncludedPath("docs/readme.md", config)).toBe(false)
    expect(isIncludedPath("src/generated/schema.ts", config)).toBe(false)
  })

  it("reads pull request numbers from squash and merge commit subjects", () => {
    expect(pullRequestNumber("fix(app): show the cancel reason (#10907)")).toBe(10907)
    expect(pullRequestNumber("Merge pull request #12 from org/branch")).toBe(12)
    expect(pullRequestNumber("chore(release): 1.2.3 [skip ci]")).toBeUndefined()
    expect(pullRequestNumber("fix: handle (#12) in the middle")).toBeUndefined()
  })

  it("collects the pull requests of a range with their included files", async () => {
    const git = vi.fn(
      async (_args: string[]) =>
        "\u001efeat: new page (#2)\n\nsrc/page.ts\nsrc/generated/schema.ts\n" +
        "\u001eMerge branch 'main' into main-release\n\nsrc/page.ts\n" +
        "\u001efix: generated only (#3)\n\nsrc/generated/schema.ts\n" +
        "\u001efix: first part (#1)\n\nsrc/a.ts\n" +
        "\u001efix: cherry-pick of the same pull request (#1)\n\nsrc/b.ts\nsrc/a.ts",
    )

    const pullRequests = await collectReleasePullRequests({ from: "from", to: "to", config, git })

    expect(pullRequests).toEqual([
      { number: 2, files: ["src/page.ts"] },
      { number: 1, files: ["src/a.ts", "src/b.ts"] },
    ])
    expect(git).toHaveBeenCalledWith([
      "log",
      "from..to",
      "--full-history",
      "--diff-merges=first-parent",
      "--name-only",
      "--format=\u001e%s",
      "--",
      "src/",
      ":(exclude)src/generated/",
    ])
  })

  it("reads the whole history for a first release", async () => {
    const git = vi.fn(async (_args: string[]) => "")

    await collectReleasePullRequests({ from: EMPTY_TREE_GIT_HEAD, to: "to", config, git })

    expect(git.mock.calls[0]?.[0]?.[1]).toBe("to")
  })
})

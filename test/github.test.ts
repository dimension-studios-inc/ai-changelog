import { describe, expect, it, vi } from "vitest"

import { fetchPullRequests, parseGitHubRepository } from "../src/github"

const repository = { owner: "org", repo: "repo" }

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status })
}

describe("github", () => {
  it("reads the repository from HTTPS and SSH remotes", () => {
    expect(parseGitHubRepository("https://github.com/org/repo.git")).toEqual(repository)
    expect(parseGitHubRepository("https://x-access-token:t@github.com/org/repo")).toEqual(
      repository,
    )
    expect(parseGitHubRepository("git@github.com:org/repo.git")).toEqual(repository)
    expect(() => parseGitHubRepository("https://user:secret@gitlab.com/org/repo.git")).toThrow(
      "The origin remote is not a GitHub repository",
    )
  })

  it("fetches pull requests and reports the ones that do not exist", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const href = url instanceof Request ? url.url : url.toString()
      if (href.endsWith("/pulls/1")) {
        return jsonResponse(200, {
          title: "fix: one",
          body: null,
          html_url: "https://github.com/org/repo/pull/1",
        })
      }
      return jsonResponse(404, { message: "Not Found" })
    })

    const { found, missing } = await fetchPullRequests({
      repository,
      numbers: [1, 2],
      token: "github-token",
      fetchImpl,
    })

    expect(found.get(1)).toEqual({
      number: 1,
      title: "fix: one",
      body: "",
      url: "https://github.com/org/repo/pull/1",
    })
    expect(missing).toEqual([2])
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.github.com/repos/org/repo/pulls/1",
      expect.objectContaining({
        headers: expect.objectContaining({ authorization: "Bearer github-token" }),
      }),
    )
  })

  it("fails on any other GitHub error instead of writing notes from partial data", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(403, { message: "rate limited" }))

    await expect(
      fetchPullRequests({
        repository,
        numbers: [1],
        token: "github-token",
        fetchImpl,
      }),
    ).rejects.toThrow("GitHub pull request #1 failed: 403")
  })
})

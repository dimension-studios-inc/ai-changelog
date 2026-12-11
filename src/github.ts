import * as z from "zod"

const pullRequestResponseSchema = z.object({
  title: z.string(),
  body: z.string().nullable(),
  html_url: z.string(),
})

export type GitHubRepository = {
  owner: string
  repo: string
}

export type PullRequestDetails = {
  number: number
  title: string
  body: string
  url: string
}

const GITHUB_API_URL = "https://api.github.com"
const FETCH_CONCURRENCY = 4

export function parseGitHubRepository(remoteUrl: string): GitHubRepository {
  const match = remoteUrl.trim().match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/)
  if (!(match?.[1] && match[2])) {
    // The URL is left out of the message: an HTTPS remote can carry a token.
    throw new Error("The origin remote is not a GitHub repository")
  }

  return { owner: match[1], repo: match[2] }
}

async function fetchPullRequest({
  repository,
  number,
  token,
  fetchImpl,
}: {
  repository: GitHubRepository
  number: number
  token: string
  fetchImpl: typeof fetch
}): Promise<PullRequestDetails | undefined> {
  const response = await fetchImpl(
    `${GITHUB_API_URL}/repos/${repository.owner}/${repository.repo}/pulls/${number}`,
    {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "user-agent": "ai-changelog",
        "x-github-api-version": "2022-11-28",
      },
      signal: AbortSignal.timeout(30_000),
    },
  )

  // A commit can name a pull request of another repository (a cherry-pick from upstream).
  if (response.status === 404) return undefined

  if (!response.ok) {
    const body = await response.text()
    throw new Error(`GitHub pull request #${number} failed: ${response.status} ${body}`)
  }

  const pullRequest = pullRequestResponseSchema.parse(await response.json())

  return {
    number,
    title: pullRequest.title,
    body: pullRequest.body ?? "",
    url: pullRequest.html_url,
  }
}

export async function fetchPullRequests({
  repository,
  numbers,
  token,
  fetchImpl = fetch,
}: {
  repository: GitHubRepository
  numbers: number[]
  token: string
  fetchImpl?: typeof fetch
}) {
  const found = new Map<number, PullRequestDetails>()
  const missing: number[] = []

  for (let index = 0; index < numbers.length; index += FETCH_CONCURRENCY) {
    const batch = numbers.slice(index, index + FETCH_CONCURRENCY)
    // oxlint-disable-next-line no-await-in-loop -- batches keep GitHub requests a few at a time.
    const results = await Promise.all(
      batch.map((number) => fetchPullRequest({ repository, number, token, fetchImpl })),
    )

    results.forEach((pullRequest, position) => {
      if (pullRequest) found.set(pullRequest.number, pullRequest)
      else missing.push(batch[position])
    })
  }

  return { found, missing }
}

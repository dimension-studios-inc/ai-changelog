import { execa } from "execa"

import type { ResolvedConfig } from "./shared/types"

export type GitRunner = (args: string[]) => Promise<string>

export type ReleasePullRequest = {
  number: number
  files: string[]
}

export const runGit: GitRunner = async (args) => {
  const { stdout } = await execa("git", args, { stdio: "pipe" })
  return (stdout ?? "").trim()
}

export const EMPTY_TREE_GIT_HEAD = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"

const COMMIT_SEPARATOR = "\u001e"
// Squash merges end their subject with "(#123)"; merge commits start with "Merge pull request #123".
const PULL_REQUEST_SUBJECT = /\(#(\d+)\)\s*$|^Merge pull request #(\d+)/

function excludeArgs(paths: string[]) {
  return paths.map((path) => `:(exclude)${path}`)
}

function pathArgs(paths: string[]) {
  return paths.length > 0 ? paths : ["."]
}

export function isIncludedPath(
  file: string,
  config: Pick<ResolvedConfig, "includePaths" | "excludePaths">,
) {
  if (
    config.includePaths.length > 0 &&
    !config.includePaths.some((path) => file.startsWith(path))
  ) {
    return false
  }

  return !config.excludePaths.some((path) => {
    if (path.includes("*")) return false
    return file === path || file.startsWith(path.replace(/\/$/, ""))
  })
}

export function pullRequestNumber(subject: string) {
  const match = subject.match(PULL_REQUEST_SUBJECT)
  const number = match?.[1] ?? match?.[2]
  return number ? Number(number) : undefined
}

/** Pull requests merged in the range that touch an included path, newest first. */
export async function collectReleasePullRequests({
  from,
  to,
  config,
  git = runGit,
}: {
  from: string
  to: string
  config: ResolvedConfig
  git?: GitRunner
}): Promise<ReleasePullRequest[]> {
  const log = await git([
    "log",
    // The empty tree is not a commit: a first release reads the whole history up to `to`.
    from === EMPTY_TREE_GIT_HEAD ? to : `${from}..${to}`,
    "--full-history",
    "--diff-merges=first-parent",
    "--name-only",
    `--format=${COMMIT_SEPARATOR}%s`,
    "--",
    ...pathArgs(config.includePaths),
    ...excludeArgs(config.excludePaths),
  ])

  const pullRequests = new Map<number, Set<string>>()
  for (const entry of log.split(COMMIT_SEPARATOR)) {
    const [subject, ...lines] = entry.split("\n")
    const number = pullRequestNumber(subject.trim())
    if (number === undefined) continue

    const files = lines
      .map((file) => file.trim())
      .filter((file) => file && isIncludedPath(file, config))
    if (files.length === 0) continue

    const known = pullRequests.get(number) ?? new Set<string>()
    for (const file of files) known.add(file)
    pullRequests.set(number, known)
  }

  return [...pullRequests].map(([number, files]) => ({ number, files: [...files] }))
}

import { resolveConfig } from "./config"
import { EMPTY_TREE_GIT_HEAD } from "./git"
import { sendReleaseNotesForRange } from "./release"
import type { PluginConfig, ReleaseNotesLogger } from "./shared/types"

export type { GatewayModelId } from "ai"
export { DEFAULT_EXCLUDE_PATHS, resolveConfig } from "./config"
export { sendReleaseNotesForRange } from "./release"
export { resolveRetryReleaseContext, retryReleaseAnnouncement } from "./retry"
export type { Announcement, PluginConfig, ReleaseNotesLogger, ResolvedConfig } from "./shared/types"

type SemanticReleaseSuccessContext = {
  nextRelease: {
    gitHead: string
    version: string
  }
  lastRelease?: {
    gitHead?: string
  }
  branch: {
    name: string
  }
  logger: ReleaseNotesLogger
}

export default {
  async success(pluginConfig: PluginConfig, context: SemanticReleaseSuccessContext) {
    const config = resolveConfig(pluginConfig)

    return await sendReleaseNotesForRange({
      from: context.lastRelease?.gitHead ?? EMPTY_TREE_GIT_HEAD,
      to: context.nextRelease.gitHead,
      version: context.nextRelease.version,
      branchName: context.branch.name,
      logger: context.logger,
      config,
    })
  },
}

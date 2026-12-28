// fork: skills. The skills toolkit's registration and the list of every toolkit `/mcp` registers.
// McpHttpServer.ts hooks in with one line each, so upstream merges rarely touch fork code.
import type * as Toolkit from "effect/ai/Toolkit";
import * as Layer from "effect/Layer";

import * as ThreadCommandExecutor from "../orchestration-v2/ThreadCommandExecutor.ts";
import type { toolkitRegistration } from "./McpHttpServer.ts";
import { AttachmentToolkit } from "./toolkits/attachment/tools.ts";
import { DeviceScreenshotToolkit, DeviceStandardToolkit } from "./toolkits/device/tools.ts";
import { EnvironmentToolkit } from "./toolkits/environment/tools.ts";
import { FeedbackToolkit } from "./toolkits/feedback/tools.ts";
import { HtmlPreviewToolkit, HtmlRenderToolkit } from "./toolkits/html/tools.ts";
import { IssuesToolkit } from "./toolkits/issues/tools.ts";
import { MessageToolkit } from "./toolkits/message/tools.ts";
import { OrchestratorToolkit } from "./toolkits/orchestrator/tools.ts";
import { PreviewSnapshotToolkit, PreviewStandardToolkit } from "./toolkits/preview/tools.ts";
import { PreviewControlsToolkit } from "./toolkits/previewControls/tools.ts";
import { ProjectToolkit } from "./toolkits/project/tools.ts";
import { PullRequestsToolkit } from "./toolkits/pullRequests/tools.ts";
import * as SkillsHandlers from "./toolkits/skills/handlers.ts";
import { SkillsToolkit } from "./toolkits/skills/tools.ts";
import { ThemeToolkit } from "./toolkits/theme/tools.ts";
import { ThreadToolkit } from "./toolkits/thread/tools.ts";
import { WorkflowToolkit } from "./toolkits/workflow/tools.ts";
import { WorktreeToolkit } from "./toolkits/worktree/tools.ts";

/**
 * The skills toolkit, for `layerTools`. Takes McpHttpServer's `toolkitRegistration` as an
 * argument, since importing it here would make the two modules import each other.
 */
export const layerSkillsToolkit = (register: typeof toolkitRegistration) =>
  register(SkillsToolkit, SkillsHandlers.layer).pipe(Layer.provide(ThreadCommandExecutor.layer));

/**
 * Every toolkit `layerTools` registers, for describing `t3-code` without a
 * session (Settings → Tools). Add a toolkit here when upstream registers one;
 * AgentContextBudget.test.ts checks the two match.
 */
export const T3_MCP_TOOLKITS: ReadonlyArray<Toolkit.Any> = [
  PreviewStandardToolkit,
  PreviewSnapshotToolkit,
  OrchestratorToolkit,
  ThreadToolkit,
  WorkflowToolkit,
  AttachmentToolkit,
  ProjectToolkit,
  FeedbackToolkit,
  EnvironmentToolkit,
  ThemeToolkit,
  SkillsToolkit,
  PreviewControlsToolkit,
  WorktreeToolkit,
  PullRequestsToolkit,
  IssuesToolkit,
  DeviceStandardToolkit,
  DeviceScreenshotToolkit,
  HtmlRenderToolkit,
  HtmlPreviewToolkit,
  MessageToolkit,
];

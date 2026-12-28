// fork: skills. A draft's tool switches (`toolOverrides`).
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import {
  DraftId,
  partializeComposerDraftStoreState,
  useComposerDraftStore,
} from "./composerDraftStore";

const environmentId = EnvironmentId.make("environment-local");
const projectRef = scopeProjectRef(environmentId, ProjectId.make("project-checkout"));
const otherProjectRef = scopeProjectRef(environmentId, ProjectId.make("project-other"));
const threadId = ThreadId.make("thread-checkout");
const draftId = DraftId.make("draft-checkout");
const store = () => useComposerDraftStore.getState();

describe("composerDraftStore tool switches", () => {
  beforeEach(() => {
    useComposerDraftStore.setState({
      rewindingThreadKeys: new Set(),
      draftsByThreadKey: {},
      draftThreadsByThreadKey: {},
      logicalProjectDraftThreadKeyByLogicalProjectKey: {},
      backgroundSubmissionThreadKeys: {},
      promotedDraftRedirects: {},
      stickyModelSelectionByProvider: {},
      stickyOptionsByModelByProvider: {},
      stickyActiveProvider: null,
    });
  });

  it("keeps a draft's tool switches until it moves to another project", () => {
    store().setProjectDraftThreadId(projectRef, draftId, { threadId });
    store().setDraftThreadContext(draftId, { toolOverrides: { skills: { review: false } } });
    store().setDraftThreadContext(draftId, { envMode: "worktree" });
    expect(store().getDraftSession(draftId)?.toolOverrides).toEqual({
      skills: { review: false },
    });
    expect(
      partializeComposerDraftStoreState(store()).draftThreadsByThreadKey[draftId],
    ).toMatchObject({ toolOverrides: { skills: { review: false } } });

    store().setDraftThreadContext(draftId, { projectRef: otherProjectRef });
    expect(store().getDraftSession(draftId)?.toolOverrides).toBeUndefined();
  });
});

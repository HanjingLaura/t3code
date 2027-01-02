import {
  settingsTextEditor,
  type SettingsTextDraftsByTarget,
} from "@t3tools/client-runtime/settings-text-drafts";
import type { ServerSettingsPatch } from "@t3tools/contracts/settings";
import { useEffect, useEffectEvent, useState } from "react";

export type WorktreeTextKey = "branchNamePrefix" | "branchNameInstructions" | "worktreesDirectory";

/** The page's text fields, saved together from the header or on leaving the page. */
export function useWorktreeTexts(props: {
  readonly targetsKey: string;
  /** Null where the targets differ. */
  readonly saved: Readonly<Record<WorktreeTextKey, string | null>>;
  /** Resolves whether everything saved. */
  readonly write: (patch: ServerSettingsPatch) => Promise<boolean>;
}) {
  const { targetsKey, saved, write } = props;
  const [drafts, setDrafts] = useState<SettingsTextDraftsByTarget<WorktreeTextKey>>(
    () => new Map(),
  );
  const editor = settingsTextEditor(drafts, targetsKey, saved);
  if (editor.reconciled !== drafts) setDrafts(editor.reconciled);
  const { typed, patch } = editor;
  const changed = Object.keys(patch).length > 0;
  return {
    changed,
    /** For a reset: text typed before it must not be saved after it. */
    discard: () => setDrafts(editor.discard),
    save: () => {
      const save = editor.save();
      if (!save) return;
      setDrafts(save.start);
      void write(patch).then((done) => {
        if (done) setDrafts(save.finish);
      });
    },
    field: (key: WorktreeTextKey) => ({
      text: typed(key) ?? saved[key] ?? "",
      mixed: saved[key] === null,
      setText: (text: string) => setDrafts(editor.edit(key, text)),
    }),
  };
}

export type WorktreeTexts = ReturnType<typeof useWorktreeTexts>;

/** Keyed by what the texts are saved to, so choosing something else saves them there first. */
export function SaveTextsOnLeave(props: { readonly save: () => void }) {
  // Android Back hides the keyboard without ending editing, and then only unmounts.
  const save = useEffectEvent(props.save);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- saves typed text to server settings when the page unmounts
  useEffect(() => () => save(), []);
  return null;
}

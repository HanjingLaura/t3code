/** Text typed into the fields of a settings page and not saved yet. */
export interface SettingsTextDrafts<Key extends string> {
  /** What the text is saved to. A selection can have a save in flight after the user switches away. */
  readonly targetsKey: string;
  readonly texts: Partial<
    Record<
      Key,
      {
        readonly text: string;
        readonly landed?: string;
        /** Every value the field showed since the first edit, such as saves that may still fail. */
        readonly over: readonly (string | null)[];
      }
    >
  >;
}

/** Each field's text, null where nothing is typed, and the patch that saves what changed. */
export function readSettingsTextDrafts<Key extends string>(
  drafts: SettingsTextDrafts<Key> | null,
  targetsKey: string,
  /** Null where the targets differ. */
  saved: Readonly<Record<Key, string | null>>,
) {
  const patch: Partial<Record<Key, string>> = {};
  const typed = (key: Key): string | null => {
    const draft = drafts?.targetsKey === targetsKey ? drafts.texts[key] : undefined;
    // Someone else saved another value meanwhile, and the field now shows that one. A save that
    // reached only some targets leaves them mixed, and keeps the text to save again.
    const replaced = saved[key] !== null && !draft?.over.includes(saved[key]);
    return draft === undefined || replaced ? null : draft.text;
  };
  for (const key of Object.keys(saved) as Key[]) {
    const text = typed(key)?.trim();
    if (text !== undefined && text !== saved[key]) patch[key] = text;
  }
  return { typed, patch };
}

export function withSettingsTextDraft<Key extends string>(
  drafts: SettingsTextDrafts<Key> | null,
  targetsKey: string,
  key: Key,
  edit: { readonly text: string; /** The value it replaces. */ readonly over: string | null },
): SettingsTextDrafts<Key> {
  const texts: SettingsTextDrafts<Key>["texts"] =
    drafts?.targetsKey === targetsKey ? drafts.texts : {};
  const over = new Set(texts[key]?.over).add(edit.over);
  return { targetsKey, texts: { ...texts, [key]: { text: edit.text, over: [...over] } } };
}

/**
 * Notes the texts of a save, so a server that reports one back late does not count as someone
 * else's change over what was typed since.
 */
export function withSentTexts<Key extends string>(
  drafts: SettingsTextDrafts<Key>,
  patch: Partial<Record<Key, string>>,
): SettingsTextDrafts<Key> {
  const texts = { ...drafts.texts };
  for (const key of Object.keys(patch) as Key[]) {
    const draft = texts[key];
    const sent = patch[key];
    if (draft !== undefined && sent !== undefined && !draft.over.includes(sent)) {
      texts[key] = { ...draft, over: [...draft.over, sent] };
    }
  }
  return { ...drafts, texts };
}

export type SettingsTextDraftsByTarget<Key extends string> = ReadonlyMap<
  string,
  SettingsTextDrafts<Key>
>;

/** A save started on leaving a selection can finish while another selection is being edited. */
export function settingsTextEditor<Key extends string>(
  all: SettingsTextDraftsByTarget<Key>,
  targetsKey: string,
  saved: Readonly<Record<Key, string | null>>,
) {
  type State = SettingsTextDraftsByTarget<Key>;
  const drafts = all.get(targetsKey) ?? null;
  const { typed, patch } = readSettingsTextDrafts(drafts, targetsKey, saved);
  const update = (current: State, next: SettingsTextDrafts<Key> | null) => {
    const result = new Map(current);
    if (next === null || Object.keys(next.texts).length === 0) result.delete(targetsKey);
    else result.set(targetsKey, next);
    return result;
  };

  // Keep successful edits visible until this selection's settings catch up.
  let reconciled = all;
  if (drafts !== null) {
    const confirmed = (Object.keys(drafts.texts) as Key[]).filter(
      (key) => drafts.texts[key]?.landed === saved[key],
    );
    if (confirmed.length > 0) {
      const texts = { ...drafts.texts };
      for (const key of confirmed) delete texts[key];
      reconciled = update(all, { targetsKey, texts });
    }
  }

  return {
    typed,
    patch,
    reconciled,
    discard: (current: State) => update(current, null),
    edit: (key: Key, text: string) => (current: State) =>
      update(
        current,
        withSettingsTextDraft(current.get(targetsKey) ?? null, targetsKey, key, {
          text,
          over: saved[key],
        }),
      ),
    save: () => {
      if (drafts === null || Object.keys(patch).length === 0) return null;
      const sent = withSentTexts(drafts, patch);
      return {
        start: (current: State) =>
          current.get(targetsKey) === drafts ? update(current, sent) : current,
        finish: (current: State) => {
          const latest = current.get(targetsKey);
          if (!latest) return current;
          const texts = { ...latest.texts };
          for (const key of Object.keys(patch) as Key[]) {
            const draft = texts[key];
            const value = patch[key];
            if (draft && draft === sent.texts[key] && value !== undefined) {
              texts[key] = { ...draft, landed: value };
            }
          }
          return update(current, { targetsKey, texts });
        },
      };
    },
  };
}

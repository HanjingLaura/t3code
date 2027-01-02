import { expect, it } from "vite-plus/test";

import {
  settingsTextEditor,
  type SettingsTextDraftsByTarget,
  readSettingsTextDrafts,
  withSentTexts,
  withSettingsTextDraft,
} from "./settingsTextDrafts.ts";

it("keeps typed text after a save that reached only some environments", () => {
  const drafts = withSettingsTextDraft<"prefix">(null, "a,b", "prefix", {
    text: "feat/",
    over: "t3",
  });
  const patchOver = (targetsKey: string, prefix: string | null) =>
    readSettingsTextDrafts(drafts, targetsKey, { prefix }).patch;

  expect(patchOver("a,b", "t3")).toEqual({ prefix: "feat/" });
  expect(patchOver("a,b", null)).toEqual({ prefix: "feat/" });
  expect(patchOver("a,b", "feat/")).toEqual({});
  expect(patchOver("a,b", "someone-else")).toEqual({});
  expect(patchOver("a", "t3")).toEqual({});
});

it("keeps text typed while saves run, whether they fail or not, and forgets a saved text", () => {
  type Drafts = Parameters<typeof withSettingsTextDraft<"prefix">>[0];
  const type = (drafts: Drafts, text: string, over: string) =>
    withSettingsTextDraft(drafts, "a", "prefix", { text, over });
  const patchOver = (drafts: Drafts, prefix: string) =>
    readSettingsTextDrafts(drafts, "a", { prefix }).patch;

  // The field shows each value on its way, so the next edit replaces that one.
  const first = type(null, "feat/", "t3");
  const second = type(first, "fix/", "feat/");
  const third = type(second, "chore/", "fix/");
  expect(patchOver(third, "t3")).toEqual({ prefix: "chore/" });
  // A save the server has not reported yet still shows the old value; its late report is ours.
  const late = type(withSentTexts(type(null, "feat/", "t3"), { prefix: "feat/" }), "fix/", "t3");
  expect(patchOver(late, "feat/")).toEqual({ prefix: "fix/" });
});

it("only clears the edit confirmed by its own selection, even after a reset or a later save", () => {
  let state: SettingsTextDraftsByTarget<"prefix"> = new Map();
  const editor = (target: string, prefix = "t3") => settingsTextEditor(state, target, { prefix });

  state = editor("a").edit("prefix", "feat/")(state);
  const first = editor("a").save()!;
  state = first.start(state);
  state = editor("a").edit("prefix", "fix/")(state);
  expect(editor("a", "feat/").patch).toEqual({ prefix: "fix/" });
  const second = editor("a").save()!;
  state = second.start(state);
  state = editor("b").edit("prefix", "fix/")(state);
  const other = editor("b").save()!;
  state = other.start(state);
  state = second.finish(state);
  state = first.finish(state);
  expect(editor("a").typed("prefix")).toBe("fix/");
  state = editor("b", "fix/").reconciled;
  expect(editor("a").patch).toEqual({ prefix: "fix/" });

  state = editor("b").discard(state);
  state = other.finish(state);
  expect(editor("b").patch).toEqual({});
  expect(editor("a").typed("prefix")).toBe("fix/");
  state = editor("a", "fix/").reconciled;
  // Another device reverting the value must not bring back the saved text.
  expect(editor("a").patch).toEqual({});
});

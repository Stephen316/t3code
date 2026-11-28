import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react";
import { LayoutGridIcon, SquareIcon } from "lucide-react";

import { useChatGridStore } from "../../chatGridStore";
import { shortcutLabelForCommand } from "../../keybindings";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Toggle } from "../ui/toggle";

export function ChatGridToggle() {
  const gt = useGT();
  const enabled = useChatGridStore((store) => store.enabled);
  const toggle = useChatGridStore((store) => store.toggle);
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const shortcut = shortcutLabelForCommand(keybindings, "chatGrid.toggle");
  return (
    <SharedTooltipTrigger
      render={<span className="flex shrink-0" />}
      label={
        enabled
          ? shortcut
            ? gt("2x2 chat grid: click for a single chat ({shortcut})", { shortcut })
            : gt("2x2 chat grid: click for a single chat")
          : shortcut
            ? gt("Single chat: click for a 2x2 grid ({shortcut})", { shortcut })
            : gt("Single chat: click for a 2x2 grid")
      }
      side="bottom"
    >
      <Toggle
        className="shrink-0 [-webkit-app-region:no-drag]"
        pressed={enabled}
        onPressedChange={toggle}
        aria-label={enabled ? gt("Switch to a single chat") : gt("Switch to a 2x2 chat grid")}
        variant="ghost"
        size="sm"
      >
        {enabled ? <LayoutGridIcon className="size-4" /> : <SquareIcon className="size-4" />}
      </Toggle>
    </SharedTooltipTrigger>
  );
}

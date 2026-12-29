import { T, useGT } from "gt-react";
import { CloudIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const productName = "Codex Cloud";

export function CodexCloudLauncher({ onLaunch }: { onLaunch: (command: string) => void }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [environment, setEnvironment] = useState("");
  const id = environment.trim();
  const valid = !id || /^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/.test(id);
  const launch = (resume: boolean) => {
    if (!resume && !valid) return;
    setOpen(false);
    onLaunch(resume ? "codex resume --cloud" : id ? `codex --cloud --env ${id}` : "codex --cloud");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <SharedTooltipTrigger
        render={<span className="flex shrink-0" />}
        label={productName}
        side="bottom"
      >
        <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label={productName} />}>
          <CloudIcon className="size-4" />
        </PopoverTrigger>
      </SharedTooltipTrigger>
      <PopoverPopup width="md" align="end" finalFocus={false}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            launch(false);
          }}
        >
          <PopoverTitle>{productName}</PopoverTitle>
          <p className="text-xs text-muted-foreground">
            <T>
              Opens Codex in a new terminal. Cloud sessions use their own files and won’t include
              local edits.
            </T>
          </p>
          <label className="flex flex-col gap-1 text-xs">
            <T>Environment ID for a new session</T>
            <Input
              size="sm"
              placeholder={gt`Default environment`}
              value={environment}
              onValueChange={setEnvironment}
              aria-invalid={!valid}
            />
          </label>
          {!valid && (
            <p role="alert" className="text-xs text-destructive">
              <T>Enter an environment ID without spaces or shell characters.</T>
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => launch(true)}>
              <T>Resume session</T>
            </Button>
            <Button type="submit" size="sm" disabled={!valid}>
              <T>New session</T>
            </Button>
          </div>
        </form>
      </PopoverPopup>
    </Popover>
  );
}

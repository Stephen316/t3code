import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import type { EnvironmentOption } from "../BranchToolbar.logic";
import { useEnvironments } from "../../state/environments";
import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { ComposerControl } from "./ComposerControl";
import { Menu, MenuTrigger, MenuPopup, MenuItem } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export function ComposerDevicePicker(props: {
  readonly environmentId: EnvironmentId;
  readonly environments: ReadonlyArray<EnvironmentOption>;
  readonly onSelect: (environmentId: EnvironmentId) => void;
}) {
  const gt = useGT();
  const { environments } = useEnvironments();
  const active = props.environments.find(
    (environment) => environment.environmentId === props.environmentId,
  );
  return (
    <Menu>
      <SharedTooltipTrigger
        label={gt("Device: {device}", { device: active?.label ?? gt("Device") })}
        render={
          <MenuTrigger render={<ComposerControl size="xs" aria-label={gt("Choose device")} />} />
        }
      >
        <EnvironmentMachineIcon kind={active?.machine ?? "desktop"} className="size-3.5" />
      </SharedTooltipTrigger>
      <MenuPopup>
        {props.environments.map((environment) => (
          <MenuItem
            key={environment.environmentId}
            onClick={() => props.onSelect(environment.environmentId)}
          >
            <EnvironmentMachineIcon kind={environment.machine} className="size-3.5" />
            <span>{environment.label}</span>
            <span className="ml-auto text-xs text-muted-foreground">
              {environments.find(
                (candidate) => candidate.environmentId === environment.environmentId,
              )?.connection.phase === "connected"
                ? gt("Online")
                : gt("Offline")}
            </span>
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import type { EnvironmentOption } from "../BranchToolbar.logic";
import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { ComposerControl } from "./ComposerControl";
import { Menu, MenuTrigger, MenuPopup, MenuItem } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export function DeviceConnectionStatus({
  environment,
}: {
  readonly environment: EnvironmentOption;
}) {
  const gt = useGT();
  if (environment.connected === undefined) return null;
  return (
    <span className="ml-auto shrink-0 text-xs text-muted-foreground">
      {environment.connected ? gt`Online` : gt`Offline`}
    </span>
  );
}

// A single-machine draft has no Run on menu, but still needs a way to wake that device.
export function ComposerDevicePicker(props: {
  readonly environmentId: EnvironmentId;
  readonly environments: ReadonlyArray<EnvironmentOption>;
  readonly onSelect: (environmentId: EnvironmentId) => void;
}) {
  const gt = useGT();
  const active = props.environments.find(
    (environment) => environment.environmentId === props.environmentId,
  );
  return (
    <Menu>
      <SharedTooltipTrigger
        label={gt`Device: ${{ device: active?.label ?? gt`Device` }}`}
        render={
          <MenuTrigger render={<ComposerControl size="xs" aria-label={gt`Choose device`} />} />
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
            <DeviceConnectionStatus environment={environment} />
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

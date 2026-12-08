import { Badge, type BadgeProps } from "@mantine/core";
import { IconAlertTriangle, IconBell, IconCircleCheck, IconClockExclamation, IconWalk } from "@tabler/icons-react";
import type { PickupStatus, QueueStatus } from "../types";

// Status is never shown by color alone: every state has a color, an icon AND a word.
export const STATUS = {
  called: { label: "Called", color: "#F5B700", Icon: IconBell },
  walking: { label: "Walking", color: "#38BDF8", Icon: IconWalk },
  picked_up: { label: "Picked up", color: "#22C55E", Icon: IconCircleCheck },
} as const;

export const CHANGED_COLOR = "#E879F9";

export function StatusBadge({ status, ...rest }: { status: QueueStatus } & BadgeProps) {
  const s = STATUS[status];
  return (
    <Badge color={s.color} autoContrast leftSection={<s.Icon size="1em" aria-hidden />} {...rest}>
      {s.label}
    </Badge>
  );
}

export function PickupBadge({ status, ...rest }: { status: PickupStatus } & BadgeProps) {
  if (status === "picked_up") return <StatusBadge status="picked_up" {...rest} />;
  if (status === "not_picked_up") {
    return <Badge color="red" leftSection={<IconClockExclamation size="1em" aria-hidden />} {...rest}>Not picked up</Badge>;
  }
  return <Badge color="gray" variant="light" {...rest}>Waiting</Badge>;
}

export function ChangedBadge(props: BadgeProps) {
  return (
    <Badge color={CHANGED_COLOR} autoContrast leftSection={<IconAlertTriangle size="1em" aria-hidden />} {...props}>
      Changed today
    </Badge>
  );
}

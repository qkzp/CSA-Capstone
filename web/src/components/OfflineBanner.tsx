import { Alert } from "@mantine/core";
import { IconWifiOff } from "@tabler/icons-react";
import { useNetwork } from "@mantine/hooks";

/** Shown on every screen while the device has no connection. */
export function OfflineBanner() {
  const { online } = useNetwork();
  if (online) return null;
  return (
    <Alert
      role="status"
      aria-live="polite"
      color="orange"
      variant="filled"
      radius={0}
      icon={<IconWifiOff aria-hidden />}
      title="Offline"
    >
      No connection. Your changes are saved on this device and will sync when you're back online.
    </Alert>
  );
}

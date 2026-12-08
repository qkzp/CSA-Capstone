import { Alert } from "@mantine/core";
import { IconCalendarOff, IconLock } from "@tabler/icons-react";
import { useData } from "../data/DataProvider";

/** Explains why dismissal actions are unavailable (no plan yet, or day closed). */
export function DayStatusNotice() {
  const { day } = useData();
  if (day === null) {
    return (
      <Alert color="yellow" icon={<IconCalendarOff aria-hidden />} title="Today's dismissal plan isn't set up">
        It's created automatically at 6:00 AM on school days. An admin can set it up now from Admin › Today.
      </Alert>
    );
  }
  if (day?.status === "closed") {
    return (
      <Alert color="gray" icon={<IconLock aria-hidden />} title="Dismissal is closed for today">
        Scans and handoffs are turned off after the 4:00 PM close-out.
      </Alert>
    );
  }
  return null;
}

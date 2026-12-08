import { Button, Tabs } from "@mantine/core";
import { IconPrinter } from "@tabler/icons-react";
import { go, href } from "../../lib/router";
import { Frame } from "../../components/Frame";
import { AdminToday } from "./AdminToday";
import { AdminRoster } from "./AdminRoster";
import { AdminImport } from "./AdminImport";
import { AdminStaff } from "./AdminStaff";
import { AdminLogs } from "./AdminLogs";

const TABS = ["today", "roster", "import", "staff", "logs"] as const;

export function Admin({ tab }: { tab?: string }) {
  const current = TABS.includes(tab as (typeof TABS)[number]) ? tab! : "today";
  return (
    <Frame title="Admin" wide>
      <Tabs value={current} onChange={(v) => v && go("admin", v)} keepMounted={false}>
        <Tabs.List mb="md">
          <Tabs.Tab value="today">Today</Tabs.Tab>
          <Tabs.Tab value="roster">Roster & photos</Tabs.Tab>
          <Tabs.Tab value="import">Import CSV</Tabs.Tab>
          <Tabs.Tab value="staff">Staff</Tabs.Tab>
          <Tabs.Tab value="logs">Logs</Tabs.Tab>
          <Button component="a" href={href("tags")} variant="subtle" leftSection={<IconPrinter size={16} aria-hidden />} ml="auto">Print car tags</Button>
        </Tabs.List>
        <Tabs.Panel value="today"><AdminToday /></Tabs.Panel>
        <Tabs.Panel value="roster"><AdminRoster /></Tabs.Panel>
        <Tabs.Panel value="import"><AdminImport /></Tabs.Panel>
        <Tabs.Panel value="staff"><AdminStaff /></Tabs.Panel>
        <Tabs.Panel value="logs"><AdminLogs /></Tabs.Panel>
      </Tabs>
    </Frame>
  );
}

export default Admin;

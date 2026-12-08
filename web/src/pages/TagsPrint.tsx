import { useEffect, useState } from "react";
import { Box, Button, Group, Stack, Text, TextInput } from "@mantine/core";
import { IconPrinter } from "@tabler/icons-react";
import QRCode from "qrcode";
import { useData } from "../data/DataProvider";
import { href } from "../lib/router";
import type { Family } from "../types";
import classes from "./TagsPrint.module.css";

// Car tags hang in a windshield, visible to anyone in the parking lot, so they
// carry NO names: only the car number (for manual entry when the QR is wet or
// sun-washed) and a QR of the random tag code.

function Tag({ family }: { family: Family }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    QRCode.toString(family.tagCode, { type: "svg", errorCorrectionLevel: "Q", margin: 1 }).then(setSvg).catch(() => setSvg(""));
  }, [family.tagCode]);
  return (
    <div className={classes.tag}>
      <div className={classes.qr} role="img" aria-label={`QR code for car ${family.carNumber}`} dangerouslySetInnerHTML={{ __html: svg }} />
      <div className={classes.side}>
        <div className={classes.number}>{family.carNumber}</div>
        <div className={classes.caption}>MOT car line</div>
        <div className={classes.small}>Hang on the mirror at pickup</div>
      </div>
    </div>
  );
}

export function TagsPrint({ only }: { only?: string }) {
  const { families } = useData();
  const [filter, setFilter] = useState(only ?? "");
  const wanted = new Set(filter.split(/[\s,]+/).map(Number).filter((n) => n > 0));
  const list = [...families.values()].filter((f) => wanted.size === 0 || wanted.has(f.carNumber)).sort((a, b) => a.carNumber - b.carNumber);

  return (
    <Box p="md">
      <Stack className={classes.noPrint} mb="md" maw={640}>
        <Group justify="space-between">
          <Text component="h1" fw={700} fz="xl" m={0}>Car tags ({list.length})</Text>
          <Group>
            <Button component="a" href={href("admin")} variant="default">Back to admin</Button>
            <Button leftSection={<IconPrinter size={18} aria-hidden />} onClick={() => window.print()} disabled={!list.length}>Print</Button>
          </Group>
        </Group>
        <TextInput label="Only these car numbers (optional)" placeholder="e.g. 4, 17, 42" value={filter} onChange={(e) => setFilter(e.currentTarget.value)} />
        <Text size="sm" c="dimmed">Two tags per row on letter paper. Laminate them so the QR survives rain.</Text>
      </Stack>
      <div className={classes.sheet}>
        {list.map((f) => <Tag key={f.id} family={f} />)}
      </div>
    </Box>
  );
}

export default TagsPrint;

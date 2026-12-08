import { Button, SimpleGrid, Text, UnstyledButton, VisuallyHidden } from "@mantine/core";
import { IconBackspace } from "@tabler/icons-react";
import { useEffect } from "react";

/**
 * Number pad with 72px keys: usable with gloves, wet hands, or in bright sun,
 * where the phone's own tiny keyboard is not. Physical keyboards work too.
 */
export function Keypad({ value, onChange, onSubmit, submitLabel = "Look up" }: {
  value: string; onChange: (v: string) => void; onSubmit: () => void; submitLabel?: string;
}) {
  const press = (k: string) => onChange((value + k).slice(0, 3));
  const back = () => onChange(value.slice(0, -1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Let focused controls handle their own keys: otherwise Enter on the focused
      // "Call car" button would fire both the click and this handler (double submit).
      const t = e.target as HTMLElement | null;
      if (t && t.closest("input, textarea, select, button, a, [role=button], [role=option]")) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") back();
      else if (e.key === "Enter" && value) onSubmit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const key = (k: string) => (
    <UnstyledButton
      key={k}
      onClick={() => press(k)}
      h={72}
      style={{ borderRadius: 12, border: "2px solid var(--mantine-color-default-border)", textAlign: "center" }}
      aria-label={k}
    >
      <Text fz={32} fw={700}>{k}</Text>
    </UnstyledButton>
  );

  return (
    <div>
      <Text fz={56} fw={800} ta="center" mih={72} aria-live="polite" style={{ fontVariantNumeric: "tabular-nums" }}>
        {value || <Text span c="dimmed" fz={28} fw={500}>Car number</Text>}
      </Text>
      <SimpleGrid cols={3} spacing="sm">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(key)}
        <UnstyledButton onClick={back} h={72} style={{ borderRadius: 12, border: "2px solid var(--mantine-color-default-border)", display: "grid", placeItems: "center" }}>
          <IconBackspace size={32} aria-hidden />
          <VisuallyHidden>Delete</VisuallyHidden>
        </UnstyledButton>
        {key("0")}
        <Button h={72} fz={22} onClick={onSubmit} disabled={!value}>{submitLabel}</Button>
      </SimpleGrid>
    </div>
  );
}

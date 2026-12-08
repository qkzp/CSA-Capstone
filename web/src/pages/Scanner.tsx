import { useEffect, useId, useRef, useState } from "react";
import { Alert, Button, Group, SegmentedControl, Stack, Text, ThemeIcon } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconAlertTriangle, IconCamera, IconCheck, IconKeyboard, IconX } from "@tabler/icons-react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { useData } from "../data/DataProvider";
import { errorMessage, isPermissionDenied, queueCar, queuedElsewhere } from "../data/actions";
import { signal, unlockAudio } from "../lib/feedback";
import { parseCarNumber } from "../lib/carline";
import { go } from "../lib/router";
import { clockTime } from "../lib/time";
import { useWakeLock } from "../lib/wakeLock";
import { Frame } from "../components/Frame";
import { Keypad } from "../components/Keypad";
import { FamilyPanel } from "../components/FamilyPanel";
import { DayStatusNotice } from "../components/DayStatus";
import type { Family } from "../types";

type Result =
  | { kind: "ok"; family: Family; offline: boolean }
  | { kind: "already"; family: Family; at: string }
  | { kind: "error"; title: string; detail: string };

/** Camera QR reader. Re-reads of the same code within 5 s are ignored. */
function Camera({ onCode, onFail }: { onCode: (text: string) => void; onFail: (msg: string) => void }) {
  const id = "qr-" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const cb = useRef({ onCode, onFail });
  cb.current = { onCode, onFail };

  useEffect(() => {
    const qr = new Html5Qrcode(id, { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
    let last = { text: "", at: 0 };
    const started = qr.start(
      { facingMode: "environment" },
      { fps: 12, qrbox: (w, h) => { const s = Math.floor(Math.min(w, h) * 0.75); return { width: s, height: s }; } },
      (text) => {
        const now = Date.now();
        if (text === last.text && now - last.at < 5000) return;
        last = { text, at: now };
        cb.current.onCode(text);
      },
      () => undefined, // "no code in this frame": not an error
    );
    started.catch((e) => cb.current.onFail(String(e)));
    return () => {
      started.then(() => qr.stop()).then(() => qr.clear()).catch(() => undefined);
    };
  }, [id]);

  return <div id={id} role="region" aria-label="Camera viewfinder" style={{ width: "100%", borderRadius: 12, overflow: "hidden" }} />;
}

export function Scanner() {
  const data = useData();
  const [input, setInput] = useState<"camera" | "keypad">("camera");
  const [number, setNumber] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  useWakeLock();

  const fail = (title: string, detail: string) => {
    signal("error");
    setResult({ kind: "error", title, detail });
  };

  function callCar(family: Family, source: "qr" | "manual") {
    if (data.day === null) return fail("Today isn't set up", "Ask an admin to set up today's plan.");
    if (data.day?.status === "closed") return fail("Dismissal is closed", "Scanning is off after the 4:00 PM close-out.");

    const r = queueCar(data.date, family.id, family.carNumber, source, data.queueByFamily.get(family.id));
    if (r.kind === "already") {
      signal("already");
      setResult({ kind: "already", family, at: clockTime(r.entry.scannedAt?.toDate()) });
      return;
    }
    signal("success");
    setResult({ kind: "ok", family, offline: !navigator.onLine });
    notifications.show({ color: "green", icon: <IconCheck aria-hidden />, message: `Car ${family.carNumber} scanned` });
    r.write.catch(async (e) => {
      if (isPermissionDenied(e) && (await queuedElsewhere(data.date, family.id))) {
        notifications.show({ color: "yellow", message: `Car ${family.carNumber} was already called by another scanner.` });
        return;
      }
      signal("error");
      notifications.show({ color: "red", autoClose: false, title: `Car ${family.carNumber} was NOT added`, message: errorMessage(e) });
    });
  }

  function onQr(text: string) {
    const family = data.familyByTag.get(text.trim());
    if (family) return callCar(family, "qr");
    fail("Tag not recognized", "This QR code isn't a current MOT car tag. Type the car number instead.");
  }

  function onNumber() {
    const n = parseCarNumber(number);
    const family = n === null ? undefined : data.familyByCar.get(n);
    setNumber("");
    if (!family) return fail(`No car ${number}`, "Check the number on the tag and try again.");
    callCar(family, "manual");
  }

  const banner = result && (
    <Alert
      variant="filled"
      color={result.kind === "ok" ? "green" : result.kind === "already" ? "yellow" : "red"}
      icon={
        <ThemeIcon size={48} radius="xl" color="white" variant="white" c={result.kind === "ok" ? "green" : result.kind === "already" ? "yellow.8" : "red"}>
          {result.kind === "ok" ? <IconCheck size={36} /> : result.kind === "already" ? <IconAlertTriangle size={36} /> : <IconX size={36} />}
        </ThemeIcon>
      }
      role="alert"
      styles={{ title: { fontSize: 28 }, message: { fontSize: 18 } }}
      title={
        result.kind === "ok" ? `Car ${result.family.carNumber} called` :
        result.kind === "already" ? `Car ${result.family.carNumber} already called` : result.title
      }
    >
      {result.kind === "ok" && (result.offline ? "No signal: saved on this phone, will sync." : "The gym has been told.")}
      {result.kind === "already" && `Called at ${result.at}. Nothing more to do.`}
      {result.kind === "error" && result.detail}
    </Alert>
  );

  return (
    <Frame title="Scanner">
      <Stack onPointerDown={unlockAudio}>
        <DayStatusNotice />
        {banner}
        {result && result.kind !== "error" && (
          <>
            <FamilyPanel family={result.family} />
            <Button size="xl" h={72} onClick={() => go("handoff", result.family.id)}>Check kids at the car</Button>
          </>
        )}

        <SegmentedControl
          fullWidth
          size="lg"
          value={input}
          onChange={(v) => setInput(v as "camera" | "keypad")}
          data={[
            { value: "camera", label: <Group gap={6} justify="center"><IconCamera aria-hidden />Scan tag</Group> },
            { value: "keypad", label: <Group gap={6} justify="center"><IconKeyboard aria-hidden />Type number</Group> },
          ]}
        />

        {input === "camera" && !cameraError && (
          <>
            <Camera onCode={onQr} onFail={(m) => { setCameraError(m); setInput("keypad"); }} />
            <Text c="dimmed" ta="center">Point at the tag in the windshield.</Text>
          </>
        )}
        {input === "camera" && cameraError && (
          <Alert color="orange" title="Camera unavailable">
            Allow camera access for this site in your browser settings, or type the car number.
          </Alert>
        )}
        {input === "keypad" && <Keypad value={number} onChange={setNumber} onSubmit={onNumber} submitLabel="Call car" />}

        {!data.rosterReady && <Text c="dimmed">Loading families…</Text>}
      </Stack>
    </Frame>
  );
}

export default Scanner;

import { useState } from "react";
import { Alert, Stack } from "@mantine/core";
import { useData } from "../data/DataProvider";
import { parseCarNumber } from "../lib/carline";
import { Frame } from "../components/Frame";
import { Keypad } from "../components/Keypad";
import { FamilyPanel } from "../components/FamilyPanel";

/** Read-only: type a car number, see every child in that car today. */
export function Lookup() {
  const { familyByCar } = useData();
  const [value, setValue] = useState("");
  const [shown, setShown] = useState<number | null>(null);
  const [miss, setMiss] = useState<string | null>(null);

  const submit = () => {
    const n = parseCarNumber(value);
    setValue("");
    if (n !== null && familyByCar.has(n)) { setShown(n); setMiss(null); }
    else { setShown(null); setMiss(value); }
  };
  const family = shown !== null ? familyByCar.get(shown) : undefined;

  return (
    <Frame title="Number lookup">
      <Stack>
        {miss !== null && <Alert color="red" title={`No car ${miss}`}>Check the number and try again.</Alert>}
        {family && <FamilyPanel family={family} />}
        <Keypad value={value} onChange={setValue} onSubmit={submit} />
      </Stack>
    </Frame>
  );
}

export default Lookup;

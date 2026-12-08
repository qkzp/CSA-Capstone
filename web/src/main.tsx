import "@fontsource-variable/inter";
import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MantineProvider, createTheme, type CSSVariablesResolver, type MantineColorsTuple } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { ModalsProvider } from "@mantine/modals";
import { AuthProvider } from "./auth/AuthProvider";
import { useRoute } from "./lib/router";
import App from "./App";

// School navy, built around the gym display background (#12233A).
const mot: MantineColorsTuple = ["#edf2fa", "#d8e1ef", "#adc1e0", "#7f9fd1", "#5982c4", "#416fbc", "#3465b9", "#2655a3", "#1d4b92", "#0e3f82"];

const theme = createTheme({
  fontFamily: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  headings: { fontFamily: "'Inter Variable', Inter, system-ui, sans-serif", fontWeight: "750" },
  colors: { mot },
  primaryColor: "mot",
  // Shade 7 keeps white button text at 7.2:1 in both light and dark mode.
  primaryShade: 7,
  defaultRadius: "md",
  autoContrast: true,
  // Visible keyboard focus everywhere, not only after a keyboard event.
  focusRing: "always",
});

// Mantine's default "dimmed" gray fails WCAG AA contrast (3.3:1 light, 4.0:1 dark).
const resolver: CSSVariablesResolver = () => ({
  variables: {},
  light: { "--mantine-color-dimmed": "#5C636A" }, // 6.1:1 on white
  dark: { "--mantine-color-dimmed": "#A9ADB3" },  // 6.9:1 on Mantine's dark background
});

function Root() {
  const route = useRoute();
  // The gym TV display is always dark; everything else follows the device setting.
  return (
    <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme="auto" forceColorScheme={route[0] === "display" ? "dark" : undefined}>
      <ModalsProvider>
        <Notifications position="top-center" zIndex={1000} />
        <AuthProvider>
          <App route={route} />
        </AuthProvider>
      </ModalsProvider>
    </MantineProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);

import { useEffect, useState } from "react";

// A tiny hash router: about 10 screens don't justify a routing library.
// Hash URLs ("#/scan") also work offline from the PWA cache with no server rewrites.

function read(): string[] {
  return window.location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
}

export function useRoute(): string[] {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export const href = (...parts: (string | number)[]) => "#/" + parts.map((p) => encodeURIComponent(String(p))).join("/");
export const go = (...parts: (string | number)[]) => { window.location.hash = href(...parts); };

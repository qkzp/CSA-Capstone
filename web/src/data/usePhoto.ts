import { useEffect, useState } from "react";
import { getBlob, ref } from "firebase/storage";
import { storage } from "../firebase";

// Photos are fetched with getBlob(), which goes through the Storage security
// rules on every request; we never create public download URLs. Blobs are kept
// in memory for the session so a photo loads once per device.
const cache = new Map<string, Promise<string>>();

export function usePhoto(path: string | undefined): { url: string | null; failed: boolean } {
  const [state, setState] = useState<{ url: string | null; failed: boolean }>({ url: null, failed: false });
  useEffect(() => {
    if (!path) { setState({ url: null, failed: false }); return; }
    let live = true;
    let p = cache.get(path);
    if (!p) {
      p = getBlob(ref(storage, path)).then((b) => URL.createObjectURL(b));
      cache.set(path, p);
      p.catch(() => cache.delete(path)); // retry next time (e.g. after coming back online)
    }
    p.then((url) => live && setState({ url, failed: false }), () => live && setState({ url: null, failed: true }));
    return () => { live = false; };
  }, [path]);
  return state;
}

export function forgetPhoto(path: string) {
  cache.delete(path);
}

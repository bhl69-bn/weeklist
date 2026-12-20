import { useEffect, useState } from "react";

/**
 * Tracks a CSS media query in React. Used where the desktop board layout has
 * to change behaviour, not just styling: all seven day panels stay interactive
 * at once, so the accordion's `inert`/button semantics must be dropped.
 */
export function useMediaQuery(query) {
  const read = () =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(query).matches
      : false;

  const [matches, setMatches] = useState(read);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);

    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);

  return matches;
}

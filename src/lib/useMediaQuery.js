import { useEffect, useState } from "react";

/**
 * Tracks a CSS media query in React. Used where the layout has to change
 * behaviour, not just styling: wide windows swap the accordion for the
 * calm workspace, so the accordion's `inert`/button semantics are dropped.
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
    // Some embedded windows update innerWidth before the media event fires;
    // listening to resize keeps the React swap in step with the CSS breakpoint.
    window.addEventListener("resize", update);
    return () => {
      media.removeEventListener("change", update);
      window.removeEventListener("resize", update);
    };
  }, [query]);

  return matches;
}

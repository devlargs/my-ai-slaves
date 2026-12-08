import { useEffect, useState } from "react";
import type { Route } from "@/components/app-shell/app-shell.types";
import { routeFromHash } from "@/components/app-shell/app-shell.utils";

function readRoute(): Route {
  return routeFromHash(location.hash);
}

/** The page the location hash names, kept in step as it changes. */
export function useRoute(): Route {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return route;
}

import { useEffect, useState } from "react";

export type Route =
  | { name: "library" }
  | { name: "browse" }
  | { name: "settings" }
  | { name: "editor"; id: string };

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#\/?/, "").replace(/\/+$/, "");
  const [head, ...rest] = path.split("/");

  switch (head) {
    case "browse":
      return { name: "browse" };
    case "settings":
      return { name: "settings" };
    case "editor": {
      const id = rest.join("/");
      return id ? { name: "editor", id: decodeURIComponent(id) } : { name: "library" };
    }
    default:
      return { name: "library" };
  }
}

export function routePath(route: Route): string {
  switch (route.name) {
    case "browse":
      return "#/browse";
    case "settings":
      return "#/settings";
    case "editor":
      return `#/editor/${encodeURIComponent(route.id)}`;
    default:
      return "#/library";
  }
}

export function navigate(route: Route): void {
  window.location.hash = routePath(route);
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() =>
    parseHash(window.location.hash),
  );

  useEffect(() => {
    const onHashChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", onHashChange);
    if (!window.location.hash) window.location.hash = "#/library";
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  return route;
}

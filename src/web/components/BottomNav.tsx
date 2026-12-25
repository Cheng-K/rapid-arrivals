import type { IconType } from "react-icons";
import { FaHouse, FaMap, FaTicket } from "react-icons/fa6";
import type { Route } from "../types.ts";

type NavTab = "home" | "lines" | "fare";

const TABS: { tab: NavTab; label: string; href: string; icon: IconType }[] = [
  { tab: "home", label: "Home", href: "#/", icon: FaHouse },
  { tab: "lines", label: "Lines", href: "#/lines", icon: FaMap },
  { tab: "fare", label: "Fare", href: "#/fare", icon: FaTicket },
];

function activeTab(route: Route): NavTab | null {
  switch (route.name) {
    case "home":
    case "stop":
      return "home";
    case "lines":
    case "line":
      return "lines";
    case "fare":
      return "fare";
    default:
      return null;
  }
}

export function BottomNav({ route }: { route: Route }) {
  const active = activeTab(route);

  return (
    <nav className="bottom-nav" aria-label="Primary">
      {TABS.map(({ tab, label, href, icon: Icon }) => (
        <a
          key={tab}
          className="bottom-nav-link"
          href={href}
          aria-current={active === tab ? "page" : undefined}
        >
          <Icon size={20} aria-hidden="true" focusable="false" />
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}

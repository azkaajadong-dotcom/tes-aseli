import {
  FileText,
  FolderKanban,
  LayoutDashboard,
  Network,
  Scale,
  Shuffle,
  Telescope,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

export interface MainNavItem {
  /** English label — used as the fallback; the visible label comes from MetaLabels.nav[key]. */
  label: string;
  /** Key in messages.*.MetaLabels.nav */
  key: "dashboard" | "projects" | "studio" | "discover" | "lineage" | "evaluation" | "community" | "blueprint";
  icon: LucideIcon;
  /** Fallback route (module launcher) when no project is active. */
  href: string;
  /** Workspace segment this item opens for the active project. */
  segment?: string;
  match: (pathname: string) => boolean;
}

const inProject = (pathname: string, ...segments: string[]) => {
  const m = pathname.match(/^\/projects\/[^/]+(?:\/([^/?#]+))?/);
  if (!m || m[0] === "/projects/new") return false;
  return segments.includes(m[1] ?? "");
};

export const MAIN_NAV: MainNavItem[] = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard, href: "/dashboard", match: (p) => p === "/dashboard" },
  {
    key: "projects",
    label: "My Projects",
    icon: FolderKanban,
    href: "/projects",
    match: (p) => p === "/projects" || p === "/projects/new" || inProject(p, "", "idea", "team"),
  },
  { key: "studio", label: "Innovation Studio", icon: Shuffle, href: "/studio", segment: "studio", match: (p) => p === "/studio" || inProject(p, "studio") },
  {
    key: "discover",
    label: "Reference Discovery",
    icon: Telescope,
    href: "/discover",
    segment: "references",
    match: (p) => p === "/discover" || inProject(p, "references"),
  },
  { key: "lineage", label: "Creative Lineage", icon: Network, href: "/lineage", segment: "lineage", match: (p) => p === "/lineage" || inProject(p, "lineage") },
  {
    key: "evaluation",
    label: "Evaluation",
    icon: Scale,
    href: "/evaluation",
    segment: "evaluation",
    match: (p) => p === "/evaluation" || inProject(p, "evaluation", "testing"),
  },
  { key: "community", label: "Community", icon: UsersRound, href: "/community", match: (p) => p.startsWith("/community") },
  {
    key: "blueprint",
    label: "Innovation Blueprint",
    icon: FileText,
    href: "/blueprint",
    segment: "blueprint",
    match: (p) => p === "/blueprint" || inProject(p, "blueprint"),
  },
];

/** Resolve a nav item to the active project's module when one exists. */
export function navHref(item: MainNavItem, activeProjectId: string | undefined) {
  if (item.segment && activeProjectId) return `/projects/${activeProjectId}/${item.segment}`;
  return item.href;
}

import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useParams, useRouter, useRouterState } from "@tanstack/react-router";
import { ArrowLeft, CircleUserRound, KeyRound, SlidersHorizontal, UserCog, Users } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { workspaceQuery } from "@/lib/queries";

export type SettingsPath =
  | "/w/$workspaceId/settings"
  | "/w/$workspaceId/members"
  | "/w/$workspaceId/profile"
  | "/w/$workspaceId/account"
  | "/w/$workspaceId/api-tokens";

export interface SettingsPage {
  to: SettingsPath;
  label: string;
  /** A fuller name where the page is shown without its section (phone tabs). */
  tabLabel?: string;
  icon: ReactNode;
  section: "workspace" | "account";
}

/**
 * Every page of the settings area. The workspace's own pages are owner-only
 * (U01, W03); the account pages are the user's and apply in every workspace.
 */
export const SETTINGS_PAGES: SettingsPage[] = [
  { to: "/w/$workspaceId/settings", label: "General", tabLabel: "Workspace", icon: <SlidersHorizontal size={16} aria-hidden />, section: "workspace" },
  { to: "/w/$workspaceId/members", label: "Members", icon: <Users size={16} aria-hidden />, section: "workspace" },
  { to: "/w/$workspaceId/profile", label: "Profile", icon: <CircleUserRound size={16} aria-hidden />, section: "account" },
  { to: "/w/$workspaceId/account", label: "Account", icon: <UserCog size={16} aria-hidden />, section: "account" },
  { to: "/w/$workspaceId/api-tokens", label: "API tokens", icon: <KeyRound size={16} aria-hidden />, section: "account" },
];

/** The settings pages this user can open in the current workspace. */
export function useSettingsPages() {
  const { workspaceId } = useParams({ from: "/_app/w/$workspaceId" });
  const { data: workspace } = useSuspenseQuery(workspaceQuery(workspaceId));
  const isOwner = workspace.role === "WORKSPACE_OWNER";
  return SETTINGS_PAGES.filter((p) => isOwner || p.section === "account");
}

/** True on any page of the settings area (the `_settings` layout route). */
export const useInSettings = () =>
  useRouterState({ select: (s) => s.matches.some((m) => m.routeId.includes("/_settings")) });

/**
 * "Back to app": the page the user left for settings, or the workspace's
 * start page when settings were opened directly. A real link, so it can be
 * opened in a new tab.
 */
export function BackToApp({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <a
      href={router.history.createHref(href)}
      onClick={(event: MouseEvent) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        router.history.push(href);
      }}
      className={className}
    >
      {children}
    </a>
  );
}

const navItem =
  "flex h-[34px] items-center gap-2.5 rounded-[7px] px-2.5 text-left text-base font-normal text-ink-2 no-underline transition-colors hover:bg-hover hover:text-ink-2 data-[status=active]:bg-accent-soft data-[status=active]:font-semibold data-[status=active]:text-ink";

/** Replaces the app sidebar while a settings page is open (desktop). */
export function SettingsSidebar({ backHref, animate = false }: { backHref: string; animate?: boolean }) {
  const { workspaceId } = useParams({ from: "/_app/w/$workspaceId" });
  const pages = useSettingsPages();
  const sections = [
    { id: "workspace", title: "Workspace", pages: pages.filter((p) => p.section === "workspace") },
    { id: "account", title: "Account", pages: pages.filter((p) => p.section === "account") },
  ].filter((s) => s.pages.length > 0);

  return (
    <nav
      aria-label="Settings"
      className={cn(
        "sticky top-0 box-border flex h-svh w-[248px] shrink-0 flex-col gap-4 self-start overflow-x-hidden overflow-y-auto border-r border-line bg-sidebar px-3 py-3.5",
        // The column stays put; its contents slide in.
        animate && "motion-safe:*:animate-slide-from-right",
      )}
    >
      <BackToApp
        href={backHref}
        className="flex min-h-11 items-center gap-2 rounded-md px-2 text-sm font-medium text-ink-2 no-underline hover:bg-hover"
      >
        <ArrowLeft size={16} aria-hidden />
        Back to app
      </BackToApp>
      <h2 className="m-0 px-2.5 text-lg font-semibold text-ink">Settings</h2>
      {sections.map((section) => (
        <div key={section.id} className="flex flex-col gap-0.5">
          <span className="truncate px-2.5 pb-1 text-xs font-semibold text-muted">{section.title}</span>
          {section.pages.map((page) => (
            <Link
              key={page.to}
              to={page.to}
              params={{ workspaceId }}
              className={navItem}
              activeProps={{ "aria-current": "page" }}
            >
              {page.icon}
              <span className="flex-1">{page.label}</span>
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

/** The same pages as a scrolling row of tabs, for phones. */
export function SettingsTabs() {
  const { workspaceId } = useParams({ from: "/_app/w/$workspaceId" });
  const pages = useSettingsPages();
  return (
    <nav aria-label="Settings" className="flex gap-1.5 overflow-x-auto border-b border-line px-3 py-2">
      {pages.map((page) => (
        <Link
          key={page.to}
          to={page.to}
          params={{ workspaceId }}
          activeProps={{ "aria-current": "page" }}
          className={cn(
            "flex h-9 shrink-0 items-center rounded-full border border-line px-3.5 text-sm whitespace-nowrap text-ink-2 no-underline",
            "data-[status=active]:border-accent-line data-[status=active]:bg-accent-soft data-[status=active]:font-semibold data-[status=active]:text-ink",
          )}
        >
          {page.tabLabel ?? page.label}
        </Link>
      ))}
    </nav>
  );
}

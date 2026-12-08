import { createFileRoute, Outlet } from "@tanstack/react-router";
import { SettingsTabs } from "@/components/shell/settings-nav";
import { useIsMobile } from "@/lib/use-mobile";

/**
 * The settings area: workspace pages (owner-only) and account pages. URLs stay
 * at /w/:id/<page>; on desktop the shell swaps the sidebar for the settings
 * nav, and phones get the same pages as tabs.
 */
export const Route = createFileRoute("/_app/w/$workspaceId/_settings")({
  component: SettingsLayout,
});

function SettingsLayout() {
  const mobile = useIsMobile();
  return (
    <>
      {mobile ? <SettingsTabs /> : null}
      <Outlet />
    </>
  );
}

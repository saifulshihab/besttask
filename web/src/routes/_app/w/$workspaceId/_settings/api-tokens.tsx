import { createFileRoute } from "@tanstack/react-router";
import { ApiTokensSection } from "@/components/account/api-tokens";
import { Page, PageHeader } from "@/components/page";

export const Route = createFileRoute("/_app/w/$workspaceId/_settings/api-tokens")({
  component: ApiTokens,
});

/** Personal tokens for MCP clients (C16, C17); they work in every workspace. */
function ApiTokens() {
  return (
    <Page>
      <PageHeader
        title="API tokens"
        description="Personal tokens for AI assistants that connect over MCP."
      />
      <ApiTokensSection className="flex flex-col gap-3.5 rounded-xl border border-line bg-canvas p-[18px]" />
    </Page>
  );
}

import { useRouterState } from "@tanstack/react-router";
import { Page } from "@/components/page";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/lib/use-mobile";

/*
 * Loading placeholders in the shape of each kind of page. Routes use them as
 * their `pendingComponent`, which the router shows when a page's data or code
 * takes longer than a moment (see `defaultPendingMs` in main.tsx); sections
 * that load on their own use the smaller pieces at the bottom.
 */

const repeat = (n: number) => Array.from({ length: n }, (_, i) => i);

/**
 * Sidebar plus the page being opened, for the first load (or a reload) before
 * anything is cached, and for switching workspaces.
 */
export function AppSkeleton() {
  const mobile = useIsMobile();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <div className="flex min-h-svh bg-canvas">
      {mobile ? null : <SidebarSkeleton />}
      <div className="flex min-w-0 flex-1 flex-col">
        {mobile ? (
          <div className="flex h-12 items-center gap-2.5 border-b border-line px-4">
            <Skeleton className="size-7 rounded-lg" />
            <Skeleton className="h-4 w-32" />
          </div>
        ) : null}
        <PageFor pathname={pathname} />
      </div>
    </div>
  );
}

/** The placeholder for whichever page a path opens. */
function PageFor({ pathname }: { pathname: string }) {
  const tab = pathname.match(/\/p\/[^/]+\/([^/]+)/)?.[1];
  if (tab === "chat") return <ChatSkeleton />;
  if (/^\/w\/[^/]+\/notifications/.test(pathname)) return <FeedPageSkeleton label="notifications" />;
  if (!pathname.includes("/p/") && /^\/w\/[^/]+\/[^/]+/.test(pathname)) return <PageSkeleton />;
  const body =
    tab === "list" || tab === "my-work" ? (
      <ListSkeleton />
    ) : tab === "calendar" ? (
      <CalendarSkeleton />
    ) : tab === "activity" ? (
      <FeedPageSkeleton label="activity" />
    ) : tab === "members" || tab === "settings" ? (
      <PageSkeleton />
    ) : (
      <BoardSkeleton />
    );
  return (
    <>
      <ProjectHeaderSkeleton />
      {body}
    </>
  );
}

function SidebarSkeleton() {
  const switcher = (
    <div className="flex items-center gap-2.5 px-2 py-1.5">
      <Skeleton className="size-9 rounded-lg" />
      <div className="flex flex-1 flex-col gap-1.5">
        <Skeleton className="h-3.5 w-28" />
        <Skeleton className="h-2.5 w-20" />
      </div>
    </div>
  );
  return (
    <div className="sticky top-0 box-border flex h-svh w-[248px] shrink-0 flex-col gap-4 self-start border-r border-line bg-sidebar px-3 py-3.5">
      {switcher}
      <Skeleton className="h-9 w-full" />
      {switcher}
      <div className="flex flex-col gap-3 px-2.5">
        {["w-16", "w-[72px]", "w-12", "w-[60px]", "w-[68px]", "w-14"].map((w) => (
          <div key={w} className="flex items-center gap-2.5">
            <Skeleton className="size-4 rounded" />
            <Skeleton className={`h-3 ${w}`} />
          </div>
        ))}
      </div>
      <span className="flex-1" />
      <div className="flex items-center gap-2.5 px-2">
        <Skeleton className="size-7 rounded-full" />
        <Skeleton className="h-3 w-24" />
      </div>
    </div>
  );
}

function ProjectHeaderSkeleton() {
  return (
    <div className="flex flex-col gap-3 border-b border-line px-7 pt-[18px] pb-4 max-sm:px-4">
      <Skeleton className="h-2.5 w-28" />
      <Skeleton className="h-6 w-44" />
    </div>
  );
}

function ToolbarSkeleton() {
  return (
    <div className="flex items-center gap-2 border-b border-line px-6 py-3 max-sm:px-4">
      <Skeleton className="h-[34px] w-[280px] max-w-[50%]" />
      {repeat(3).map((i) => (
        <Skeleton key={i} className="h-[34px] w-20 max-sm:hidden" />
      ))}
    </div>
  );
}

function BoardBodySkeleton() {
  const cards = [3, 2, 2, 1, 2];
  return (
    <div className="flex flex-1 gap-2.5 overflow-hidden px-6 pt-[18px] pb-7 max-sm:px-4">
      {cards.map((n, column) => (
        <div
          key={column}
          className="flex min-w-[208px] flex-1 basis-0 flex-col gap-2 rounded-2xl bg-lane p-2 max-sm:min-w-full [&:nth-child(n+2)]:max-sm:hidden"
        >
          <Skeleton className="mx-1.5 my-2 h-3.5 w-24" />
          {repeat(n).map((i) => (
            <div key={i} className="flex flex-col gap-2.5 rounded-xl bg-card p-2.5 shadow-card">
              <Skeleton className="h-2.5 w-10" />
              <Skeleton className="h-3.5 w-[85%]" />
              <div className="flex items-center gap-2">
                <Skeleton className="h-5 w-16" />
                <span className="flex-1" />
                <Skeleton className="size-5 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** A project page while the project itself loads (switching projects). */
export function ProjectSkeleton() {
  return (
    <LoadingRegion label="project" className="flex flex-1 flex-col">
      <ProjectHeaderSkeleton />
      <ToolbarSkeleton />
      <BoardBodySkeleton />
    </LoadingRegion>
  );
}

/** The board: filters, then columns of cards. */
export function BoardSkeleton() {
  return (
    <LoadingRegion label="board" className="flex flex-1 flex-col">
      <ToolbarSkeleton />
      <BoardBodySkeleton />
    </LoadingRegion>
  );
}

/** The list view: filters, then a table of tasks. */
export function ListSkeleton() {
  return (
    <LoadingRegion label="tasks" className="flex flex-1 flex-col">
      <ToolbarSkeleton />
      <div className="flex flex-col px-6 pt-4 max-sm:px-4">
        {repeat(8).map((i) => (
          <div key={i} className="flex h-11 items-center gap-4 border-b border-line-soft">
            <Skeleton className="h-3 w-10" />
            <Skeleton className="h-3.5 flex-1" />
            <Skeleton className="h-3 w-20 max-sm:hidden" />
            <Skeleton className="h-5 w-16 max-sm:hidden" />
            <Skeleton className="size-5 rounded-full" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

/** The calendar: a month of empty days. */
export function CalendarSkeleton() {
  return (
    <LoadingRegion label="calendar" className="flex flex-1 flex-col">
      <ToolbarSkeleton />
      <div className="flex flex-col gap-3 px-6 pt-4 max-sm:px-4">
        <Skeleton className="h-5 w-40" />
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-line bg-line">
          {repeat(35).map((i) => (
            <div key={i} className="flex h-24 flex-col gap-2 bg-canvas p-2">
              <Skeleton className="h-3 w-4" />
              {i % 5 === 2 ? <Skeleton className="h-4 w-[80%]" /> : null}
            </div>
          ))}
        </div>
      </div>
    </LoadingRegion>
  );
}

/** A full-width page (settings, members, profile, my work): title and cards. */
export function PageSkeleton({ label = "page", cards = 3 }: { label?: string; cards?: number }) {
  return (
    <LoadingRegion label={label} className="flex flex-1 flex-col">
      <Page>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-3 w-72 max-w-full" />
        </div>
        {repeat(cards).map((i) => (
          <div key={i} className="flex flex-col gap-3 rounded-xl border border-line p-[18px]">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-[70%]" />
            <Skeleton className="h-[38px] w-full" />
          </div>
        ))}
      </Page>
    </LoadingRegion>
  );
}

/** A page whose body is a feed (activity, notifications). */
export function FeedPageSkeleton({ label }: { label: string }) {
  return (
    <LoadingRegion label={label} className="flex flex-1 flex-col">
      <Page>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-3 w-64 max-w-full" />
        </div>
        <FeedRows rows={6} />
      </Page>
    </LoadingRegion>
  );
}

/** Chat: the channel list beside an empty conversation. */
export function ChatSkeleton() {
  return (
    <LoadingRegion label="chat" className="flex min-h-0 flex-1">
      <div className="flex w-[240px] shrink-0 flex-col gap-3 border-r border-line px-4 py-5 max-sm:w-full max-sm:border-r-0">
        <Skeleton className="h-2.5 w-24" />
        <Skeleton className="h-5 w-16" />
        <Skeleton className="mt-3 h-3 w-20" />
        {repeat(3).map((i) => (
          <Skeleton key={i} className="h-3.5 w-32" />
        ))}
        <Skeleton className="mt-3 h-3 w-24" />
        {repeat(2).map((i) => (
          <div key={i} className="flex items-center gap-2">
            <Skeleton className="size-5 rounded-full" />
            <Skeleton className="h-3.5 w-24" />
          </div>
        ))}
      </div>
      <div className="flex-1 max-sm:hidden" />
    </LoadingRegion>
  );
}

/* ---- Sections ---- */

/** Rows of avatar + two lines, as in activity and notification lists. */
export function FeedRows({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={className ?? "flex flex-col overflow-hidden rounded-xl border border-line"}>
      {repeat(rows).map((i) => (
        <div key={i} className="flex items-start gap-3 border-b border-line-soft px-4 py-3 last:border-b-0">
          <Skeleton className="size-6 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2 pt-0.5">
            <Skeleton className={i % 2 ? "h-3 w-[55%]" : "h-3 w-[75%]"} />
            <Skeleton className="h-2.5 w-24" />
          </div>
          <Skeleton className="h-2.5 w-10" />
        </div>
      ))}
    </div>
  );
}

/** The task panel's fields while the task itself loads. */
export function TaskPanelSkeleton() {
  return (
    <LoadingRegion label="task" className="flex flex-1 flex-col">
      <div className="flex h-[52px] items-center gap-2 border-b border-line px-5">
        <Skeleton className="h-3 w-28" />
      </div>
      <div className="flex flex-col gap-5 px-6 py-5">
        <Skeleton className="h-6 w-[60%]" />
        <div className="flex flex-col gap-3.5 rounded-xl border border-line p-4">
          {repeat(5).map((i) => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-3.5 w-32" />
            </div>
          ))}
        </div>
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-16 w-full" />
        <TimelineRows />
      </div>
    </LoadingRegion>
  );
}

/** A task's own page: the panel's content in a centered column. */
export function TaskPageSkeleton() {
  return (
    <div className="flex flex-1 justify-center">
      <div className="flex w-full max-w-[880px] flex-col">
        <TaskPanelSkeleton />
      </div>
    </div>
  );
}

/** The task panel's activity and comments. */
export function TimelineRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-4">
      {repeat(rows).map((i) => (
        <div key={i} className="flex items-start gap-2.5">
          <Skeleton className="size-6 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2 pt-0.5">
            <Skeleton className="h-3 w-28" />
            <Skeleton className={i === 1 ? "h-3 w-[45%]" : "h-3 w-[80%]"} />
          </div>
          <Skeleton className="h-2.5 w-10" />
        </div>
      ))}
    </div>
  );
}

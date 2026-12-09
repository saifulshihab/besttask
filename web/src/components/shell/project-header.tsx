import { Popover } from "@base-ui/react/popover";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useParams, useRouterState } from "@tanstack/react-router";
import { ArrowRight, Plus } from "lucide-react";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { ROLE_LABELS, roleBadge } from "@/lib/design";
import type { ProjectDetail, ProjectPerson } from "@/lib/types";
import { projectMembersQuery, projectQuery, workspaceQuery } from "@/lib/queries";
import { isViewTab, PROJECT_TABS, type ProjectTab } from "./project-tabs";
import { QuickAddDialog } from "./quick-add-dialog";

const MAX_AVATARS = 4;
/** People listed in the "+n" popover before "Show all members". */
const MAX_LISTED = 8;

/** Titles of the project pages that are not task views. */
const PAGE_TITLES: Partial<Record<ProjectTab, string>> = {
  "my-work": "My work",
  activity: "Activity",
  members: "Members",
  settings: "Settings",
};

// Router links set data-status="active"; styling on it avoids class-order
// conflicts between the base and active classes.
const tabClass =
  "border-0 border-b-2 border-transparent bg-transparent px-0 pt-2 pb-2.5 text-sm font-medium text-muted no-underline hover:text-ink data-[status=active]:border-accent data-[status=active]:font-semibold data-[status=active]:text-ink";

export function ProjectHeader() {
  const { workspaceId, projectId } = useParams({
    from: "/_app/w/$workspaceId/p/$projectId",
  });
  const { data: workspace } = useSuspenseQuery(workspaceQuery(workspaceId));
  const { data: project } = useSuspenseQuery(projectQuery(projectId));
  // Avatars are secondary; the header renders without waiting for them.
  const { data: people = [], isPending: peoplePending } = useQuery(projectMembersQuery(projectId));
  const [quickAdd, setQuickAdd] = useState(false);
  const current = useRouterState({
    select: (s) => s.location.pathname.split("/").at(-1) as ProjectTab,
  });
  // Board, List and Calendar are tabs here; the other pages are in the sidebar.
  const onView = !PROJECT_TABS.includes(current) || isViewTab(current);

  const editable = !project.archivedAt;
  const shown = people.filter((p) => p.active).slice(0, MAX_AVATARS);
  const extra = people.filter((p) => p.active).length - shown.length;

  const tab = (to: ProjectTab, label: string) => (
    <Link
      role="tab"
      to={`/w/$workspaceId/p/$projectId/${to}`}
      params={{ workspaceId, projectId }}
      className={tabClass}
      activeProps={{ "aria-selected": true }}
      inactiveProps={{ "aria-selected": false }}
    >
      {label}
    </Link>
  );

  return (
    <header className={cn("flex flex-col gap-3.5 border-b border-line px-7 pt-[18px]", !onView && "pb-4.5")}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-[220px] flex-1 flex-col gap-0.5">
          <span className="text-xs text-muted">
            {workspace.name} / {onView ? "Projects" : project.name}
          </span>
          <h1 className="m-0 text-2xl font-bold tracking-[-0.01em]">
            {onView ? project.name : PAGE_TITLES[current]}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Each avatar overlaps the one before by its own margin, not
              space-x: the "+n" popover inserts focus guards beside its
              button, which would otherwise change which child is last and
              shift the whole row. */}
          <div className="flex items-center">
            {peoplePending
              ? [0, 1, 2].map((i) => (
                  <Skeleton key={i} className={cn("size-7 rounded-full ring-2 ring-canvas", i > 0 && "-ml-1.5")} />
                ))
              : null}
            {shown.map((person, i) => (
              <Avatar
                key={person.userId}
                user={person.user}
                className={cn("ring-2 ring-canvas", i > 0 && "-ml-1.5")}
                tooltip
              />
            ))}
            {extra > 0 ? (
              <MembersPopover
                workspaceId={workspaceId}
                project={project}
                people={people.filter((p) => p.active)}
                extra={extra}
              />
            ) : null}
          </div>
          <Tooltip content="Restore the project to add tasks" disabled={editable} wrap>
            <Button variant="primary" onClick={() => setQuickAdd(true)} disabled={!editable}>
              <Plus size={15} strokeWidth={2.4} aria-hidden />
              New task
            </Button>
          </Tooltip>
        </div>
      </div>
      {onView ? (
        <div role="tablist" aria-label="Project views" className="flex gap-5">
          {tab("board", "Board")}
          {tab("list", "List")}
          {tab("calendar", "Calendar")}
        </div>
      ) : null}
      <QuickAddDialog open={quickAdd} onOpenChange={setQuickAdd} project={project} people={people} />
    </header>
  );
}

/**
 * The "+n" after the header avatars: opens the project's people with the
 * seats in use, and a link to the full Members page.
 */
function MembersPopover({
  workspaceId,
  project,
  people,
  extra,
}: {
  workspaceId: string;
  project: ProjectDetail;
  people: ProjectPerson[];
  extra: number;
}) {
  const [open, setOpen] = useState(false);
  const listed = people.slice(0, MAX_LISTED);
  const more = people.length - listed.length;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={`${extra} more member${extra === 1 ? "" : "s"}: show all ${people.length}`}
        className="-ml-1.5 flex size-7 items-center justify-center rounded-full border-0 bg-menu-hover p-0 text-2xs font-semibold text-ink-2 ring-2 ring-canvas hover:bg-hover hover:text-ink data-[popup-open]:bg-accent-soft data-[popup-open]:text-accent-ink"
      >
        +{extra}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={8} collisionPadding={8} className="z-40">
          <Popover.Popup className="flex w-[300px] flex-col rounded-xl border border-line bg-raised shadow-popover outline-none origin-(--transform-origin) transition-[opacity,scale] duration-100 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
              <Popover.Title className="m-0 flex-1 text-sm font-semibold">Members</Popover.Title>
              {/* Seats as the Members page shows them: the owner uses none. */}
              <span
                className="text-xs text-muted"
                title={`${project.seatsUsed} of ${project.seats} seats used`}
              >
                {project.seatsUsed}/{project.seats} seats
              </span>
            </div>
            <ul className="m-0 flex max-h-[320px] list-none flex-col overflow-y-auto p-1.5">
              {listed.map((person) => (
                <li key={person.userId} className="flex items-center gap-2.5 rounded-md px-2 py-1.5">
                  <Avatar user={person.user} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium text-ink">{person.user.name}</span>
                    <span className="truncate text-xs text-muted">{person.user.email}</span>
                  </span>
                  <span className={cn("shrink-0 rounded-full border px-2 py-px text-2xs font-medium", roleBadge(person.role))}>
                    {ROLE_LABELS[person.role]}
                  </span>
                </li>
              ))}
              {more > 0 ? <li className="px-2 py-1 text-xs text-muted">and {more} more</li> : null}
            </ul>
            <Link
              to="/w/$workspaceId/p/$projectId/members"
              params={{ workspaceId, projectId: project.id }}
              onClick={() => setOpen(false)}
              className="flex items-center justify-center gap-1.5 border-t border-line px-3.5 py-2.5 text-sm font-medium text-accent-hover no-underline hover:bg-hover"
            >
              Show all members
              <ArrowRight size={14} aria-hidden />
            </Link>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

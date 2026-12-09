import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { TaskPageSkeleton } from "@/components/skeletons";
import { TaskDetails } from "@/components/tasks/task-panel";
import { projectLabelsQuery, projectQuery, projectTasksQuery } from "@/lib/queries";

/**
 * A task's own page: the panel's details and actions at reading width, with
 * a URL to share or open in another tab. The key in the URL is the task's
 * (CSP-2); an id works too, so links survive a change of project key.
 */
export const Route = createFileRoute("/_app/w/$workspaceId/p/$projectId/t/$taskKey")({
  pendingComponent: TaskPageSkeleton,
  loader: ({ context: { queryClient }, params: { projectId } }) => {
    void queryClient.prefetchQuery(projectLabelsQuery(projectId));
    return queryClient.ensureQueryData(projectTasksQuery(projectId));
  },
  component: TaskPage,
});

function TaskPage() {
  const { workspaceId, projectId, taskKey } = Route.useParams();
  const navigate = Route.useNavigate();
  const { data: project } = useSuspenseQuery(projectQuery(projectId));
  const { data: tasks } = useSuspenseQuery(projectTasksQuery(projectId));
  const wanted = taskKey.toUpperCase();
  const task = tasks.find((t) => t.key.toUpperCase() === wanted || t.id === taskKey);

  useEffect(() => {
    if (!task) return;
    const previous = document.title;
    document.title = `${task.key}: ${task.title}`;
    return () => {
      document.title = previous;
    };
  }, [task]);

  if (!task)
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <h1 className="m-0 text-lg font-bold">This task is no longer available</h1>
        <p className="m-0 max-w-[360px] text-sm text-muted">
          It may have been deleted, or the link has a typo.
        </p>
        <Link
          to="/w/$workspaceId/p/$projectId/board"
          params={{ workspaceId, projectId }}
          className="text-sm font-medium text-accent-hover"
        >
          Back to {project.name}
        </Link>
      </div>
    );

  return (
    <div className="flex flex-1 justify-center">
      <article aria-label={`Task ${task.key}`} className="flex w-full max-w-[880px] flex-col">
        {/* The title is an editable field; the page still gets a heading. */}
        <h1 className="sr-only">
          {task.key}: {task.title}
        </h1>
        <TaskDetails
          key={task.id}
          workspaceId={workspaceId}
          project={project}
          task={task}
          allTasks={tasks}
          layout="page"
          // Deleted: back to the board, where the undo toast still applies.
          onClose={() => void navigate({ to: "/w/$workspaceId/p/$projectId/board", params: { workspaceId, projectId } })}
        />
      </article>
    </div>
  );
}

/**
 * The MCP tool names, in one place. Clients and models see these exact
 * strings, and saved client configs or prompts may refer to them, so treat a
 * rename as a breaking change. Descriptions, instructions and error messages
 * that point the model at another tool use these too.
 */
export const TOOL = {
  // Orientation
  whoami: "whoami",
  listWorkspaces: "list_workspaces",
  listProjects: "list_projects",
  listProjectMembers: "list_project_members",
  // Tasks
  listTasks: "list_tasks",
  getTask: "get_task",
  createTask: "create_task",
  updateTask: "update_task",
  deleteTask: "delete_task",
  undoDelete: "undo_delete",
  // Comments
  listComments: "list_comments",
  addComment: "add_comment",
  editComment: "edit_comment",
  deleteComment: "delete_comment",
  // Labels
  listLabels: "list_labels",
  createLabel: "create_label",
  deleteLabel: "delete_label",
  // Awareness
  listNotifications: "list_notifications",
  markNotificationsRead: "mark_notifications_read",
  projectActivity: "project_activity",
} as const;

export type ToolName = (typeof TOOL)[keyof typeof TOOL];

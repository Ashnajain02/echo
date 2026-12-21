/**
 * Work that has to finish while the user is still signed in, such as saving
 * the last second of typing. Signing out waits for these, up to a limit.
 */
type Task = () => Promise<unknown>;

const tasks = new Set<Task>();

/** Registers a task. Returns a function that removes it. */
export function onBeforeSignOut(task: Task): () => void {
  tasks.add(task);
  return () => { tasks.delete(task); };
}

export async function runBeforeSignOut(): Promise<void> {
  await Promise.allSettled([...tasks].map((task) => task()));
}

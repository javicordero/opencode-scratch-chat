import type { Result } from "./result"

export interface Settings {
  root: string | null
  location: string | null
  initGit: boolean
}

export interface SessionView {
  readonly id: string
  readonly directory: string
  readonly title: string
  readonly server: string
  readonly busy: boolean
}

export interface ScratchFsPort {
  localAppData(): Promise<string>
  exists(path: string): Promise<boolean>
  isDirectory(path: string): Promise<boolean>
  mkdirs(path: string): Promise<boolean>
  copyTree(from: string, to: string): Promise<boolean>
  removeTree(path: string): Promise<boolean>
  /**
   * Deletes the tree only when the real path (realpath, symlinks and junctions resolved) is inside the real root
   * and is not the root itself. Otherwise it returns false and deletes nothing.
   */
  removeTreeChecked(path: string, root: string): Promise<boolean>
  gitInit(path: string): Promise<boolean>
}

/** A project as the client lists it: its id, its canonical directory and its display name. */
export interface ProjectInfo {
  readonly id: string
  readonly canonical: string
  readonly name: string
}

export interface SettingsPort {
  settings(): Settings
  update(patch: Partial<Settings>): void
}

export interface DraftPort {
  open(input: { server: string; directory: string; prompt: string }): void
}

export interface SessionsPort {
  current(): SessionView | undefined
  list(): readonly SessionView[]
  primaryServerId(): string | undefined
}

export interface SessionClientPort {
  locationGet(directory: string): Promise<Result<{ project: string; canonical: string }>>
  vcsInit(directory: string): Promise<Result<"initialized" | "already">>
  sessionGet(sessionId: string): Promise<Result<{ directory: string; busy: boolean }>>
  sessionMove(sessionId: string, directory: string): Promise<Result<null>>
  sessionRemove(sessionId: string): Promise<Result<null>>
  projectList(): Promise<Result<readonly ProjectInfo[]>>
  projectUpdate(projectId: string, input: { name: string }): Promise<Result<null>>
}

export interface ClientPorts {
  clientFor(serverId: string): SessionClientPort
}

export interface PickPort {
  pickDirectory(input: { title?: string }): Promise<readonly string[]>
}

export interface ToastPort {
  show(input: { title: string; description?: string; variant?: "info" | "success" | "error" }): void
}

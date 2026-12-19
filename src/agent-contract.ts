import type { Library } from "./model";
import type { HistoryState } from "./history";

export interface AgentReply {
  status: number; body: string; content_type: string;
  /** "base64" when body carries binary data (GET /backup). */
  encoding?: "base64";
  /** Ids touched by a write, for the desktop audit log only; the transport never sends it. */
  audit_ids?: string[];
}
export interface AgentRequest {
  id: string; method: string; url: string; body?: unknown; fingerprint: string;
  request_id?: string; deadline: number;
}
export interface AgentRecord { request_id: string; fingerprint: string; reply: AgentReply }
export interface AgentContext {
  lock: () => () => void;
  flush: () => Promise<void>;
  history: () => HistoryState;
  publish: (state: HistoryState) => void;
  lookup: (id: string, fingerprint: string) => Promise<AgentReply | null>;
  commit: (request: AgentRequest, previous: Library, next: Library, record: AgentRecord) => Promise<void>;
  /** Writes incoming images under fresh names and rewrites refs in `library` in place (UI append-import pipeline). */
  importAssets?: (library: Library, assets: Record<string, Uint8Array>) => Promise<void>;
  /**
   * Builds a ZIP from the library it is given.
   * The Agent route passes `agentVisibleLibrary`, which drops private worlds and every external-archive record.
   * The settings screen still exports the full library, including those records and secret overlays.
   */
  backup?: (library: Library) => Promise<Uint8Array>;
}

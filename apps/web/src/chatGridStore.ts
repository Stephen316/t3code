import { create } from "zustand";

/** The three panes beside the routed thread, each holding a scoped thread key or nothing. */
export type ChatGridSlots = readonly [string | null, string | null, string | null];

interface ChatGridStoreState {
  /** Whether the thread view shows as a 2x2 grid of chats. */
  readonly enabled: boolean;
  readonly slots: ChatGridSlots;
  readonly toggle: () => void;
  readonly setSlot: (index: 0 | 1 | 2, threadKey: string | null) => void;
}

const STORAGE_KEY = "t3code:chat-grid:v1";
const EMPTY_SLOTS: ChatGridSlots = [null, null, null];

function readPersisted(): Pick<ChatGridStoreState, "enabled" | "slots"> {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return { enabled: false, slots: EMPTY_SLOTS };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null)
      return { enabled: false, slots: EMPTY_SLOTS };
    const { enabled, slots } = parsed as { enabled?: unknown; slots?: unknown };
    const slot = (index: number): string | null => {
      const value = Array.isArray(slots) ? slots[index] : null;
      return typeof value === "string" ? value : null;
    };
    return { enabled: enabled === true, slots: [slot(0), slot(1), slot(2)] };
  } catch {
    return { enabled: false, slots: EMPTY_SLOTS };
  }
}

function writePersisted(state: Pick<ChatGridStoreState, "enabled" | "slots">) {
  try {
    globalThis.localStorage?.setItem(
      STORAGE_KEY,
      JSON.stringify({ enabled: state.enabled, slots: state.slots }),
    );
  } catch {
    // Storage can be full or blocked; the grid still works for this session.
  }
}

export const useChatGridStore = create<ChatGridStoreState>()((set, get) => ({
  ...readPersisted(),
  toggle: () => {
    set({ enabled: !get().enabled });
    writePersisted(get());
  },
  setSlot: (index, threadKey) => {
    const next = [...get().slots] as [string | null, string | null, string | null];
    next[index] = threadKey;
    set({ slots: next });
    writePersisted(get());
  },
}));

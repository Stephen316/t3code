import * as Schema from "effect/Schema";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import {
  THREAD_DETAILS_CARD_WIDTH,
  THREAD_DETAILS_CARD_MAX_WIDTH,
} from "./threadDetailsCardLayout";

export function useThreadDetailsWidth() {
  const [storedWidth, setWidth] = useLocalStorage(
    "chat_thread_details_width",
    THREAD_DETAILS_CARD_WIDTH,
    Schema.Finite,
  );
  return [
    Math.max(THREAD_DETAILS_CARD_WIDTH, Math.min(THREAD_DETAILS_CARD_MAX_WIDTH, storedWidth)),
    setWidth,
  ] as const;
}

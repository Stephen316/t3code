import type { PreviewMiniPlayerFrame } from "../preview/previewMiniPlayerLayout";
import { DETAILS_CARD_CLEARANCE } from "./chatCanvasLayout";

export const THREAD_DETAILS_CARD_GAP = 12;
// Keep in sync with --thread-details-panel-width.
export const THREAD_DETAILS_CARD_WIDTH = 280;
export const THREAD_DETAILS_CARD_MAX_WIDTH = 560;

export function resolveThreadDetailsCardDensity(
  height: number,
  content: { full: number; compact: number },
) {
  if (content.full === 0 || content.full <= height) return "full";
  if (content.compact === 0 || content.compact <= height) return "compact";
  return "essential";
}

export function resolveThreadDetailsCardLayout({
  container,
  narrowestWidth = container.width,
  width: measuredWidth = THREAD_DETAILS_CARD_WIDTH,
  lane,
  frame,
  overlapsDetailsCard = false,
  topInset = 0,
  preferredWidth = measuredWidth,
}: {
  container: { width: number; height: number };
  // While a panel animates the container, the card fits only if it fits at both ends.
  narrowestWidth?: number;
  /** The measured --thread-details-panel-width, which scales with the interface font size. */
  width?: number;
  lane: { padding: number; minChatWidth: number };
  frame: PreviewMiniPlayerFrame | null;
  overlapsDetailsCard?: boolean;
  topInset?: number;
  preferredWidth?: number | undefined;
}) {
  const gap = THREAD_DETAILS_CARD_GAP;
  const availableWidth =
    Math.min(narrowestWidth, container.width) -
    gap -
    DETAILS_CARD_CLEARANCE -
    lane.padding -
    lane.minChatWidth;
  const width = Math.max(
    measuredWidth,
    Math.min(
      preferredWidth,
      Math.max(THREAD_DETAILS_CARD_MAX_WIDTH, measuredWidth * 2),
      availableWidth,
    ),
  );
  const x = container.width - width - gap;
  // The transition ends are sampled once, so a resize mid-animation can leave them
  // wider than the container is now.
  const fitWidth = Math.min(narrowestWidth, container.width);
  if (fitWidth - width - gap - DETAILS_CARD_CLEARANCE - lane.padding < lane.minChatWidth)
    return null;
  const y = gap + topInset;
  const height =
    overlapsDetailsCard && frame && frame.x + frame.width > x - gap && frame.x < x + width + gap
      ? Math.min(container.height - y - gap, frame.y - y - gap)
      : container.height - y - gap;
  if (height < 160) return null;
  return {
    x,
    right: gap,
    width,
    y,
    height,
  } as const;
}

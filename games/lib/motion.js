// One-shot, decorative animations: game state is never delayed by an effect.
export function animateOnce(node, frames, duration, easing = 'cubic-bezier(.22,.8,.26,1)') {
  if (!node?.isConnected || node.ownerDocument.hidden ||
      node.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  return node.animate?.(frames, { duration, easing });
}

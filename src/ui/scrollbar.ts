// Reveals a scroll container's bar only while the pointer is in its scrollbar gutter.
const GUTTER = 16;

function scrollableAt(target: EventTarget | null) {
  for (let n = target as HTMLElement | null; n instanceof HTMLElement; n = n.parentElement) {
    const s = getComputedStyle(n);
    const y = n.scrollHeight > n.clientHeight && /auto|scroll/.test(s.overflowY);
    const x = n.scrollWidth > n.clientWidth && /auto|scroll/.test(s.overflowX);
    if (y || x) return { el: n, y, x };
  }
  return null;
}

export function watchScrollbars() {
  // Touch keeps the platform's own overlay scrollbars, so there is nothing to reveal -- and
  // dragging a finger fires pointermove, which would walk the ancestor chain every frame of
  // every scroll for a class that no rule reads.
  if (!window.matchMedia("(pointer: fine)").matches) return;

  let shown: HTMLElement | null = null;
  let queued = false;
  let last: PointerEvent | null = null;

  const settle = () => {
    queued = false;
    const e = last!;
    // A thumb drag pulls the pointer out of the gutter; hiding the bar mid-drag would
    // yank it out from under the cursor.
    if (e.buttons !== 0) return;
    const hit = scrollableAt(e.target);
    let next: HTMLElement | null = null;
    if (hit) {
      const r = hit.el.getBoundingClientRect();
      if ((hit.y && e.clientX >= r.right - GUTTER) || (hit.x && e.clientY >= r.bottom - GUTTER))
        next = hit.el;
    }
    if (next === shown) return;
    shown?.classList.remove("sb-visible");
    next?.classList.add("sb-visible");
    shown = next;
  };

  document.addEventListener("pointermove", (e) => {
    last = e;
    if (queued) return;
    queued = true;
    requestAnimationFrame(settle);
  });
}

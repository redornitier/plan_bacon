/** Keep the last field and its action in view while the mobile keyboard changes size. */
export function watchReviewViewport(form: HTMLFormElement) {
  const comment = form.querySelector('textarea');
  const actions = form.querySelector<HTMLElement>('.review-save-actions');
  if (!comment || !actions || !window.matchMedia) return;

  const mobile = window.matchMedia('(max-width: 600px), (pointer: coarse)');
  const viewport = window.visualViewport;
  let followComment = false;
  let frame = 0;

  const update = () => {
    frame = 0;
    if (!mobile.matches || (viewport && Math.abs(viewport.scale - 1) > 0.01)) {
      form.style.removeProperty('--review-covered-bottom');
      return;
    }
    const layoutHeight = document.documentElement.clientHeight;
    const visibleTop = viewport?.offsetTop ?? 0;
    const visibleBottom = visibleTop + (viewport?.height ?? layoutHeight);
    const covered = Math.max(0, layoutHeight - visibleBottom);
    form.style.setProperty('--review-covered-bottom', `${covered}px`);
    if (!followComment) return;

    // Scroll just enough to reveal the action. In a very short viewport keep the
    // comment readable and let the user scroll to the button at their own pace.
    const overflow = actions.getBoundingClientRect().bottom - visibleBottom;
    const roomAbove = comment.getBoundingClientRect().top - visibleTop - 8;
    const distance = Math.min(overflow, roomAbove);
    if (distance > 1) window.scrollBy(0, Math.ceil(distance));
  };
  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(update);
  }
  function editing() { followComment = true; schedule(); }
  function stopFollowing() { followComment = false; }
  function focusChanged(event: FocusEvent) {
    if (event.target === comment) editing();
    else stopFollowing();
  }

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
  observer?.observe(form);
  schedule();
  form.addEventListener('focusin', focusChanged);
  comment.addEventListener('input', editing);
  comment.addEventListener('blur', schedule);
  window.addEventListener('resize', schedule);
  viewport?.addEventListener('resize', schedule);
  viewport?.addEventListener('scroll', schedule);
  window.addEventListener('touchmove', stopFollowing, { passive: true });
  window.addEventListener('wheel', stopFollowing, { passive: true });
  return () => {
    window.cancelAnimationFrame(frame);
    observer?.disconnect();
    form.removeEventListener('focusin', focusChanged);
    comment.removeEventListener('input', editing);
    comment.removeEventListener('blur', schedule);
    window.removeEventListener('resize', schedule);
    viewport?.removeEventListener('resize', schedule);
    viewport?.removeEventListener('scroll', schedule);
    window.removeEventListener('touchmove', stopFollowing);
    window.removeEventListener('wheel', stopFollowing);
    form.style.removeProperty('--review-covered-bottom');
  };
}

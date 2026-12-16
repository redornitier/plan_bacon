import { useId, useLayoutEffect, useRef, useState } from 'react';

const fullDate = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });
const shortDate = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });
const olderDate = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });
export const reviewDate = (value: string) => fullDate.format(new Date(value));

export function ReviewTime({ value, label }: { value: string; label: string }) {
  const date = new Date(value);
  const format = date.getFullYear() === new Date().getFullYear() ? shortDate : olderDate;
  return <time dateTime={value} title={reviewDate(value)}>
    <span className="sr-only">{label} · {reviewDate(value)}</span>
    <span aria-hidden="true">{format.format(date)}</span>
  </time>;
}

export function ReviewText({ text, highlighted = false }: { text: string; highlighted?: boolean }) {
  const paragraph = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const [long, setLong] = useState(false);
  const [expanded, setExpanded] = useState(highlighted);
  useLayoutEffect(() => {
    const element = paragraph.current!;
    function measure() {
      if (!element.clientHeight) return;
      const line = parseFloat(window.getComputedStyle(element).lineHeight);
      setLong(element.scrollHeight > 4 * line + 1);
    }
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(element);
    return () => observer?.disconnect();
  }, [text]);
  return <div className="review-text">
    <p className={expanded ? 'comment' : 'comment clipped'} ref={paragraph} id={id}>{text}</p>
    {long && <button className="text-button expand-comment" type="button" aria-expanded={expanded}
      aria-controls={id} onClick={() => setExpanded(!expanded)}>{expanded ? 'Ver menos' : 'Ver más'}</button>}
  </div>;
}

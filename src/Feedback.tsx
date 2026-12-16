import type { ReactNode } from 'react';

export function Empty({ title, children, action, heading: Heading = 'h2' }: {
  title: string; children: ReactNode; action?: ReactNode; heading?: 'h2' | 'h3';
}) {
  return <div className="empty"><img src="/brand/loncha.svg" alt="" width="54" height="54"/><Heading>{title}</Heading><p>{children}</p>{action}</div>;
}
export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return <div className="error" role="alert"><p>{message}</p>{retry && <button className="text-button" onClick={retry}>Reintentar</button>}</div>;
}

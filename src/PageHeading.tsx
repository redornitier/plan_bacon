import { useEffect } from 'react';

type Props = {
  children: string;
  tabTitle?: string;
  id?: string;
  className?: string;
};

export function PageHeading({ children, tabTitle = children, ...attributes }: Props) {
  useEffect(() => {
    document.title = tabTitle === 'Plan Bacon' ? 'Plan Bacon · Nuestra mesa' : `${tabTitle} · Plan Bacon`;
    return () => { document.title = 'Plan Bacon · Nuestra mesa'; };
  }, [tabTitle]);

  return <h1 {...attributes}>{children}</h1>;
}

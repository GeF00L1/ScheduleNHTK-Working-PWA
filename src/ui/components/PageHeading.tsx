import type { ReactNode } from 'react';

export function PageHeading({ caption, title, action }: {
  caption: ReactNode; title: string; action?: ReactNode;
}) {
  return <header className="page-heading">
    <div><div className="page-caption">{caption}</div><h1>{title}</h1></div>
    {action}
  </header>;
}

export function TeacherInitials({ name }: { name: string }) {
  return <span aria-hidden="true" className="monogram">
    {name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase()}
  </span>;
}

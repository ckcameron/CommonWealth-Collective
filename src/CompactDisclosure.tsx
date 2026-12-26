import type { ReactNode } from 'react'

/** Native disclosure keeps all content available without inner scrolling or custom keyboard controls. */
export function CompactDisclosure({title, children, initiallyOpen=false, className=''}:{title:string;children:ReactNode;initiallyOpen?:boolean;className?:string}) {
  return <details className={'compact-disclosure '+className} open={initiallyOpen||undefined}>
    <summary>{title}</summary>
    <div className="compact-body">{children}</div>
  </details>
}

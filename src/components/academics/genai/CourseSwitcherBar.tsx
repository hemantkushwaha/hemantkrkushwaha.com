/**
 * Compact top switcher bar keeping CSE407 (Theory) and CSE407P (Lab)
 * cleanly separated while enabling 1-click navigation between them.
 */

import { BookOpen, FlaskConical, LayoutGrid } from 'lucide-react';
import { Link } from '../../../router/RouterContext';

interface CourseSwitcherBarProps {
  active: 'hub' | 'theory' | 'lab';
}

export function CourseSwitcherBar({ active }: CourseSwitcherBarProps) {
  const linkClass = (isActive: boolean) =>
    `inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
      isActive
        ? 'bg-stone-900 text-white'
        : 'text-stone-700 hover:bg-stone-200/70 hover:text-stone-950'
    }`;

  return (
    <nav
      aria-label="Generative AI course switcher"
      className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-stone-100 border border-stone-200/90"
    >
      <Link href="/academics/courses" className={linkClass(active === 'hub')}>
        <LayoutGrid className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>All Courses</span>
      </Link>
      <Link href="/academics/courses/generative-ai" className={linkClass(active === 'theory')}>
        <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>CSE407 · Theory</span>
      </Link>
      <Link href="/academics/courses/generative-ai-lab" className={linkClass(active === 'lab')}>
        <FlaskConical className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>CSE407P · Lab</span>
      </Link>
    </nav>
  );
}

/**
 * Top navigation switcher bar for the protected Generative AI Learning Hub.
 * Displays active user identity, separates CSE407 (Theory), My Assessments,
 * CSE407P (Lab), Faculty Portal (faculty only), and separate Student Login /
 * Faculty Login entry links when unauthenticated.
 */

import {
  BookOpen,
  ClipboardCheck,
  FlaskConical,
  GraduationCap,
  LayoutGrid,
  LogOut,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import { Link, useRouter } from '../../../router/RouterContext';
import { useLmsAuth } from '../../../context/LmsAuthContext';

interface CourseSwitcherBarProps {
  active: 'hub' | 'theory' | 'lab' | 'assessments' | 'faculty';
}

export function CourseSwitcherBar({ active }: CourseSwitcherBarProps) {
  const { isAuthenticated, isFaculty, user, logout } = useLmsAuth();
  const { navigate } = useRouter();

  const linkClass = (isActive: boolean) =>
    `inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
      isActive
        ? 'bg-stone-900 text-white'
        : 'text-stone-700 hover:bg-stone-200/70 hover:text-stone-950'
    }`;

  const handleLogout = async () => {
    const targetLogin = isFaculty ? '/faculty/login' : '/student/login';
    await logout();
    navigate(targetLogin, { replace: true });
  };

  return (
    <div className="flex flex-col items-start lg:items-end gap-2.5">
      <nav
        aria-label="Generative AI course switcher"
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-stone-100 border border-stone-200/90"
      >
        <Link href="/academics/courses" className={linkClass(active === 'hub')}>
          <LayoutGrid className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Courses</span>
        </Link>
        <Link href="/academics/courses/generative-ai" className={linkClass(active === 'theory')}>
          <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>CSE407 Theory</span>
        </Link>
        <Link
          href="/academics/courses/generative-ai/assessments"
          className={linkClass(active === 'assessments')}
        >
          <ClipboardCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>My Assessments</span>
        </Link>
        <Link href="/academics/courses/generative-ai-lab" className={linkClass(active === 'lab')}>
          <FlaskConical className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>CSE407P Lab</span>
        </Link>
        {isFaculty && (
          <Link href="/academics/courses/faculty" className={linkClass(active === 'faculty')}>
            <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Faculty Admin</span>
          </Link>
        )}
      </nav>

      {isAuthenticated && user ? (
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-stone-600">
          <span>
            Signed in: <strong className="text-stone-900">{user.fullName}</strong>
            {user.universityRollNumber ? ` (${user.universityRollNumber})` : ` (${user.role})`}
          </span>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 cursor-pointer"
          >
            <LogOut className="w-3 h-3" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      ) : (
        <div
          aria-label="Separate portal sign-in links"
          className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs"
        >
          <Link
            href="/student/login"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-stone-300 bg-white font-medium text-stone-900 hover:bg-stone-100 transition-colors whitespace-nowrap"
          >
            <GraduationCap className="w-3.5 h-3.5 text-stone-700" aria-hidden="true" />
            <span>Student Login</span>
          </Link>
          <span className="hidden sm:inline text-stone-300" aria-hidden="true">
            |
          </span>
          <Link
            href="/faculty/login"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-stone-300 bg-stone-50 font-medium text-stone-800 hover:bg-stone-200/70 transition-colors whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-stone-700" aria-hidden="true" />
            <span>Faculty Login</span>
          </Link>
        </div>
      )}
    </div>
  );
}

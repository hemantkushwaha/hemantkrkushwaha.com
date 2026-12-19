import { useState } from 'react';
import { LogOut, User } from 'lucide-react';
import { Link } from '../../router/RouterContext';
import { usePlatformAuth } from '../../context/PlatformAuthContext';
import { Container } from '../common/Container';

export function PlatformAuthBar() {
  const { authenticated, initialized, loading, profile, faculty, logout } = usePlatformAuth();
  const [signingOut, setSigningOut] = useState(false);

  const displayName = profile?.fullName || faculty?.fullName || 'Account';

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div
      aria-label="Paid Services learner account bar"
      className="border-b border-stone-200/80 bg-white"
    >
      <Container size="xl">
        <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
          <p className="text-stone-500">
            Independent learner account <span aria-hidden="true">&middot;</span>{' '}
            <span className="text-stone-600">Separate from university LMS login</span>
          </p>

          <div className="flex items-center gap-3">
            {!initialized && loading ? (
              <span className="text-stone-400">Checking account&hellip;</span>
            ) : authenticated ? (
              <>
                <Link
                  href="/paid-services/dashboard"
                  className="font-medium text-stone-700 hover:text-stone-950 transition-colors whitespace-nowrap"
                >
                  Dashboard
                </Link>
                <span className="text-stone-300" aria-hidden="true">
                  |
                </span>
                <Link
                  href="/paid-services/account"
                  className="inline-flex items-center gap-1.5 font-medium text-stone-800 hover:text-stone-950 transition-colors"
                >
                  <User className="w-3.5 h-3.5 text-stone-500" aria-hidden="true" />
                  <span className="max-w-[180px] truncate">{displayName}</span>
                </Link>
                <span className="text-stone-300" aria-hidden="true">
                  |
                </span>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  disabled={signingOut}
                  className="inline-flex items-center gap-1 font-medium text-stone-600 hover:text-stone-950 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/paid-services/login"
                  className="font-medium text-stone-700 hover:text-stone-950 transition-colors whitespace-nowrap"
                >
                  Learner Sign In
                </Link>
                <span className="text-stone-300" aria-hidden="true">
                  |
                </span>
                <Link
                  href="/paid-services/register"
                  className="font-medium text-stone-950 underline underline-offset-4 decoration-stone-300 hover:decoration-stone-900 transition-colors whitespace-nowrap"
                >
                  Create Account
                </Link>
              </>
            )}
          </div>
        </div>
      </Container>
    </div>
  );
}

/**
 * Idempotent Server-Side LMS Course Catalog Bootstrap CLI
 *
 * Seeds CSE407 (Theory), CSE407P (Laboratory), 5 units, 45 lectures, 15 lab sessions,
 * 41 learning resources + lecture mappings, 45 lecture tests, 5 unit tests,
 * 16 lab assessments (15 session + 1 capstone), and 208 questions directly from the
 * official course data modules using ON CONFLICT DO NOTHING semantics so existing
 * faculty modifications, approvals, schedules, and custom questions are NEVER overwritten.
 *
 * Usage (run only AFTER executing both SQL migrations):
 *   npm run lms:bootstrap
 */

import 'dotenv/config';
import {
  getLmsServerSupabaseClient,
  getLmsSupabaseConfigErrorMessage,
} from '../src/server/lib/lmsSupabaseServer.js';
import { SupabaseLmsRepository } from '../src/server/services/lmsPgRepository.js';

async function main() {
  const sb = getLmsServerSupabaseClient();
  if (!sb) {
    console.error(
      `ERROR: ${getLmsSupabaseConfigErrorMessage(['LMS_SUPABASE_URL', 'LMS_SUPABASE_SERVICE_ROLE_KEY'])}`
    );
    process.exit(1);
  }

  console.log('Running idempotent Generative AI Learning Hub catalog bootstrap...');
  const repo = new SupabaseLmsRepository(sb);
  await repo.ensureCatalogSeeded();

  const tables = [
    'courses',
    'course_units',
    'lectures',
    'lab_sessions',
    'learning_resources',
    'lecture_resource_mappings',
    'lecture_tests',
    'unit_tests',
    'lab_assessments',
    'test_questions',
    'faculty_announcements',
  ];

  const counts: Record<string, number> = {};
  for (const tbl of tables) {
    const { count, error } = await sb.from(tbl).select('*', { count: 'exact', head: true });
    if (error) throw error;
    counts[tbl] = count ?? 0;
  }

  console.log('Bootstrap complete (ON CONFLICT DO NOTHING; faculty edits preserved). Row counts:');
  console.table(counts);
}

main().catch((err) => {
  console.error('LMS CATALOG BOOTSTRAP FAILED:', err);
  process.exit(1);
});

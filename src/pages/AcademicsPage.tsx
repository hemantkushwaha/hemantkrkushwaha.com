import { academicsConfig } from '../config/categories';
import { SectionHeader } from '../components/common/SectionHeader';
import { CategoryCard } from '../components/common/CategoryCard';
import { Container } from '../components/common/Container';
import { SectionContentFeed } from '../components/content/SectionContentFeed';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { academicBooks } from '../data/bookData';
import { AcademicBookCard } from '../components/academics/AcademicBookCard';
import { Link } from '../router/RouterContext';
import { GraduationCap, Bookmark, Sparkles, ArrowRight, BookOpen, FlaskConical } from 'lucide-react';

export function AcademicsPage() {
  usePageMetadata({
    title: 'Academics | Hemant Kumar Kushwaha',
    description:
      'Academic frameworks, courses, curricula, presentations, study materials, and authored academic books by Hemant Kumar Kushwaha.',
  });

  return (
    <div className="space-y-12 sm:space-y-16 pb-16">
      <SectionHeader
        sectionTitle={academicsConfig.title}
        subtitle={academicsConfig.subtitle}
        tagline={academicsConfig.tagline}
        introDescription={academicsConfig.introDescription}
      />

      <Container size="xl">
        <div className="space-y-16">
          {/* Featured Interactive Course Hub: Generative AI (Theory + Lab) */}
          <section
            id="generative-ai-hub-featured"
            aria-labelledby="featured-genai-heading"
            className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 shadow-xs space-y-6"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 pb-5 border-b border-stone-200">
              <div className="space-y-2 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-stone-500">
                  <span className="font-semibold text-stone-950">Interactive Learning Hub</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>B.Tech DS CEC · Semester 6 · 2026–2027</span>
                </div>
                <h2
                  id="featured-genai-heading"
                  className="font-serif text-2xl sm:text-3xl font-medium text-stone-950"
                >
                  Generative AI — Theory (CSE407) &amp; Lab (CSE407P)
                </h2>
                <p className="text-sm text-stone-600 leading-relaxed">
                  Follow the course lecture by lecture, access verified notes and slide decks, track your own progress locally, and work through all 15 planned laboratory sessions.
                </p>
              </div>

              <div className="shrink-0">
                <Link
                  href="/academics/courses"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-stone-50 text-sm font-medium hover:bg-stone-800 transition-colors"
                >
                  <span>Open Courses &amp; Subjects</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Link
                href="/academics/courses/generative-ai"
                className="group rounded-xl border border-stone-200 bg-stone-50/60 hover:bg-white hover:border-stone-400 transition-colors p-5 flex items-start justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-mono text-stone-500">
                    <span className="font-semibold text-stone-950">CSE407</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>Theory</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>Credits 3-0-0-3</span>
                  </div>
                  <h3 className="font-serif text-xl font-medium text-stone-950 group-hover:text-stone-700">
                    Generative AI — Theory Space
                  </h3>
                  <p className="text-xs sm:text-sm text-stone-600">
                    5 units &middot; 45 planned lectures &middot; 10 note docs &middot; 15 PPT decks &middot; revision tracker
                  </p>
                </div>
                <BookOpen className="w-5 h-5 text-stone-500 shrink-0 mt-1" aria-hidden="true" />
              </Link>

              <Link
                href="/academics/courses/generative-ai-lab"
                className="group rounded-xl border border-stone-200 bg-stone-50/60 hover:bg-white hover:border-stone-400 transition-colors p-5 flex items-start justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-mono text-stone-500">
                    <span className="font-semibold text-stone-950">CSE407P</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>Laboratory</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>Credits 0-0-2-1</span>
                  </div>
                  <h3 className="font-serif text-xl font-medium text-stone-950 group-hover:text-stone-700">
                    Generative AI — Lab Space
                  </h3>
                  <p className="text-xs sm:text-sm text-stone-600">
                    12-week syllabus &middot; 15 planned sessions &middot; safety guide &middot; 5 beyond-syllabus labs
                  </p>
                </div>
                <FlaskConical className="w-5 h-5 text-stone-500 shrink-0 mt-1" aria-hidden="true" />
              </Link>
            </div>
          </section>

          {/* Featured Academic Books Catalogue (All 5 Books) */}
          <section
            id="academic-books"
            aria-labelledby="academic-books-heading"
            className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 lg:p-10 shadow-xs space-y-8"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-stone-200">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium bg-stone-900 text-stone-50">
                    <Sparkles className="w-3 h-3 text-amber-300" aria-hidden="true" />
                    Exact 5 Published Books
                  </span>
                  <span className="text-xs text-stone-500 font-mono">
                    2016 &ndash; 2026
                  </span>
                </div>
                <h2
                  id="academic-books-heading"
                  className="font-serif text-2xl sm:text-3xl font-medium text-stone-950"
                >
                  Academic Books &amp; Scholarly Monographs
                </h2>
                <p className="text-sm text-stone-600 max-w-2xl leading-relaxed">
                  Published academic volumes, theoretical monographs, and foundational programming texts authored by Hemant Kumar Kushwaha. Includes direct verified publisher and purchase links.
                </p>
              </div>

              <div className="shrink-0">
                <Link
                  id="btn-view-all-books"
                  href="/academics/books"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-stone-50 text-sm font-medium hover:bg-stone-800 transition-colors shadow-xs focus-visible:outline-2 focus-visible:outline-stone-900"
                >
                  <Bookmark className="w-4 h-4" aria-hidden="true" />
                  <span>Dedicated Books Page</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* Grid of 5 Academic Books */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {academicBooks.map((book) => (
                <AcademicBookCard key={book.id} book={book} />
              ))}
            </div>

            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-stone-500 border-t border-stone-100">
              <p>
                All five books are verified from author CV records. Each card provides direct destination links to official publisher pages or book listings.
              </p>
              <Link
                href="/academics/books"
                className="font-medium text-stone-900 hover:underline inline-flex items-center gap-1"
              >
                Go to Dedicated Books Catalog &rarr;
              </Link>
            </div>
          </section>

          {/* Real Content Database Feed */}
          <SectionContentFeed
            section="academics"
            sectionTitle="Academic Resources"
            id="academics-content-feed"
          />

          {/* Academic Divisions & Taxonomy */}
          <section aria-labelledby="academic-categories-heading" className="space-y-8 pt-8 border-t border-stone-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200">
              <div>
                <h2
                  id="academic-categories-heading"
                  className="font-serif text-2xl sm:text-3xl font-medium text-stone-950"
                >
                  Academic Divisions &amp; Curricula
                </h2>
                <p className="text-xs sm:text-sm text-stone-600 mt-1">
                  Structural navigation categories for courses, lecture materials, and educational works.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono bg-stone-100 text-stone-700 border border-stone-200 self-start sm:self-auto">
                <GraduationCap className="w-3.5 h-3.5 text-stone-600" aria-hidden="true" />
                6 Planned Divisions
              </span>
            </div>

            {/* Grid of Categories */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {academicsConfig.categories.map((category) => (
                <CategoryCard key={category.id} category={category} />
              ))}
            </div>
          </section>
        </div>
      </Container>
    </div>
  );
}

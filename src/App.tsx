import { RouterProvider, useRouter, Link } from './router/RouterContext';
import { Layout } from './components/layout/Layout';
import { HomePage } from './pages/HomePage';
import { AcademicsPage } from './pages/AcademicsPage';
import { ResearchPage } from './pages/ResearchPage';
import { PhilosophyPage } from './pages/PhilosophyPage';
import { WritingsPage } from './pages/WritingsPage';
import { AboutPage } from './pages/AboutPage';
import { PublicationsPage } from './pages/research/PublicationsPage';
import { ContentDetailPage } from './pages/ContentDetailPage';
import { LecturesPage } from './pages/academics/LecturesPage';
import { SubjectPage } from './pages/academics/SubjectPage';
import { UnitPage } from './pages/academics/UnitPage';
import { TopicPage } from './pages/academics/TopicPage';
import { BooksPage } from './pages/academics/BooksPage';
import { CoursesPage } from './pages/academics/CoursesPage';
import { CourseLoginPage } from './pages/academics/CourseLoginPage';
import { StudentLoginPage } from './pages/academics/StudentLoginPage';
import { FacultyLoginPage } from './pages/academics/FacultyLoginPage';
import { GenerativeAiTheoryPage } from './pages/academics/GenerativeAiTheoryPage';
import { GenerativeAiUnitPage } from './pages/academics/GenerativeAiUnitPage';
import { GenerativeAiLecturePage } from './pages/academics/GenerativeAiLecturePage';
import { GenerativeAiLabPage } from './pages/academics/GenerativeAiLabPage';
import { GenerativeAiAssessmentsPage } from './pages/academics/GenerativeAiAssessmentsPage';
import { FacultyPortalPage } from './pages/academics/FacultyPortalPage';
import { WritingBooksPage } from './pages/writings/WritingBooksPage';
import { PaidServicesPage } from './pages/platform/PaidServicesPage';
import { ProductDetailPage } from './pages/platform/ProductDetailPage';
import { PlatformLoginPage } from './pages/platform/PlatformLoginPage';
import { PlatformRegisterPage } from './pages/platform/PlatformRegisterPage';
import { PlatformVerifyEmailPage } from './pages/platform/PlatformVerifyEmailPage';
import { PlatformAccountPage } from './pages/platform/PlatformAccountPage';
import { PlatformDashboardPage } from './pages/platform/PlatformDashboardPage';
import { PlatformOrderStatusPage } from './pages/platform/PlatformOrderStatusPage';
import { LmsAuthProvider } from './context/LmsAuthContext';
import { PlatformAuthProvider } from './context/PlatformAuthContext';
import { Container } from './components/common/Container';
import { Compass } from 'lucide-react';

function PageRouter() {
  const { path } = useRouter();

  // Dynamic route: /content/:slug
  if (path.startsWith('/content/')) {
    const rawSlug = path.slice('/content/'.length).split('/')[0]?.trim();
    if (rawSlug) {
      return <ContentDetailPage slug={rawSlug} key={rawSlug} />;
    }
  }

  // Public Paid Services Product Detail route: /paid-services/product/:slug
  if (path.startsWith('/paid-services/product/')) {
    const rawSlug = path.slice('/paid-services/product/'.length).split('/')[0]?.trim();
    if (rawSlug) {
      let decodedSlug = rawSlug;
      try {
        decodedSlug = decodeURIComponent(rawSlug);
      } catch {
        decodedSlug = rawSlug;
      }
      return <ProductDetailPage slug={decodedSlug} key={decodedSlug} />;
    }
  }

  // Isolated Paid Services Learner Authentication routes
  if (path === '/paid-services/login') {
    return <PlatformLoginPage />;
  }

  if (path === '/paid-services/register') {
    return <PlatformRegisterPage />;
  }

  if (path === '/paid-services/verify' || path === '/learn/verify-email') {
    return <PlatformVerifyEmailPage />;
  }

  if (path === '/paid-services/account') {
    return <PlatformAccountPage />;
  }

  if (path === '/paid-services/dashboard') {
    return <PlatformDashboardPage />;
  }

  // Server-verified Paid Services order status (canonical + Stripe backend return alias)
  if (path.startsWith('/paid-services/orders/') || path.startsWith('/learn/orders/')) {
    const prefix = path.startsWith('/paid-services/orders/')
      ? '/paid-services/orders/'
      : '/learn/orders/';
    const rawOrderId = path.slice(prefix.length).split('/')[0]?.trim();
    if (rawOrderId) {
      let decodedOrderId = rawOrderId;
      try {
        decodedOrderId = decodeURIComponent(rawOrderId);
      } catch {
        decodedOrderId = rawOrderId;
      }
      return <PlatformOrderStatusPage orderId={decodedOrderId} key={decodedOrderId} />;
    }
  }

  // Separate Dedicated LMS Login Entry Points
  if (path === '/student/login') {
    return <StudentLoginPage />;
  }

  if (path === '/faculty/login') {
    return <FacultyLoginPage />;
  }

  // Academic Courses & Protected Generative AI Learning Hub hierarchy
  if (path === '/academics/courses') {
    return <CoursesPage />;
  }

  if (path === '/academics/courses/login') {
    return <CourseLoginPage />;
  }

  if (path === '/academics/courses/faculty') {
    return <FacultyPortalPage />;
  }

  if (path === '/academics/courses/generative-ai') {
    return <GenerativeAiTheoryPage />;
  }

  if (path === '/academics/courses/generative-ai/assessments') {
    return <GenerativeAiAssessmentsPage />;
  }

  if (path === '/academics/courses/generative-ai-lab') {
    return <GenerativeAiLabPage />;
  }

  if (path.startsWith('/academics/courses/generative-ai/unit/')) {
    const unitSlug = path.slice('/academics/courses/generative-ai/unit/'.length).split('/')[0]?.trim();
    if (unitSlug) {
      return <GenerativeAiUnitPage unitSlug={unitSlug} key={unitSlug} />;
    }
  }

  if (path.startsWith('/academics/courses/generative-ai/lecture/')) {
    const rawNum = path.slice('/academics/courses/generative-ai/lecture/'.length).split('/')[0]?.trim();
    const parsedNum = Number.parseInt(rawNum || '', 10);
    if (Number.isInteger(parsedNum) && parsedNum >= 1 && parsedNum <= 45) {
      return <GenerativeAiLecturePage lectureNumber={parsedNum} key={`lecture-${parsedNum}`} />;
    }
  }

  // Academic Lectures hierarchy: /academics/lectures(/...)
  if (path === '/academics/lectures') {
    return <LecturesPage />;
  }

  if (path.startsWith('/academics/lectures/')) {
    const subPath = path.slice('/academics/lectures/'.length);
    const segments = subPath.split('/').filter(Boolean);

    if (segments.length === 1) {
      return <SubjectPage subjectSlug={segments[0]} key={segments[0]} />;
    } else if (segments.length === 2) {
      return (
        <UnitPage
          subjectSlug={segments[0]}
          unitSlug={segments[1]}
          key={`${segments[0]}-${segments[1]}`}
        />
      );
    } else if (segments.length === 3 || segments.length >= 4) {
      return (
        <TopicPage
          subjectSlug={segments[0]}
          unitSlug={segments[1]}
          topicSlug={segments[2]}
          key={`${segments[0]}-${segments[1]}-${segments[2]}`}
        />
      );
    }
  }

  switch (path) {
    case '/':
      return <HomePage />;
    case '/academics':
      return <AcademicsPage />;
    case '/academics/books':
      return <BooksPage />;
    case '/research':
      return <ResearchPage />;
    case '/research/publications':
      return <PublicationsPage />;
    case '/philosophy':
      return <PhilosophyPage />;
    case '/writings':
      return <WritingsPage />;
    case '/writings/books':
      return <WritingBooksPage />;
    case '/paid-services':
      return <PaidServicesPage />;
    case '/about':
      return <AboutPage />;
    default:
      return (
        <section aria-label="Page Not Found" className="py-20 sm:py-28">
          <Container size="sm">
            <div className="text-center space-y-5 rounded-2xl border border-stone-200 bg-white p-8 sm:p-12 shadow-2xs">
              <div className="mx-auto w-12 h-12 rounded-full bg-stone-100 flex items-center justify-center text-stone-700">
                <Compass className="w-6 h-6" aria-hidden="true" />
              </div>
              <h1 className="font-serif text-2xl sm:text-3xl font-medium text-stone-950">
                Page Not Found
              </h1>
              <p className="text-sm text-stone-600 leading-relaxed">
                The requested page path does not exist or has moved. Return to the homepage to explore the knowledge domains.
              </p>
              <div className="pt-2">
                <Link
                  href="/"
                  className="inline-flex items-center justify-center px-6 py-2.5 rounded-lg bg-stone-900 text-stone-50 text-sm font-medium hover:bg-stone-800 transition-colors focus-visible:outline-2 focus-visible:outline-stone-900"
                >
                  Return to Home
                </Link>
              </div>
            </div>
          </Container>
        </section>
      );
  }
}

export default function App() {
  return (
    <RouterProvider>
      <LmsAuthProvider>
        <PlatformAuthProvider>
          <Layout>
            <PageRouter />
          </Layout>
        </PlatformAuthProvider>
      </LmsAuthProvider>
    </RouterProvider>
  );
}

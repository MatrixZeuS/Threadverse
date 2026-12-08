import { Component, type ErrorInfo, type ReactNode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled gracefully by the fallback UI below
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A0B0D] text-white flex flex-col items-center justify-center p-6 text-center">
          <h1 className="text-2xl font-semibold tracking-tight mb-2">Something went wrong</h1>
          <p className="text-[15px] text-[#A1A9B1] max-w-md mb-6">
            The page lost connection while loading an update. Reload to pick up where you left off.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-6 py-2.5 rounded-full bg-white text-[#0A0B0D] text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            Reload Threadwise
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function isAppRoute(pathname: string): boolean {
  return pathname === '/app' || pathname.startsWith('/app/');
}

function syncCanonicalAndOgUrl(pathname: string) {
  const fullUrl = window.location.origin + pathname;

  let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.appendChild(canonical);
  }
  canonical.href = fullUrl;

  let ogUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
  if (!ogUrl) {
    ogUrl = document.createElement('meta');
    ogUrl.setAttribute('property', 'og:url');
    document.head.appendChild(ogUrl);
  }
  ogUrl.content = fullUrl;
}

function RootRouter() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);

  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    syncCanonicalAndOgUrl(pathname);
  }, [pathname]);

  const navigateToApp = () => {
    if (!isAppRoute(window.location.pathname)) {
      window.history.pushState({}, '', '/app');
      setPathname('/app');
      window.scrollTo({ top: 0 });
    }
  };

  if (isAppRoute(pathname)) {
    return <App />;
  }

  return <LandingPage onNavigateToApp={navigateToApp} />;
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <RootRouter />
  </AppErrorBoundary>,
);

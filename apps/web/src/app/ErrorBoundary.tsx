import { RefreshCw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { roomVars } from '../components/board';
import { DieArt } from '../components/art/Trinkets';
import { Button } from '../components/ui/Button';

function Crash({ detail }: { detail?: string }) {
  return (
    <main className="room grid min-h-dvh place-items-center p-6 text-center" style={{ ...roomVars('classic'), background: 'radial-gradient(circle at 50% 35%, var(--room-glow), var(--room-mid) 45%, var(--room-edge))' }}>
      <div className="max-w-sm">
        <DieArt size={110} top={1} left={2} right={3} className="mx-auto -rotate-12" />
        <h1 className="mt-6 text-3xl">The board got knocked over</h1>
        <p className="mt-3 text-base">Something unexpected happened. Your profile is safe, and an unfinished match against the computer can be continued from the home screen.</p>
        {import.meta.env.DEV && detail && <pre className="mt-4 max-h-40 overflow-auto rounded-xl bg-black/40 p-3 text-left text-[13px] whitespace-pre-wrap">{detail}</pre>}
        <Button className="mt-6" size="lg" icon={<RefreshCw size={22} strokeWidth={3} />} onClick={() => location.assign(import.meta.env.BASE_URL)}>Back to the start</Button>
      </div>
    </main>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  override componentDidCatch(error: Error, info: ErrorInfo) { console.error('Ludo Ultra crashed', error, info.componentStack); }
  override render() { return this.state.error ? <Crash detail={this.state.error.stack} /> : this.props.children; }
}

export function RouteCrash() {
  const error = useRouteError();
  return <Crash detail={error instanceof Error ? error.stack : isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : String(error)} />;
}

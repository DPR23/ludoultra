import { House, Play } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useTitle } from '../app/hooks';
import { TokenArt } from '../components/art/TokenArt';
import { DieArt } from '../components/art/Trinkets';
import { Button } from '../components/ui';

export default function NotFound() {
  useTitle('Page not found');
  const navigate = useNavigate();
  return (
    <main className="page grid min-h-dvh place-items-center text-center">
      <div>
        <div className="mx-auto flex items-end justify-center" aria-hidden="true"><span className="h-36 w-28 -rotate-[78deg] translate-y-3"><TokenArt color="yellow" skin="classic" /></span><DieArt size={120} top={4} left={6} right={5} /></div>
        <h1 className="mt-8 text-4xl md:text-6xl">This square is off the board</h1>
        <p className="mt-3 text-lg">The page you asked for does not exist.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3"><Button size="lg" icon={<House size={22} strokeWidth={2.8} />} onClick={() => void navigate('/')}>Home</Button><Button size="lg" variant="secondary" icon={<Play size={20} fill="currentColor" strokeWidth={0} />} onClick={() => void navigate('/play')}>Play</Button></div>
      </div>
    </main>
  );
}

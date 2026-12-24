import React from 'react';
import { Link } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { DemoModeProvider } from '@/contexts/DemoModeContext';
import EncryptionAnimation from './EncryptionAnimation';
import LandingOpening from './LandingOpening';
import MusicWaveformShowcase from './MusicWaveformShowcase';
import OnThisDayShowcase from './OnThisDayShowcase';
import StartWriting from './StartWriting';

const CONTACT_EMAIL = 'hello@notification.echo-entries.com';

const LandingPage: React.FC = () => (
  <DemoModeProvider>
    <MotionConfig reducedMotion="user">
      {/* No background of its own, so the weather reaches the whole screen. */}
      <div className="relative z-10">
        <LandingOpening />

        <main>
          <OnThisDayShowcase />
          <MusicWaveformShowcase />
          <EncryptionAnimation />

          <section className="px-6 pb-32 pt-16 text-center">
            <h2 className="page-title mb-8 md:text-[3.4rem]">Start your journal</h2>
            <StartWriting />
          </section>
        </main>

        <footer className="mx-auto max-w-[60rem] border-t border-border px-6 py-8 text-center text-sm text-muted-foreground">
          <p>
            Questions or feedback? I read every message.{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="whitespace-nowrap text-foreground underline-offset-4 hover:underline">
              {CONTACT_EMAIL}
            </a>
          </p>
          <p className="mt-2">
            <Link to="/about" className="inline-block py-2 text-foreground underline-offset-4 hover:underline">
              The story behind Echo
            </Link>
          </p>
        </footer>
      </div>
    </MotionConfig>
  </DemoModeProvider>
);

export default LandingPage;

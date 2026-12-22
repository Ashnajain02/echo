import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion, MotionConfig } from 'framer-motion';
import ashnaPhoto from '@/assets/ashna-jain.png';
import PublicHeader from '@/components/landing/PublicHeader';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';

const About: React.FC = () => {
  const { authState } = useAuth();

  // The link here is at the bottom of the home page, and the scroll position carries over.
  useEffect(() => window.scrollTo(0, 0), []);

  return (
    <MotionConfig reducedMotion="user">
      <PublicHeader />
      <motion.main
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="mx-auto max-w-[60rem] px-6 pb-24 pt-7 md:px-8 md:pt-12"
      >
        <h1 className="page-title md:text-[3.4rem]">The story behind Echo</h1>

        <div className="mt-9 grid items-start gap-9 md:mt-12 md:grid-cols-[2fr_3fr] md:gap-14">
          <figure>
            <img
              src={ashnaPhoto}
              alt="Ashna Jain"
              className="aspect-[4/5] w-full rounded-lg bg-muted object-cover object-top"
            />
            <figcaption className="mt-3 text-sm text-muted-foreground">Ashna Jain, creator and developer</figcaption>
          </figure>

          <div>
            <div className="space-y-5 text-[1.0625rem] leading-[1.8]">
              <p>
                It started with a five-year paper journal during Covid — a small, beautiful book I received as a gift.
                I loved flipping back to see what I had done on that exact day a year before. But there was never
                quite enough space to write everything I wanted to say.
              </p>
              <p>
                When I moved to online journaling, something felt missing. Digital tools captured words — but journaling
                had always been so much more than that. It was the song playing in the background, the weather outside
                the window, the particular shade of feeling that colour-coded emojis could never quite name.
              </p>
              <p>
                So I built something for myself. A place where music, mood, and weather live alongside the words —
                where a journal entry feels as textured and alive as the moment it was written.
              </p>
              <p>
                What started as a personal project, just for me, I now want to share with the world. Journaling has
                been transformative in my life — it has held me through the darkest periods and helped me find light
                on the other side. I hope Echo can do the same for you.
              </p>
            </div>

            {!authState.user && (
              <Button asChild size="lg" className="mt-9">
                <Link to="/auth?tab=signup">Start your journal</Link>
              </Button>
            )}
          </div>
        </div>
      </motion.main>
    </MotionConfig>
  );
};

export default About;

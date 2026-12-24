import React from 'react';
import { motion } from 'framer-motion';

interface ShowcaseHeadingProps {
  title: string;
  /** One sentence on what the feature does. */
  children?: React.ReactNode;
}

const ShowcaseHeading: React.FC<ShowcaseHeadingProps> = ({ title, children }) => (
  <motion.div
    initial={{ opacity: 0, y: 16 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true }}
    transition={{ duration: 0.6 }}
    className="text-center"
  >
    <h2 className="page-title md:text-[3.4rem]">{title}</h2>
    {children && <p className="mx-auto mt-3 max-w-md text-balance text-muted-foreground md:text-lg">{children}</p>}
  </motion.div>
);

export default ShowcaseHeading;

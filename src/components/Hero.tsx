import { motion, type Variants } from 'motion/react';
import Icon from './Icon';

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

const rise: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: 0.06 * i, duration: 0.6, ease: EASE_OUT } }),
};

export default function Hero({ onAdd }: { onAdd: () => void }) {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <motion.span className="kicker" variants={rise} initial="hidden" animate="show" custom={0}>
        <span className="spark"><Icon name="sparkle" size={13} /></span>
        Built for shared phones
      </motion.span>
      <motion.h1 id="hero-title" variants={rise} initial="hidden" animate="show" custom={1}>
        One phone. <span className="lit">Everyone’s own space.</span>
      </motion.h1>
      <motion.p className="lede" variants={rise} initial="hidden" animate="show" custom={2}>
        Tap your name and your space opens. Hand the phone back and it seals again.
      </motion.p>
      <motion.div className="cta-row" variants={rise} initial="hidden" animate="show" custom={3}>
        <button type="button" className="btn btn-primary" onClick={onAdd}>
          <Icon name="plus" size={18} /> Add a person
        </button>
        <a className="btn btn-ghost" href="#how">
          How it works <Icon name="arrowRight" size={18} />
        </a>
      </motion.div>
      <motion.ul className="spec" aria-label="How your space is protected" tabIndex={0} variants={rise} initial="hidden" animate="show" custom={4}>
        <li>AES-256-GCM</li>
        <li>ECDH P-256</li>
        <li>PBKDF2 · 310k</li>
        <li>0 servers</li>
      </motion.ul>
    </section>
  );
}

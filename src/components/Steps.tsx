import Icon, { type IconName } from './Icon';

const STEPS: { icon: IconName; title: string; body: string; feature?: boolean }[] = [
  { icon: 'hand', title: 'Tap your name', body: 'No accounts and no sign-in. Just the people who share this phone.' },
  { icon: 'unlock', title: 'Your space opens', body: 'Only your passphrase opens it. Nobody else’s does.' },
  { icon: 'phone', title: 'Hand it back', body: 'Your space seals the moment the phone changes hands.' },
  {
    icon: 'envelope',
    title: 'Leave something for someone',
    body: 'Put a note in another person’s space. Once it’s left, even you can’t read it.',
    feature: true,
  },
];

export default function Steps() {
  return (
    <section id="how" className="steps" aria-labelledby="how-title" tabIndex={0}>
      <h2 id="how-title" className="sr-only">How it works</h2>
      {STEPS.map((s, i) => (
        <article key={s.title} className={`step glass${s.feature ? ' feature' : ''}`}>
          <span className="ico"><Icon name={s.icon} size={20} /></span>
          <span className="num">0{i + 1}</span>
          <h3>{s.title}</h3>
          <p>{s.body}</p>
        </article>
      ))}
    </section>
  );
}

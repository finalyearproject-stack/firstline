/**
 * A first-visit welcome that says, in plain words, what this dashboard is for and what
 * this person can do here, with a link for each. Dismissed once, remembered per user.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Role } from '@rhm/shared';

const INTRO: Record<Role, { body: string; links: Array<{ to: string; label: string }> }> = {
  NURSE: {
    body: 'FirstLine brings the screenings that Village Health Teams record in the community to your health facility.',
    links: [
      { to: '/patients', label: 'Review patients and record how each one is doing' },
      { to: '/referrals', label: 'Act on referrals, the most urgent first' },
      { to: '/districts', label: 'See the figures for each district' },
    ],
  },
  OFFICIAL: {
    body: 'FirstLine shows what Village Health Teams are finding in the communities they serve, as totals only, never patients’ names.',
    links: [
      { to: '/districts', label: 'Compare districts, sub-counties and parishes' },
      { to: '/trends', label: 'See which symptoms are rising' },
      { to: '/analytics', label: 'Follow screenings and referrals over time' },
    ],
  },
  ADMIN: {
    body: 'FirstLine connects Village Health Teams’ phones to health facilities and districts. You set up who can use it and how.',
    links: [
      { to: '/users', label: 'Add people and choose what they can see' },
      { to: '/locations', label: 'Place villages in their parish and district' },
      { to: '/rules', label: 'Review the screening rules' },
    ],
  },
  CHW: { body: '', links: [] },
};

const keyFor = (username: string) => `firstline.welcome.${username}`;

export function Welcome({ username, name, role }: { username: string; name: string; role: Role }) {
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(keyFor(username)) === 'done'; } catch { return false; }
  });
  const intro = INTRO[role];
  if (hidden || !intro || intro.links.length === 0) return null;

  const dismiss = () => {
    try { localStorage.setItem(keyFor(username), 'done'); } catch { /* private window: show again next time */ }
    setHidden(true);
  };

  return (
    <section className="welcome-note" aria-labelledby="welcome-title">
      <div>
        <h2 id="welcome-title" className="welcome-note__title">Welcome, {name}</h2>
        <p className="welcome-note__body">{intro.body} From here you can:</p>
        <ul className="welcome-note__links">
          {intro.links.map((link) => (
            <li key={link.to}><Link to={link.to}>{link.label}</Link></li>
          ))}
        </ul>
      </div>
      <button type="button" className="btn btn--secondary btn--sm" onClick={dismiss}>Got it</button>
    </section>
  );
}

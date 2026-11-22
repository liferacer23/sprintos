import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Command,
  Layers,
  GitBranch,
  ShieldCheck,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import { DemoButton } from '@/components/auth';
export default function Home() {
  return (
    <div className="landing">
      <nav className="landing-nav">
        <Link prefetch={false} className="wordmark" href="/">
          <span className="logo-mark">S</span>Sprint<span>OS</span>
        </Link>
        <div>
          <a href="#product">The product</a>
          <Link prefetch={false} href="/sign-in">
            Sign in
          </Link>
          <DemoButton small />
        </div>
      </nav>
      <main>
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">
              <span className="status-dot" /> A LITTLE LESS FRICTION. A LOT MORE MOMENTUM.
            </span>
            <h1>
              Make great
              <br />
              <span>work happen.</span>
            </h1>
            <p>
              The issues, the bigger picture, and the context in between. One focused workspace for
              teams that care about what they build.
            </p>
            <div className="hero-actions">
              <DemoButton />
              <Link prefetch={false} href="/register" className="button secondary">
                Start your own workspace
                <ArrowUpRight size={15} />
              </Link>
            </div>
            <div className="hero-note">
              <ShieldCheck size={14} />
              No signup needed for the demo. Your own isolated workspace.
            </div>
          </div>
          <div className="product-preview" aria-label="Illustrative SprintOS board preview">
            <div className="preview-top">
              <span className="workspace-monogram">O</span>
              <strong>Orbit Studio</strong>
              <span>/</span>
              <span>Product board</span>
              <span className="preview-example">Illustrative preview</span>
            </div>
            <div className="preview-cycle">
              <RotateCcw size={13} />
              <strong>Cycle 23</strong>
              <span>Bring clarity to the customer experience.</span>
              <span>↗</span>
            </div>
            <div className="preview-board">
              {[
                {
                  name: 'Todo',
                  color: '#a9aeba',
                  cards: [
                    ['ENG-41', 'Make the next step obvious', 'design'],
                    ['ENG-42', 'Preserve the details that matter', 'improvement'],
                  ],
                },
                {
                  name: 'In progress',
                  color: '#d1a773',
                  cards: [
                    ['ENG-38', 'Keep the team in context', 'feature'],
                    ['ENG-40', 'Make the small things feel effortless', 'design'],
                  ],
                },
                {
                  name: 'Done',
                  color: '#8da798',
                  cards: [['ENG-35', 'Build a reliable foundation', 'infrastructure']],
                },
              ].map((col) => (
                <div key={col.name}>
                  <h3>
                    <i style={{ background: col.color }} />
                    {col.name}
                    <span>{col.cards.length}</span>
                  </h3>
                  {col.cards.map((card, i) => (
                    <article key={card[0]}>
                      <code>{card[0]}</code>
                      <p>{card[1]}</p>
                      <span>{card[2]}</span>
                      <div>
                        <small>Customer portal</small>
                        <b>{i ? 'JR' : 'AM'}</b>
                      </div>
                    </article>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="landing-principles" id="product">
          <div>
            <span className="eyebrow">EVERYTHING HAS ITS PLACE</span>
            <h2>
              One shared context.
              <br />
              Fewer moving parts.
            </h2>
            <p>
              Plan with purpose, make progress visible, and leave a clear trail for the next person.
            </p>
          </div>
          {[
            {
              icon: Layers,
              title: 'The work, connected.',
              text: 'Issues and subtasks connect to projects, cycles and milestones. The small details stay part of the bigger picture.',
            },
            {
              icon: Command,
              title: 'Built for your flow.',
              text: 'A thoughtful board, fast search and keyboard navigation. Real persistence behind every meaningful action.',
            },
            {
              icon: GitBranch,
              title: 'The code, with context.',
              text: 'GitHub issues and verified PR webhooks connect implementation to intent. Demo integration records are clearly synthetic.',
            },
          ].map((f) => (
            <article key={f.title}>
              <f.icon size={22} />
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </article>
          ))}
        </section>
        <section className="landing-bottom">
          <CheckCircle2 size={24} />
          <h2>A calmer way to move forward.</h2>
          <p>
            Explore a realistic engineering workspace. Create an issue. Move the work. See it
            persist.
          </p>
          <DemoButton />
        </section>
      </main>
      <footer className="landing-footer">
        <span className="wordmark">
          <span className="logo-mark">S</span>SprintOS
        </span>
        <p>Made for teams that care about their craft.</p>
        <Link prefetch={false} href="/register">
          Build your next chapter
          <ArrowRight size={14} />
        </Link>
      </footer>
    </div>
  );
}

import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: { default: 'SprintOS — Make great work happen', template: '%s · SprintOS' },
  description:
    'A focused engineering workspace for issues, projects, sprints and the context that moves work forward.',
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

import './globals.css';
import { Bricolage_Grotesque } from 'next/font/google';
const font = Bricolage_Grotesque({ subsets: ['latin'] });
export const metadata = { title: 'Nightshift' };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className={font.className}>{children}</body></html>;
}

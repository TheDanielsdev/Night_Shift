import { existsSync, readFileSync } from 'fs';
export type Profile = {
  name: string; email: string; phone?: string; location?: string; links?: string[]; education?: { school: string; degree: string; period: string }[]; headline: string; summary: string; skills: string[];
  experience: { company: string; role: string; period: string; bullets: { id: string; text: string }[] }[];
  targets: { titleKeywords: string[]; excludeKeywords: string[]; locations: string[]; needsSponsorship: boolean; minSeniority: string; notes: string };
};
export function loadProfile(): Profile {
  const p = process.env.PROFILE_PATH || './profile/master-profile.json';
  const path = existsSync(p) ? p : './profile/master-profile.example.json';
  return JSON.parse(readFileSync(path, 'utf8'));
}
export function renderCv(p: Profile, t: { summary: string; skills: string[]; bulletIds: string[] }): string {
  const ids = new Set(t.bulletIds);
  const known = new Set(p.skills.map(s => s.toLowerCase()));
  const skills = t.skills.filter(s => known.has(s.toLowerCase()));
  const jobs = p.experience.map(e => {
    const b = e.bullets.filter(x => ids.has(x.id));
    return b.length ? `### ${e.role}, ${e.company} (${e.period})\n${b.map(x => `- ${x.text}`).join('\n')}` : '';
  }).filter(Boolean).join('\n\n');
  const head = [p.email, p.phone, p.location, ...(p.links || [])].filter(Boolean).join(' | ');
  const edu = (p.education || []).map(e => `- ${e.degree}, ${e.school} (${e.period})`).join('\n');
  return `# ${p.name}\n${head}\n\n## Summary\n${t.summary}\n\n## Skills\n${skills.join(', ')}\n\n## Experience\n${jobs}\n\n## Education\n${edu}\n`;
}
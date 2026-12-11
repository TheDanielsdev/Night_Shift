export type Job = { id: number; title: string; company: string; place: string; source: string; match: number; note: string };
export const queue: Job[] = [
  { id: 1, title: 'Senior Flutter Engineer', company: 'Monzo', place: 'London, hybrid', source: 'Greenhouse', match: 94, note: 'CV reordered to lead with fintech and BLoC work' },
  { id: 2, title: 'Mobile Lead', company: 'Wise', place: 'Remote, EU time zones', source: 'Lever', match: 91, note: 'Cover letter highlights payments and team leadership' },
  { id: 3, title: 'Backend Engineer, NestJS', company: 'Paystack', place: 'Lagos', source: 'Ashby', match: 88, note: 'Emphasised Paystack integrations and WebSockets' },
  { id: 4, title: 'Flutter Developer', company: 'Kinetic Health', place: 'Remote', source: 'Remotive', match: 84, note: 'Short CV, emailed to hiring contact' },
  { id: 5, title: 'Software Engineer', company: 'Northwind Labs', place: 'Berlin, relocation', source: 'LinkedIn', match: 81, note: 'Opens with your materials ready to paste' },
];
export const kpis = [
  { label: 'Jobs discovered', value: '2.5K', tone: 'mint' },
  { label: 'Awaiting your tap', value: '430', tone: 'lilac' },
  { label: 'Applications sent', value: '970', tone: 'coral' },
  { label: 'Interviews', value: '42', tone: 'sun' },
];
export const funnel = [
  { label: 'Matched', pct: 80, tone: 'lilac' }, { label: 'Tailored', pct: 62, tone: 'mint' },
  { label: 'Approved', pct: 38, tone: 'sun' }, { label: 'Replied', pct: 14, tone: 'coral' },
];
export const heat = [[1,3,2,0,1],[2,3,3,1,2],[3,2,3,2,3],[1,1,2,3,1]];
export const hours = ['11:00','10:00','09:00','08:00'];
export const days = ['Mon','Tue','Wed','Thu','Fri'];
export const sources = [['Greenhouse',62],['Lever',48],['Ashby',30],['APIs',74],['LinkedIn',55],['Email',22]] as const;
export const regions = [['Europe',46],['UK',34],['North America',28],['Remote',52]] as const;

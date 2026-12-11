import { Job } from '../jobs/job.entity';
type Row = Partial<Job>;
const strip = (h: string) => (h || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 6000);
const get = async (u: string) => { const r = await fetch(u, { headers: { 'User-Agent': 'nightshift/0.1' } }); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json() as Promise<any>; };
const list = (v?: string) => (v || '').split(',').map(s => s.trim()).filter(Boolean);

// Fetches every slug in an env list; a wrong slug is skipped instead of failing the whole source.
async function perSlug(env: string | undefined, fn: (slug: string) => Promise<Row[]>): Promise<Row[]> {
    const out = await Promise.all(list(env).map(async slug => {
        try { return await fn(slug); } catch (e: any) { console.warn(`Skipped slug "${slug}": ${e.message}`); return []; }
    }));
    return out.flat();
}

export const sources: { name: string; run: () => Promise<Row[]> }[] = [
    {
        name: 'remotive', run: async () => (await get('https://remotive.com/api/remote-jobs?category=software-dev')).jobs.map((j: any): Row => ({
            externalId: `remotive:${j.id}`, source: 'remotive', title: j.title, company: j.company_name, location: j.candidate_required_location || 'Remote', url: j.url, description: strip(j.description)
        }))
    },
    {
        name: 'arbeitnow', run: async () => (await get('https://www.arbeitnow.com/api/job-board-api')).data.map((j: any): Row => ({
            externalId: `arbeitnow:${j.slug}`, source: 'arbeitnow', title: j.title, company: j.company_name, location: j.remote ? `Remote, ${j.location}` : j.location, url: j.url, description: strip(j.description)
        }))
    },
    {
        name: 'greenhouse', run: () => perSlug(process.env.GREENHOUSE_BOARDS, async b =>
            (await get(`https://boards-api.greenhouse.io/v1/boards/${b}/jobs?content=true`)).jobs.map((j: any): Row => ({
                externalId: `gh:${b}:${j.id}`, source: 'greenhouse', title: j.title, company: b, location: j.location?.name || '', url: j.absolute_url, description: strip(j.content)
            })))
    },
    {
        name: 'lever', run: () => perSlug(process.env.LEVER_COMPANIES, async c =>
            (await get(`https://api.lever.co/v0/postings/${c}?mode=json`)).map((j: any): Row => ({
                externalId: `lever:${c}:${j.id}`, source: 'lever', title: j.text, company: c, location: j.categories?.location || '', url: j.hostedUrl, description: strip(j.descriptionPlain)
            })))
    },
    {
        name: 'ashby', run: () => perSlug(process.env.ASHBY_BOARDS, async b =>
            (await get(`https://api.ashbyhq.com/posting-api/job-board/${b}`)).jobs.map((j: any): Row => ({
                externalId: `ashby:${b}:${j.id}`, source: 'ashby', title: j.title, company: b, location: j.location || '', url: j.jobUrl, description: strip(j.descriptionPlain)
            })))
    },
];
import { Injectable, Logger } from '@nestjs/common';
import { mkdirSync, writeFileSync } from 'fs';
import { Job } from '../jobs/job.entity';
import { JobsService } from '../jobs/jobs.service';
import { loadProfile, Profile } from '../profile/profile';

export type ApplyResult = { ok: boolean; note: string };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function cvHtml(md: string) {
    const body = md.split('\n').map(l =>
        l.startsWith('### ') ? `<h3>${esc(l.slice(4))}</h3>` : l.startsWith('## ') ? `<h2>${esc(l.slice(3))}</h2>` :
            l.startsWith('# ') ? `<h1>${esc(l.slice(2))}</h1>` : l.startsWith('- ') ? `<li>${esc(l.slice(2))}</li>` : l.trim() ? `<p>${esc(l)}</p>` : '').join('');
    return `<html><body style="font-family:Arial,sans-serif;font-size:11pt;color:#111;line-height:1.4">
<style>h1{font-size:22pt;margin:0 0 4px}h2{font-size:12pt;border-bottom:1px solid #999;margin:16px 0 6px;color:#0b3d5c}h3{font-size:11pt;margin:10px 0 2px}li{margin-left:18px;display:list-item;list-style:disc}p{margin:2px 0}</style>${body}</body></html>`;
}

@Injectable()
export class SubmitterService {
    private log = new Logger('Submitter');
    private chain: Promise<unknown> = Promise.resolve();
    constructor(private jobs: JobsService) { }

    private async browser() {
        let pw: any;
        try { pw = require('playwright'); } catch { throw new Error('Playwright is not installed. In the api folder run: npm install, then npx playwright install chromium'); }
        return pw.chromium.launch({ headless: process.env.APPLY_HEADLESS !== 'false' });
    }

    async cvPdf(job: Job): Promise<Buffer> {
        const b = await this.browser();
        try {
            const page = await b.newPage();
            await page.setContent(cvHtml(job.tailoredCv || ''));
            return await page.pdf({ format: 'A4', margin: { top: '16mm', bottom: '16mm', left: '16mm', right: '16mm' } });
        } finally { await b.close(); }
    }

    /** Runs one application at a time. Never throws; the result is also written to the job's note and status. */
    apply(id: string): Promise<ApplyResult> {
        const run = this.chain.then(() => this.doApply(id)).catch(e => ({ ok: false, note: e.message } as ApplyResult));
        this.chain = run;
        return run;
    }

    private applyUrl(j: Job): string | null {
        if (j.source === 'lever') return j.url.replace(/\/+$/, '').replace(/\/apply$/, '') + '/apply';
        if (j.source === 'ashby') return j.url.replace(/\/+$/, '').replace(/\/application$/, '') + '/application';
        if (j.source === 'greenhouse') return j.url;
        return null;
    }

    private async finish(job: Job, status: 'applied' | 'needs_attention', note: string): Promise<ApplyResult> {
        await this.jobs.setNote(job.id, note, status);
        this.log.log(`${job.company} | ${job.title} | ${status} | ${note}`);
        return { ok: status === 'applied', note };
    }

    private valueFor(text: string, tag: string, p: Profile, job: Job): string | null {
        const t = text.toLowerCase();
        const [first, ...rest] = p.name.split(' ');
        const link = (re: RegExp) => (p.links || []).find(l => re.test(l));
        const url = (l?: string) => (l ? (l.startsWith('http') ? l : `https://${l}`) : null);
        if (tag === 'TEXTAREA') return /cover|letter|why|motivat|interest|tell us|message/.test(t) ? job.coverLetter : null;
        if (/first.?name|given.?name/.test(t)) return first;
        if (/last.?name|family|surname/.test(t)) return rest.join(' ') || first;
        if (/e-?mail/.test(t)) return p.email;
        if (/phone|mobile|tel/.test(t)) return p.phone || null;
        if (/linkedin/.test(t)) return url(link(/linkedin/));
        if (/github/.test(t)) return url(link(/github/));
        if (/website|portfolio|personal/.test(t)) return url(link(/github/));
        if (/current.*(company|employer)|employer/.test(t)) return p.experience[0]?.company || null;
        if (/location|city|where.*(based|located)/.test(t)) return (p.location || '').replace(/\s*\(.*\)/, '') || null;
        if (/(^|[^a-z])(full.?)?name/.test(t)) return p.name;
        return null;
    }

    private async doApply(id: string): Promise<ApplyResult> {
        const job = await this.jobs.get(id);
        if (!job) return { ok: false, note: 'Job not found' };
        const url = this.applyUrl(job);
        if (!url) return this.finish(job, 'needs_attention', `Postings from ${job.source} link out to the employer, so I can't fill them automatically. Your tailored CV and letter are ready: open the posting and apply by hand.`);
        if (!job.tailoredCv || !job.coverLetter) return this.finish(job, 'needs_attention', 'No tailored CV or letter yet. Press Tailor first.');
        await this.jobs.setNote(id, 'Applying…', 'applying');

        const p = loadProfile();
        const dry = process.env.APPLY_DRY_RUN !== 'false';
        mkdirSync('./data', { recursive: true });
        const cvPath = `./data/cv-${job.id}.pdf`;
        writeFileSync(cvPath, await this.cvPdf(job));
        const b = await this.browser();
        try {
            const page = await b.newPage({ viewport: { width: 1280, height: 1700 } });
            await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
            await page.waitForTimeout(3000);
            // Greenhouse often embeds the form in an iframe on the company's own site.
            const ctx: any = page.frames().find((f: any) => f !== page.mainFrame() && /greenhouse\.io|lever\.co|ashbyhq\.com/.test(f.url())) ?? page;

            let filled = 0; const missing: string[] = [];
            const inputs = ctx.locator('input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]):not([type=submit]), textarea');
            const n = await inputs.count();
            for (let i = 0; i < n; i++) {
                const el = inputs.nth(i);
                if (!(await el.isVisible().catch(() => false))) continue;
                const info = await el.evaluate((node: any) => ({
                    text: [node.labels?.[0]?.innerText, node.getAttribute('aria-label'), node.placeholder, node.name, node.id].filter(Boolean).join(' '),
                    tag: node.tagName, value: node.value, required: node.required || node.getAttribute('aria-required') === 'true'
                }));
                if (info.value) continue;
                const val = this.valueFor(info.text, info.tag, p, job);
                if (val) { await el.fill(val).then(() => filled++).catch(() => missing.push(info.text.slice(0, 50))); }
                else if (info.required) missing.push(info.text.replace(/\s+/g, ' ').trim().slice(0, 50) || 'unlabelled field');
            }
            const file = ctx.locator('input[type=file]');
            if (await file.count()) { await file.first().setInputFiles(cvPath).then(() => filled++).catch(() => missing.push('CV upload')); }
            await page.waitForTimeout(1500);
            await page.screenshot({ path: `./data/shot-${job.id}.png`, fullPage: true }).catch(() => null);

            if (missing.length) return this.finish(job, 'needs_attention', `Filled ${filled} fields. Needs your input: ${missing.join('; ')}. Open the posting to finish.`);
            if (await ctx.locator('.g-recaptcha:visible, .h-captcha:visible').count()) return this.finish(job, 'needs_attention', `Filled ${filled} fields, but the form has a CAPTCHA. Open the posting, solve it and submit.`);
            if (dry) return this.finish(job, 'needs_attention', `Dry run: filled ${filled} fields and uploaded your CV, but did not submit. Check the screenshot, then set APPLY_DRY_RUN=false in api/.env to submit for real.`);

            const submit = ctx.getByRole('button', { name: /submit/i }).last();
            if (!(await submit.count())) return this.finish(job, 'needs_attention', `Filled ${filled} fields but could not find a Submit button.`);
            await submit.click();
            await page.waitForTimeout(6000);
            const done = /thank you|application (has been )?(submitted|received)|we.?(ve| have) received/i;
            const ok = (await ctx.getByText(done).first().isVisible().catch(() => false)) || (await page.getByText(done).first().isVisible().catch(() => false));
            await page.screenshot({ path: `./data/shot-${job.id}.png`, fullPage: true }).catch(() => null);
            return ok ? this.finish(job, 'applied', `Submitted automatically (${filled} fields filled).`)
                : this.finish(job, 'needs_attention', 'Pressed Submit but saw no confirmation. Check the screenshot and your email before assuming it went through.');
        } finally { await b.close(); }
    }
}
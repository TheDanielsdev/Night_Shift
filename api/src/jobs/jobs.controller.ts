import { Controller, Get, NotFoundException, Param, Post, Query, Res } from '@nestjs/common';
import { existsSync } from 'fs';
import { resolve } from 'path';
import { loadProfile } from '../profile/profile';
import { SubmitterService } from '../tailor/submitter.service';
import { TailorService } from '../tailor/tailor.service';
import { JobsService } from './jobs.service';

const csv = (v?: string) => (v || '').split(',').map(s => s.trim()).filter(Boolean);

@Controller()
export class JobsController {
  constructor(private jobs: JobsService, private tailor: TailorService, private submitter: SubmitterService) { }

  @Get('jobs') list(@Query() q: { status?: string; source?: string; q?: string; limit?: string }) { return this.jobs.list({ ...q, limit: Number(q.limit) || 100 }); }
  @Get('stats') stats() { return this.jobs.stats(); }

  @Get('config') config() {
    const p = loadProfile();
    return {
      scoreModel: process.env.GROQ_SCORE_MODEL || 'openai/gpt-oss-20b', tailorModel: process.env.GROQ_TAILOR_MODEL || 'openai/gpt-oss-120b',
      minScore: Number(process.env.MIN_SCORE) || 75, batch: Number(process.env.BATCH) || 25,
      dryRun: process.env.APPLY_DRY_RUN !== 'false', telegram: !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID),
      slugs: { greenhouse: csv(process.env.GREENHOUSE_BOARDS), lever: csv(process.env.LEVER_COMPANIES), ashby: csv(process.env.ASHBY_BOARDS) },
      targets: p.targets, profile: { name: p.name, roles: p.experience.length, skills: p.skills.length },
    };
  }

  @Get('jobs/:id') async one(@Param('id') id: string) {
    const j = await this.jobs.get(id);
    if (!j) throw new NotFoundException();
    return j;
  }

  @Post('jobs/:id/tailor') async doTailor(@Param('id') id: string) {
    const j = await this.one(id);
    await this.tailor.tailor(j);
    if (['new', 'rejected', 'skipped', 'failed'].includes(j.status)) j.status = 'queued';
    return this.jobs.save(j);
  }

  // Tailors first if needed, then fills and (unless dry run) submits the form in the background.
  @Post('jobs/:id/apply') async apply(@Param('id') id: string) {
    const j = await this.one(id);
    j.status = 'applying'; j.applyNote = 'Starting…';
    await this.jobs.save(j);
    void (async () => {
      try {
        if (!j.tailoredCv || !j.coverLetter) { await this.tailor.tailor(j); await this.jobs.save(j); }
        await this.submitter.apply(id);
      } catch (e: any) { await this.jobs.setNote(id, `Failed: ${e.message}`, 'needs_attention'); }
    })();
    return j;
  }

  @Post('jobs/:id/approve') approve(@Param('id') id: string) { return this.jobs.setStatus(id, 'approved'); }
  @Post('jobs/:id/skip') skip(@Param('id') id: string) { return this.jobs.setStatus(id, 'skipped'); }
  @Post('jobs/:id/applied') applied(@Param('id') id: string) { return this.jobs.setStatus(id, 'applied'); }

  @Get('jobs/:id/cv.pdf') async pdf(@Param('id') id: string, @Res() res: any) {
    const j = await this.one(id);
    if (!j.tailoredCv) return res.status(404).send('Tailor the CV first.');
    try {
      const buf = await this.submitter.cvPdf(j);
      res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="CV - ${j.company.replace(/[^\w ]/g, '')}.pdf"` }).send(buf);
    } catch (e: any) { res.status(500).send(e.message); }
  }

  @Get('jobs/:id/screenshot') shot(@Param('id') id: string, @Res() res: any) {
    const f = `./data/shot-${id}.png`;
    if (!/^[0-9a-f-]{36}$/.test(id) || !existsSync(f)) return res.status(404).send('No screenshot yet.');
    res.sendFile(resolve(f));
  }
}
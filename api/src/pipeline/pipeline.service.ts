import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { GroqService } from '../ai/groq.service';
import { Job } from '../jobs/job.entity';
import { JobsService } from '../jobs/jobs.service';
import { loadProfile } from '../profile/profile';
import { TailorService } from '../tailor/tailor.service';
import { TelegramService } from '../telegram/telegram.service';

const ALIASES: Record<string, string[]> = {
  uk: ['uk', 'united kingdom', 'london', 'england', 'scotland', 'wales', 'manchester', 'edinburgh', 'bristol', 'cardiff', 'belfast'],
  germany: ['germany', 'deutschland', 'berlin', 'munich', 'münchen', 'hamburg', 'frankfurt', 'cologne', 'köln', 'stuttgart', 'düsseldorf'],
  netherlands: ['netherlands', 'amsterdam', 'rotterdam', 'utrecht', 'eindhoven', 'the hague'],
  canada: ['canada', 'toronto', 'vancouver', 'montreal', 'ottawa', 'calgary'],
  australia: ['australia', 'sydney', 'melbourne', 'brisbane', 'perth'],
};

@Injectable()
export class PipelineService implements OnApplicationBootstrap {
  private log = new Logger('Pipeline');
  private busy = false;
  constructor(private jobs: JobsService, private ai: GroqService, private tailor: TailorService, private tg: TelegramService) { }
  onApplicationBootstrap() { setTimeout(() => this.run(), 45000); }

  @Cron('*/10 * * * *')
  async run() {
    if (this.busy) return;
    this.busy = true;
    try {
      const p = loadProfile();
      const pass: string[] = [], badTitle: string[] = [], badPlace: string[] = [];
      for (const j of await this.jobs.newTitles()) {
        if (!this.passesKeywords(j.title, p.targets)) badTitle.push(j.id);
        else if (!this.passesLocation(j.location, p.targets.locations)) badPlace.push(j.id);
        else pass.push(j.id);
      }
      await this.jobs.rejectMany(badTitle, 'Title filter');
      await this.jobs.rejectMany(badPlace, 'Location filter');
      const batch = await this.jobs.byIds(pass.slice(0, Number(process.env.BATCH) || 25));
      this.log.log(`Filters rejected ${badTitle.length} by title and ${badPlace.length} by location. Scoring ${batch.length} of ${pass.length} candidates.`);
      for (const j of batch) {
        try { await this.handle(j); }
        catch (e: any) {
          if ([401, 403, 404].includes(e.status)) { this.log.error(`Groq setup problem (${e.status}): check GROQ_API_KEY and the model names. Stopping this run, jobs are not penalised.`); break; }
          j.attempts = (j.attempts || 0) + 1;
          if (j.attempts >= 3) j.status = 'failed';
          await this.jobs.save(j).catch(() => null);
          this.log.warn(`${j.company}: ${e.message}`);
        }
      }
    } finally { this.busy = false; }
  }

  private passesLocation(loc: string, targets: string[]) {
    const l = (loc || '').toLowerCase().trim();
    if (!l) return true;
    const terms = targets.filter(t => t.toLowerCase() !== 'remote').flatMap(t => ALIASES[t.toLowerCase()] ?? [t.toLowerCase()]);
    if (terms.some(t => new RegExp(`(^|[^a-z])${t}([^a-z]|$)`).test(l))) return true;
    if (/united states|\busa?\b|\bu\.s\./.test(l)) return false;
    return /remote|anywhere|worldwide|global|emea|europe/.test(l);
  }

  private passesKeywords(title: string, t: { titleKeywords: string[]; excludeKeywords: string[] }) {
    const x = title.toLowerCase();
    return t.titleKeywords.some(k => x.includes(k.toLowerCase())) && !t.excludeKeywords.some(k => x.includes(k.toLowerCase()));
  }

  private async handle(j: Job) {
    const p = loadProfile();
    const brief = JSON.stringify({ headline: p.headline, skills: p.skills, targets: p.targets, experience: p.experience.map(e => ({ role: e.role, company: e.company, period: e.period })) });
    const s = await this.ai.json<{ score: number; reason: string; blocker: boolean }>(process.env.GROQ_SCORE_MODEL || 'openai/gpt-oss-20b',
      'You screen jobs for one candidate. Return JSON {"score":0-100,"reason":"one sentence","blocker":boolean}. blocker is true only if location, visa sponsorship, seniority or required skills clearly make the role unrealistic. A fully remote role that does not restrict the candidate\'s country is not a blocker.',
      `CANDIDATE: ${brief}\n\nJOB: ${j.title} at ${j.company}, ${j.location}\n${j.description.slice(0, 3500)}`);
    j.matchScore = Math.round(s.score); j.matchReason = s.reason;
    this.log.log(`${j.company} | ${j.title} | ${j.matchScore}${s.blocker ? ' (blocker)' : ''} | ${s.reason}`);
    if (s.blocker || j.matchScore < (Number(process.env.MIN_SCORE) || 75)) { j.status = 'rejected'; await this.jobs.save(j); return; }
    await this.tailor.tailor(j);
    j.status = 'queued';
    await this.jobs.save(j);
    this.log.log(`Queued: ${j.company} | ${j.title}`);
    await this.tg.notify(j);
  }
}
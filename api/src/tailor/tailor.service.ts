import { Injectable } from '@nestjs/common';
import { GroqService } from '../ai/groq.service';
import { Job } from '../jobs/job.entity';
import { loadProfile, renderCv } from '../profile/profile';

@Injectable()
export class TailorService {
    constructor(private ai: GroqService) { }
    /** Writes job.tailoredCv and job.coverLetter from the master profile. The CV only ever contains verbatim profile bullets. */
    async tailor(j: Job): Promise<Job> {
        const p = loadProfile();
        const t = await this.ai.json<{ summary: string; skills: string[]; bulletIds: string[]; coverLetter: string }>(process.env.GROQ_TAILOR_MODEL || 'openai/gpt-oss-120b',
            'You tailor a CV for one job using ONLY the candidate profile. Never invent employers, skills, numbers or achievements. Return JSON {"summary":"2-3 sentences aimed at this job","skills":[subset of profile skills, most relevant first],"bulletIds":[ids of the most relevant profile bullets, at most 12],"coverLetter":"under 220 words, specific to the company and role, no cliches, only profile facts"}.',
            `PROFILE: ${JSON.stringify(p)}\n\nJOB: ${j.title} at ${j.company}, ${j.location}\n${(j.description || '').slice(0, 5000)}`);
        j.tailoredCv = renderCv(p, t);
        j.coverLetter = `${t.coverLetter}\n\n${p.name}`;
        return j;
    }
}
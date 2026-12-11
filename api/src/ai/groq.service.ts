import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
export class GroqError extends Error { constructor(public status: number, msg: string) { super(msg); } }

@Injectable()
export class GroqService implements OnModuleInit {
  private log = new Logger('Groq');

  // On startup, list the models your key can use and warn if the configured ones are missing.
  async onModuleInit() {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` } });
      if (!r.ok) return this.log.error(`Could not list models (${r.status}). Check GROQ_API_KEY in api/.env.`);
      const ids: string[] = ((await r.json()) as any).data.map((m: any) => m.id).sort();
      this.log.log(`Models available to your key: ${ids.join(', ')}`);
      const wanted: [string, string][] = [
        ['GROQ_SCORE_MODEL', process.env.GROQ_SCORE_MODEL || 'openai/gpt-oss-20b'],
        ['GROQ_TAILOR_MODEL', process.env.GROQ_TAILOR_MODEL || 'openai/gpt-oss-120b'],
      ];
      for (const [name, id] of wanted) if (!ids.includes(id)) this.log.error(`${name}=${id} is not available to your key. Set ${name} in api/.env to a model from the list above.`);
    } catch (e: any) { this.log.warn(`Model check skipped: ${e.message}`); }
  }

  async json<T>(model: string, system: string, user: string, tries = 4): Promise<T> {
    for (let i = 0; i < tries; i++) {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model, temperature: 0.2, response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
        }),
      });
      if (r.status === 429) { await sleep((Number(r.headers.get('retry-after')) || 5 * (i + 1)) * 1000); continue; }
      if (!r.ok) throw new GroqError(r.status, `Groq ${r.status}: ${(await r.text()).slice(0, 300)}`);
      const d: any = await r.json();
      return JSON.parse(d.choices[0].message.content) as T;
    }
    throw new GroqError(429, 'Groq rate limit not clearing');
  }
}
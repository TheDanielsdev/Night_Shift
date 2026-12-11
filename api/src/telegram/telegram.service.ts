import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Markup, Telegraf } from 'telegraf';
import { Job } from '../jobs/job.entity';
import { JobsService } from '../jobs/jobs.service';
import { SubmitterService } from '../tailor/submitter.service';


const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
@Injectable()
export class TelegramService implements OnModuleInit {
  private bot?: Telegraf;
  private log = new Logger('Telegram');
  constructor(private jobs: JobsService, private submitter: SubmitterService) { }
  onModuleInit() {
    if (!process.env.TELEGRAM_BOT_TOKEN) return this.log.warn('TELEGRAM_BOT_TOKEN missing, notifications off');
    const bot = (this.bot = new Telegraf(process.env.TELEGRAM_BOT_TOKEN));
    bot.start(ctx => ctx.reply(`Your chat id is ${ctx.chat.id}. Put it in TELEGRAM_CHAT_ID.`));
    bot.action(/^(approve|skip|applied):(.+)$/, async ctx => {
      const [, act, id] = ctx.match;
      const job = await this.jobs.get(id);
      if (!job) return ctx.answerCbQuery('Job not found');
      if (act === 'skip') { await this.jobs.setStatus(id, 'skipped'); await ctx.editMessageReplyMarkup(undefined); return ctx.answerCbQuery('Skipped'); }
      if (act === 'applied') { await this.jobs.setStatus(id, 'applied'); await ctx.editMessageReplyMarkup(undefined); return ctx.answerCbQuery('Marked as applied'); }
      await this.jobs.setStatus(id, 'approved');
      await ctx.answerCbQuery('Approved');
      await ctx.editMessageReplyMarkup(Markup.inlineKeyboard([[Markup.button.url('Open application', job.url)], [Markup.button.callback('I submitted it', `applied:${id}`)]]).reply_markup);
      await ctx.replyWithDocument({ source: Buffer.from(job.tailoredCv || ''), filename: `CV - ${job.company}.md` });
      await ctx.replyWithDocument({ source: Buffer.from(job.coverLetter || ''), filename: `Cover letter - ${job.company}.md` });
      void this.submitter.apply(id).then(r => ctx.reply(r.ok ? `Applied to ${job.company}.` : `${job.company}: ${r.note}`)).catch(() => null);
    });
    bot.launch().catch(e => this.log.error(e.message));
  }
  async notify(j: Job) {
    if (!this.bot || !process.env.TELEGRAM_CHAT_ID) return;
    const text = `<b>${esc(j.title)}</b>\n${esc(j.company)} · ${esc(j.location)} · ${esc(j.source)}\nMatch ${j.matchScore}/100\n${esc(j.matchReason || '')}`;
    await this.bot.telegram.sendMessage(process.env.TELEGRAM_CHAT_ID, text, {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([[Markup.button.callback('Approve', `approve:${j.id}`), Markup.button.callback('Skip', `skip:${j.id}`)], [Markup.button.url('View posting', j.url)]])
    });
  }
}
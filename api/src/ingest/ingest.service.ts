import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { JobsService } from '../jobs/jobs.service';
import { sources } from './sources';
@Injectable()
export class IngestService implements OnApplicationBootstrap {
  private log = new Logger('Ingest');
  constructor(private jobs: JobsService) { }
  onApplicationBootstrap() { setTimeout(() => this.run(), 3000); }
  @Cron(CronExpression.EVERY_30_MINUTES)
  async run() {
    for (const s of sources) {
      try { const rows = await s.run(); await this.jobs.insertNew(rows); this.log.log(`${s.name}: ${rows.length} fetched`); }
      catch (e: any) { this.log.warn(`${s.name} failed: ${e.message}`); }
    }
  }
}
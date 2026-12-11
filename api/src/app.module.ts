import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GroqService } from './ai/groq.service';
import { IngestService } from './ingest/ingest.service';
import { Job } from './jobs/job.entity';
import { JobsController } from './jobs/jobs.controller';
import { JobsService } from './jobs/jobs.service';
import { PipelineService } from './pipeline/pipeline.service';
import { SubmitterService } from './tailor/submitter.service';
import { TailorService } from './tailor/tailor.service';
import { TelegramService } from './telegram/telegram.service';
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), ScheduleModule.forRoot(),
  TypeOrmModule.forRoot({ type: 'postgres', url: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' || process.env.DATABASE_URL?.includes('localhost') ? false : { rejectUnauthorized: false }, autoLoadEntities: true, synchronize: true }),
  TypeOrmModule.forFeature([Job])],
  controllers: [JobsController],
  providers: [JobsService, GroqService, TailorService, SubmitterService, IngestService, PipelineService, TelegramService],
})
export class AppModule { }
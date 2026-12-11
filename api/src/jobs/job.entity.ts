import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
export type JobStatus = 'new' | 'rejected' | 'queued' | 'approved' | 'skipped' | 'applied' | 'failed' | 'applying' | 'needs_attention';
@Entity()
export class Job {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index({ unique: true }) @Column() externalId: string;
  @Column() source: string;
  @Column() title: string;
  @Column() company: string;
  @Column({ default: '' }) location: string;
  @Column() url: string;
  @Column({ type: 'text', default: '' }) description: string;
  @Index() @Column({ default: 'new' }) status: JobStatus;
  @Column({ type: 'int', nullable: true }) matchScore: number | null;
  @Column({ type: 'text', nullable: true }) matchReason: string | null;
  @Column({ type: 'text', nullable: true }) tailoredCv: string | null;
  @Column({ type: 'text', nullable: true }) coverLetter: string | null;
  @Column({ type: 'text', nullable: true }) applyNote: string | null;
  @Column({ type: 'int', default: 0 }) attempts: number;
  @CreateDateColumn() createdAt: Date;
}
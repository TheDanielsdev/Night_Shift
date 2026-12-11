import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Job, JobStatus } from './job.entity';
@Injectable()
export class JobsService {
  constructor(@InjectRepository(Job) private repo: Repository<Job>) { }
  async insertNew(rows: Partial<Job>[]) {
    for (let i = 0; i < rows.length; i += 200)
      await this.repo.createQueryBuilder().insert().values(rows.slice(i, i + 200)).orIgnore().execute();
  }
  next(status: JobStatus, take: number) { return this.repo.find({ where: { status }, order: { createdAt: 'DESC' }, take }); }
  get(id: string) { return this.repo.findOneBy({ id }); }
  newTitles() { return this.repo.find({ select: { id: true, title: true, location: true }, where: { status: 'new' }, order: { createdAt: 'DESC' }, take: 20000 }); }
  byIds(ids: string[]) { return ids.length ? this.repo.findBy({ id: In(ids) }) : Promise.resolve([] as Job[]); }
  async rejectMany(ids: string[], reason: string) {
    for (let i = 0; i < ids.length; i += 500) await this.repo.update({ id: In(ids.slice(i, i + 500)) }, { status: 'rejected', matchReason: reason });
  }
  save(j: Job) { return this.repo.save(j); }
  async setStatus(id: string, status: JobStatus) { await this.repo.update(id, { status }); return this.get(id); }
  async setNote(id: string, note: string, status?: JobStatus) { await this.repo.update(id, status ? { applyNote: note, status } : { applyNote: note }); }

  // Light rows for lists (no description or documents). status may be comma separated.
  list(f: { status?: string; source?: string; q?: string; limit?: number }) {
    const qb = this.repo.createQueryBuilder('j').select(['j.id', 'j.title', 'j.company', 'j.location', 'j.source', 'j.url', 'j.status', 'j.matchScore', 'j.matchReason', 'j.applyNote', 'j.createdAt']);
    if (f.status) qb.andWhere('j.status IN (:...st)', { st: f.status.split(',').map(s => s.trim()).filter(Boolean) });
    if (f.source) qb.andWhere('j.source = :src', { src: f.source });
    if (f.q) qb.andWhere('(j.title ILIKE :q OR j.company ILIKE :q OR j.location ILIKE :q)', { q: `%${f.q}%` });
    return qb.orderBy('j.matchScore', 'DESC', 'NULLS LAST').addOrderBy('j.createdAt', 'DESC').limit(Math.min(f.limit || 100, 500)).getMany();
  }

  async stats() {
    const rows = await this.repo.createQueryBuilder('j').select('j.status', 'status').addSelect('COUNT(*)', 'n').groupBy('j.status').getRawMany();
    const byStatus: Record<string, number> = Object.fromEntries(rows.map(r => [r.status, Number(r.n)]));
    const total = Object.values(byStatus).reduce((a, b) => a + b, 0);
    const ss = await this.repo.createQueryBuilder('j').select('j.source', 'source').addSelect('j.status', 'status').addSelect('COUNT(*)', 'n').groupBy('j.source').addGroupBy('j.status').getRawMany();
    const map: Record<string, Record<string, number>> = {};
    for (const r of ss) (map[r.source] ||= {})[r.status] = Number(r.n);
    const bySource = Object.entries(map).map(([name, st]) => ({ name, n: Object.values(st).reduce((a, b) => a + b, 0), byStatus: st })).sort((a, b) => b.n - a.n);
    const loc = await this.repo.createQueryBuilder('j').select('j.location', 'name').addSelect('COUNT(*)', 'n').where("j.status IN ('queued','approved','applying','applied','needs_attention')").groupBy('j.location').orderBy('n', 'DESC').limit(4).getRawMany();
    const byLocation = loc.map(x => ({ name: x.name || 'Unknown', n: Number(x.n) }));
    const kept = await this.repo.find({ select: { createdAt: true }, where: { status: In(['queued', 'approved', 'applying', 'applied', 'needs_attention']) }, take: 3000 });
    const heat = Array.from({ length: 4 }, () => Array(7).fill(0));
    for (const k of kept) heat[Math.floor(k.createdAt.getUTCHours() / 6)][(k.createdAt.getUTCDay() + 6) % 7]++;
    return { total, byStatus, bySource, byLocation, heat };
  }
}
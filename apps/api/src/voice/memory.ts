import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { PREFIX, RedisService } from "../redis/redis.service";
import { strength, type Learned } from "./learning";

export type Kind = "phrase" | "fix" | "habit" | "note" | "unknown";
export type Entry = Learned & { id: string; kind: string; uses: number };

export interface Memory {
  list(userId: string, kind?: Kind): Promise<Entry[]>;
  learn(userId: string, kind: Kind, key: string, value: string, gain: number): Promise<void>;
  forget(userId: string, id?: string): Promise<void>;
}

const CAP: Record<Kind, number> = { phrase: 500, fix: 200, habit: 200, note: 30, unknown: 100 };

@Injectable()
export class VoiceMemoryStore implements Memory {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string, kind?: Kind) {
    return this.prisma.voiceMemory.findMany({
      where: { userId, kind },
      orderBy: { usedAt: "desc" },
      take: 1000,
      select: { id: true, kind: true, key: true, value: true, weight: true, uses: true, usedAt: true },
    });
  }

  async learn(userId: string, kind: Kind, key: string, value: string, gain: number) {
    const where = { userId_kind_key: { userId, kind, key } };
    const was = await this.prisma.voiceMemory.findUnique({ where });
    if (was) {
      const now = strength(was);
      // A different meaning for the same words replaces the old one only when it is taught on purpose.
      if (was.value !== value && gain < 2 && now > 1) return;
      const weight = was.value === value ? Math.min(10, now + gain) : gain;
      if (weight <= 0) await this.prisma.voiceMemory.deleteMany({ where: { id: was.id } });
      else await this.prisma.voiceMemory.updateMany({ where: { id: was.id }, data: { value, weight, uses: { increment: 1 }, usedAt: new Date() } });
      return;
    }
    if (gain <= 0) return;
    await this.prisma.voiceMemory.createMany({ data: [{ userId, kind, key, value, weight: gain }], skipDuplicates: true });
    const extra = await this.prisma.voiceMemory.findMany({ where: { userId, kind }, orderBy: { usedAt: "desc" }, skip: CAP[kind], select: { id: true } });
    if (extra.length) await this.prisma.voiceMemory.deleteMany({ where: { id: { in: extra.map((e) => e.id) } } });
  }

  async forget(userId: string, id?: string) {
    await this.prisma.voiceMemory.deleteMany({ where: { userId, id } });
  }
}

export interface Talks<T> {
  get(userId: string): Promise<T | null>;
  put(userId: string, talk: T): Promise<void>;
  /** True once per key: a confirmation cannot run twice. */
  once(key: string): Promise<boolean>;
}

const TTL = 5 * 60_000;

/** The running conversation of each user, for a few minutes. */
@Injectable()
export class TalkStore<T = unknown> implements Talks<T> {
  private readonly local = new Map<string, { v: string; until: number }>();
  constructor(private readonly redis: RedisService) {}

  private sweep() {
    const now = Date.now();
    for (const [k, e] of this.local) if (e.until < now) this.local.delete(k);
  }

  async get(userId: string): Promise<T | null> {
    const k = `${PREFIX}voice:talk:${userId}`;
    let raw: string | null | undefined;
    try {
      raw = this.redis.state() === "up" ? await this.redis.client!.get(k) : undefined;
    } catch {
      raw = undefined;
    }
    if (raw === undefined) {
      this.sweep();
      raw = this.local.get(k)?.v;
    }
    return raw ? (JSON.parse(raw) as T) : null;
  }

  async put(userId: string, talk: T) {
    const k = `${PREFIX}voice:talk:${userId}`;
    const v = JSON.stringify(talk);
    try {
      if (this.redis.state() === "up") {
        await this.redis.client!.set(k, v, "PX", TTL);
        return;
      }
    } catch {
      /* keep it here */
    }
    this.sweep();
    this.local.set(k, { v, until: Date.now() + TTL });
  }

  async once(key: string) {
    if (this.redis.state() === "up") return this.redis.claim(`voice:${key}`, TTL);
    this.sweep();
    if (this.local.has(key)) return false;
    this.local.set(key, { v: "1", until: Date.now() + TTL });
    return true;
  }
}

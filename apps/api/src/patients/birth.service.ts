import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

const EVERY_MS = 6 * 60 * 60_000;

/** Birthdays: moves `age_years` on for patients with a birth date. Safe to run on several servers at once. */
@Injectable()
export class BirthService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(BirthService.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    void this.run();
    this.timer = setInterval(() => void this.run(), EVERY_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** `updated_at` stays: nobody edited the patient, and sync compares it. */
  async run(): Promise<number> {
    try {
      return await this.prisma.$executeRaw`
        UPDATE patients SET age_years = date_part('year', age((now() AT TIME ZONE 'Asia/Dhaka')::date, birth_date))::int
        WHERE birth_date IS NOT NULL
          AND age_years IS DISTINCT FROM date_part('year', age((now() AT TIME ZONE 'Asia/Dhaka')::date, birth_date))::int`;
    } catch (err) {
      this.log.warn(`Ages not updated: ${err instanceof Error ? err.message : err}`);
      return 0;
    }
  }
}

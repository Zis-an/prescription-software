import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { User } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { loadDgdaRows } from "./dgda-loader";

const BATCH = 200;

@Injectable()
export class DgdaSyncService {
  private readonly log = new Logger(DgdaSyncService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Upsert DGDA pack into `medicines`. Preserves boostScore / searchRank / isActive
   * for rows admins already tuned.
   */
  async syncFromPack(actor: User, opts?: { limit?: number }) {
    const loaded = loadDgdaRows(opts?.limit);
    if (!loaded.file) {
      throw new ServiceUnavailableException(
        "DGDA pack not found. Run scripts/import-dgda-medicines.py or set DGDA_DRUGS_PATH."
      );
    }
    if (!loaded.rows.length) {
      return {
        ok: true,
        file: loaded.file,
        totalInFile: loaded.totalInFile,
        processed: 0,
        created: 0,
        updated: 0,
      };
    }

    let created = 0;
    let updated = 0;

    for (let i = 0; i < loaded.rows.length; i += BATCH) {
      const chunk = loaded.rows.slice(i, i + BATCH);
      const externalIds = chunk.map((r) => r.externalId);
      const existing = await this.prisma.medicine.findMany({
        where: { externalId: { in: externalIds } },
        select: { id: true, externalId: true },
      });
      const byExt = new Map(existing.map((m) => [m.externalId!, m.id]));

      for (const row of chunk) {
        const foundId = byExt.get(row.externalId);
        if (foundId) {
          await this.prisma.medicine.update({
            where: { id: foundId },
            data: {
              brand: row.brand,
              generic: row.generic,
              strength: row.strength,
              form: row.form,
              company: row.company,
              dar: row.dar,
              system: row.system,
              useFor: row.useFor,
              priceBdt: row.priceBdt,
              // ranking + isActive intentionally untouched
            },
          });
          updated += 1;
        } else {
          await this.prisma.medicine.create({
            data: {
              externalId: row.externalId,
              brand: row.brand,
              generic: row.generic,
              strength: row.strength,
              form: row.form,
              company: row.company,
              dar: row.dar,
              system: row.system,
              useFor: row.useFor,
              priceBdt: row.priceBdt,
              searchRank: 1000,
              boostScore: 0,
              isActive: true,
            },
          });
          created += 1;
        }
      }
    }

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        action: "medicine.dgda.sync",
        entityType: "Medicine",
        entityId: null,
        meta: {
          file: loaded.file,
          totalInFile: loaded.totalInFile,
          processed: loaded.rows.length,
          created,
          updated,
          limit: opts?.limit ?? null,
        },
      },
    });

    this.log.log(
      `DGDA sync: created=${created} updated=${updated} from ${loaded.file}`
    );

    return {
      ok: true,
      file: loaded.file,
      totalInFile: loaded.totalInFile,
      processed: loaded.rows.length,
      created,
      updated,
    };
  }
}

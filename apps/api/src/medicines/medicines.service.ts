import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Prisma, User } from "@prisma/client";
import {
  loadEffectiveOrgControls,
  loadOrgControls,
  sponsorCompanyForDoctor,
} from "../org/org.module";
import { PrismaService } from "../prisma/prisma.service";
import {
  BulkRankingDto,
  DoctorPrefsDto,
  SearchQueryDto,
  UpdateRankingDto,
} from "./dto/medicine.dto";

function normalizeDiscipline(raw?: string | null): string {
  const d = (raw || "general").trim().toLowerCase().slice(0, 64);
  return d || "general";
}

function companyMatchScore(company: string | null | undefined, needle: string): number {
  if (!needle) return 0;
  const c = String(company || "").trim().toLowerCase();
  if (!c) return 0;
  const n = needle.toLowerCase();
  if (c === n) return 2;
  if (c.includes(n) || n.includes(c)) return 1;
  return 0;
}

@Injectable()
export class MedicinesService {
  constructor(private readonly prisma: PrismaService) {}

  async search(
    query: SearchQueryDto,
    doctorId?: string | null,
    user?: User | null
  ) {
    const controls = user
      ? await loadEffectiveOrgControls(this.prisma, user)
      : await loadOrgControls(this.prisma);
    if (!controls.medicineSearchEnabled) {
      throw new ServiceUnavailableException(
        "Medicine search is temporarily locked by Super Admin or your clinic plan"
      );
    }

    const limit = Math.min(query.limit ?? 40, 100);
    const q = (query.q || "").trim();
    const blocked = controls.searchBlocklist.some(
      (term) => term && q.toLowerCase().includes(term.toLowerCase())
    );
    if (blocked) {
      return [];
    }

    const where: Record<string, unknown> = { isActive: true };
    if (query.system) where.system = query.system;
    if (q) {
      where.OR = [
        { brand: { contains: q, mode: "insensitive" } },
        { generic: { contains: q, mode: "insensitive" } },
        { company: { contains: q, mode: "insensitive" } },
        { dar: { contains: q, mode: "insensitive" } },
        { externalId: { contains: q, mode: "insensitive" } },
      ];
    }

    const boundCompany = doctorId
      ? sponsorCompanyForDoctor(controls, doctorId)
      : "";

    const take = Math.min(limit * 3, 200);
    const [rows, sponsoredRows] = await Promise.all([
      this.prisma.medicine.findMany({
        where,
        orderBy: [{ boostScore: "desc" }, { searchRank: "asc" }, { brand: "asc" }],
        take,
      }),
      // Ensure bound-company matches enter the pool even if global boost is low.
      boundCompany && q
        ? this.prisma.medicine.findMany({
            where: {
              isActive: true,
              ...(query.system ? { system: query.system } : {}),
              company: { contains: boundCompany, mode: "insensitive" },
              OR: [
                { brand: { contains: q, mode: "insensitive" } },
                { generic: { contains: q, mode: "insensitive" } },
                { company: { contains: q, mode: "insensitive" } },
                { dar: { contains: q, mode: "insensitive" } },
                { externalId: { contains: q, mode: "insensitive" } },
              ],
            },
            orderBy: [{ boostScore: "desc" }, { searchRank: "asc" }, { brand: "asc" }],
            take: Math.min(limit, 40),
          })
        : Promise.resolve([]),
    ]);

    const byId = new Map<string, (typeof rows)[number]>();
    for (const m of [...sponsoredRows, ...rows]) byId.set(m.id, m);
    let filtered = [...byId.values()];

    if (controls.searchBlocklist.length) {
      filtered = filtered.filter((m) => {
        const hay = `${m.brand} ${m.generic} ${m.company || ""}`.toLowerCase();
        return !controls.searchBlocklist.some(
          (term) => term && hay.includes(term.toLowerCase())
        );
      });
    }

    if (doctorId || boundCompany) {
      const discipline = normalizeDiscipline(query.discipline);
      const prefs = doctorId
        ? await this.prisma.doctorMedicinePref.findUnique({
            where: {
              doctorId_discipline: { doctorId, discipline },
            },
          })
        : null;
      const fav = new Set(prefs?.favorites || []);
      const recent = new Set(prefs?.recent || []);
      filtered = [...filtered].sort((a, b) => {
        const sponsorDelta =
          companyMatchScore(b.company, boundCompany) -
          companyMatchScore(a.company, boundCompany);
        if (sponsorDelta !== 0) return sponsorDelta;
        const prefScore = (id: string) =>
          (fav.has(id) ? 2 : 0) + (recent.has(id) ? 1 : 0);
        const prefDelta = prefScore(b.id) - prefScore(a.id);
        if (prefDelta !== 0) return prefDelta;
        if (b.boostScore !== a.boostScore) return b.boostScore - a.boostScore;
        if (a.searchRank !== b.searchRank) return a.searchRank - b.searchRank;
        return a.brand.localeCompare(b.brand);
      });
    }

    return filtered.slice(0, limit);
  }

  async getPrefs(doctorId: string, disciplineRaw?: string) {
    const discipline = normalizeDiscipline(disciplineRaw);
    const row = await this.prisma.doctorMedicinePref.findUnique({
      where: { doctorId_discipline: { doctorId, discipline } },
    });
    return {
      discipline,
      favorites: row?.favorites || [],
      recent: row?.recent || [],
      lastUsed: (row?.lastUsed as Record<string, unknown>) || {},
    };
  }

  async putPrefs(doctorId: string, dto: DoctorPrefsDto) {
    const discipline = normalizeDiscipline(dto.discipline);
    const favorites = [...new Set((dto.favorites || []).map(String))].slice(0, 40);
    const recent = [...new Set((dto.recent || []).map(String))].slice(0, 24);
    const lastUsed = (
      dto.lastUsed && typeof dto.lastUsed === "object" ? dto.lastUsed : {}
    ) as Prisma.InputJsonValue;

    const row = await this.prisma.doctorMedicinePref.upsert({
      where: { doctorId_discipline: { doctorId, discipline } },
      create: {
        doctorId,
        discipline,
        favorites,
        recent,
        lastUsed,
      },
      update: {
        favorites,
        recent,
        lastUsed,
      },
    });

    return {
      discipline: row.discipline,
      favorites: row.favorites,
      recent: row.recent,
      lastUsed: (row.lastUsed as Record<string, unknown>) || {},
    };
  }

  async listForAdmin(q?: string, take = 100, skip = 0, active?: boolean) {
    const where: Record<string, unknown> = {};
    if (typeof active === "boolean") where.isActive = active;
    if (q) {
      where.OR = [
        { brand: { contains: q, mode: "insensitive" as const } },
        { generic: { contains: q, mode: "insensitive" as const } },
        { company: { contains: q, mode: "insensitive" as const } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.medicine.count({ where }),
      this.prisma.medicine.findMany({
        where,
        orderBy: [{ boostScore: "desc" }, { searchRank: "asc" }, { brand: "asc" }],
        take,
        skip,
      }),
    ]);

    return { total, items };
  }

  async updateRanking(actor: User, id: string, dto: UpdateRankingDto) {
    const existing = await this.prisma.medicine.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Medicine not found");

    const updated = await this.prisma.medicine.update({
      where: { id },
      data: {
        boostScore: dto.boostScore,
        searchRank: dto.searchRank,
        isActive: dto.isActive,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        action:
          typeof dto.isActive === "boolean"
            ? dto.isActive
              ? "medicine.unlock"
              : "medicine.lock"
            : "medicine.ranking",
        entityType: "Medicine",
        entityId: id,
        meta: dto as object,
      },
    });

    return updated;
  }

  async bulkRanking(actor: User, dto: BulkRankingDto) {
    const results = [];
    for (const item of dto.items) {
      const updated = await this.prisma.medicine.update({
        where: { id: item.id },
        data: {
          boostScore: item.boostScore,
          searchRank: item.searchRank,
        },
      });
      results.push(updated);
    }

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        action: "medicine.ranking.bulk",
        entityType: "Medicine",
        entityId: null,
        meta: { count: dto.items.length },
      },
    });

    return results;
  }

  stats() {
    return this.prisma.medicine.groupBy({
      by: ["system"],
      _count: { _all: true },
    });
  }
}

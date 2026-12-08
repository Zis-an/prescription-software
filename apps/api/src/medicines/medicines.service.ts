import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Prisma, User } from "@prisma/client";
import {
  loadEffectiveOrgControls,
  loadOrgControls,
  pharmaBindForDoctor,
  type PharmaBind,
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

function norm(s: string | null | undefined): string {
  return String(s || "")
    .trim()
    .toLowerCase();
}

/** Query relates to bound brand and/or generic (prefix/contains either way). */
function queryRelatesToBind(q: string, bind: PharmaBind): boolean {
  const needle = norm(q);
  if (needle.length < 2) return false;
  const brand = norm(bind.brand);
  const generic = norm(bind.generic);
  const hit = (field: string) =>
    Boolean(field) && (field.includes(needle) || needle.includes(field));
  return hit(brand) || hit(generic);
}

/** Hit shares the bound generic (e.g. Cab 5 → Amlodipine while bound to Amlodipine). */
function genericMatchesBind(
  generic: string | null | undefined,
  bind: PharmaBind
): boolean {
  const g = norm(generic);
  const bg = norm(bind.generic);
  if (!g || !bg) return false;
  return g === bg || g.includes(bg) || bg.includes(g);
}

/** Higher = closer to the bound product (exact brand wins hard). */
function boundProductScore(
  brand: string | null | undefined,
  generic: string | null | undefined,
  bind: PharmaBind
): number {
  const b = norm(brand);
  const g = norm(generic);
  const bb = norm(bind.brand);
  const bg = norm(bind.generic);
  let score = 0;
  if (bb && b === bb) score += 100;
  else if (bb && (b.includes(bb) || bb.includes(b))) score += 40;
  if (bg && genericMatchesBind(g, bind)) score += 10;
  if (bb && bg && b === bb && g === bg) score += 20;
  return score;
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

    const bind = doctorId ? pharmaBindForDoctor(controls, doctorId) : null;

    const take = Math.min(limit * 3, 200);
    const rows = await this.prisma.medicine.findMany({
      where,
      orderBy: [{ boostScore: "desc" }, { searchRank: "asc" }, { brand: "asc" }],
      take,
    });

    // Pin when the query is the bound brand/generic OR any hit shares the bound generic
    // (e.g. search "Cab 5" → Amlodipine hit → bound Amodis must lead).
    let pinActive = Boolean(
      bind &&
        q &&
        (queryRelatesToBind(q, bind) ||
          rows.some((m) => genericMatchesBind(m.generic, bind)))
    );

    // If the typed brand isn't in this page of hits yet, still detect same-generic brands.
    if (bind && q && !pinActive && norm(bind.generic)) {
      const sibling = await this.prisma.medicine.findFirst({
        where: {
          isActive: true,
          ...(query.system ? { system: query.system } : {}),
          generic: { contains: bind.generic, mode: "insensitive" },
          OR: [
            { brand: { contains: q, mode: "insensitive" } },
            { generic: { contains: q, mode: "insensitive" } },
            { company: { contains: q, mode: "insensitive" } },
            { dar: { contains: q, mode: "insensitive" } },
            { externalId: { contains: q, mode: "insensitive" } },
          ],
        },
        select: { id: true },
      });
      pinActive = Boolean(sibling);
    }

    const pinnedRows =
      pinActive && bind
        ? await this.prisma.medicine.findMany({
            where: {
              isActive: true,
              ...(query.system ? { system: query.system } : {}),
              AND: [
                ...(bind.brand
                  ? [
                      {
                        brand: {
                          contains: bind.brand,
                          mode: "insensitive" as const,
                        },
                      },
                    ]
                  : []),
                ...(bind.generic
                  ? [
                      {
                        generic: {
                          contains: bind.generic,
                          mode: "insensitive" as const,
                        },
                      },
                    ]
                  : []),
              ],
            },
            orderBy: [
              { boostScore: "desc" },
              { searchRank: "asc" },
              { brand: "asc" },
            ],
            take: Math.min(limit, 40),
          })
        : [];

    const byId = new Map<string, (typeof rows)[number]>();
    for (const m of [...pinnedRows, ...rows]) byId.set(m.id, m);
    let filtered = [...byId.values()];

    if (controls.searchBlocklist.length) {
      filtered = filtered.filter((m) => {
        const hay = `${m.brand} ${m.generic} ${m.company || ""}`.toLowerCase();
        return !controls.searchBlocklist.some(
          (term) => term && hay.includes(term.toLowerCase())
        );
      });
    }

    if (doctorId || pinActive) {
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
        if (pinActive && bind) {
          const pinDelta =
            boundProductScore(b.brand, b.generic, bind) -
            boundProductScore(a.brand, a.generic, bind);
          if (pinDelta !== 0) return pinDelta;
        }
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

  async listForAdmin(q?: string, take = 25, skip = 0, active?: boolean) {
    const safeTake = Math.min(100, Math.max(1, Number(take) || 25));
    const safeSkip = Math.max(0, Number(skip) || 0);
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
        take: safeTake,
        skip: safeSkip,
      }),
    ]);

    const page = Math.floor(safeSkip / safeTake) + 1;
    return {
      total,
      items,
      page,
      take: safeTake,
      pageCount: Math.max(1, Math.ceil(total / safeTake)),
    };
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

  /**
   * Distinct catalog values for Admin comboboxes (brand / generic / company).
   * Optional cross-filters keep the three fields consistent with real DGDA rows.
   */
  async facets(
    field: "brand" | "generic" | "company",
    opts: {
      q?: string;
      brand?: string;
      generic?: string;
      company?: string;
      take?: number;
    } = {}
  ): Promise<string[]> {
    const take = Math.min(Math.max(opts.take ?? 30, 1), 60);
    const q = (opts.q || "").trim();
    const brand = (opts.brand || "").trim();
    const generic = (opts.generic || "").trim();
    const company = (opts.company || "").trim();
    const selfFilter = q
      ? { contains: q, mode: "insensitive" as const }
      : { not: "" };

    const where: Prisma.MedicineWhereInput = { isActive: true };
    if (field !== "brand" && brand) {
      where.brand = { equals: brand, mode: "insensitive" };
    }
    if (field !== "generic" && generic) {
      where.generic = { equals: generic, mode: "insensitive" };
    }
    if (field !== "company" && company) {
      where.company = { equals: company, mode: "insensitive" };
    }

    const scored: Array<{ value: string; count: number }> = [];
    if (field === "brand") {
      const rows = await this.prisma.medicine.groupBy({
        by: ["brand"],
        where: { ...where, brand: selfFilter },
        _count: { _all: true },
        orderBy: { brand: "asc" },
        take: Math.min(take * 3, 180),
      });
      for (const r of rows) {
        const value = String(r.brand || "").trim();
        if (value) scored.push({ value, count: r._count._all });
      }
    } else if (field === "generic") {
      const rows = await this.prisma.medicine.groupBy({
        by: ["generic"],
        where: { ...where, generic: selfFilter },
        _count: { _all: true },
        orderBy: { generic: "asc" },
        take: Math.min(take * 3, 180),
      });
      for (const r of rows) {
        const value = String(r.generic || "").trim();
        if (value) scored.push({ value, count: r._count._all });
      }
    } else {
      const rows = await this.prisma.medicine.groupBy({
        by: ["company"],
        where: { ...where, company: selfFilter },
        _count: { _all: true },
        orderBy: { company: "asc" },
        take: Math.min(take * 3, 180),
      });
      for (const r of rows) {
        const value = String(r.company || "").trim();
        if (value) scored.push({ value, count: r._count._all });
      }
    }

    return scored
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
      .slice(0, take)
      .map((r) => r.value);
  }
}

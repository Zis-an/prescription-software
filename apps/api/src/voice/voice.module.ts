import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Module, Param, Post, Req, ServiceUnavailableException, UseGuards } from "@nestjs/common";
import { Role, type User } from "@prisma/client";
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsObject, IsOptional, IsString, IsUUID, MaxLength, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { clinicDay } from "../appointments/follow-up";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { RateLimiter } from "../common/rate-limit";
import { assertFeature } from "../org/feature-locks";
import { loadEffectiveOrgControls } from "../org/org.module";
import { patientWhereFor } from "../patients/patient-access";
import { PrismaService } from "../prisma/prisma.service";
import type { Person } from "./actions";
import { speakable } from "./bangla";
import { commandsFor, CREDITS, voiceRole } from "./commands";
import { Conversation, type Reply, type Talk } from "./conversation";
import { apiAs, engine, engineUrl, EngineDown, localThink, NeedLocal, serverThink, type Health } from "./engine";
import { strength, TRUSTED } from "./learning";
import { TalkStore, VoiceMemoryStore } from "./memory";

class PressDto {
  @IsUUID() turn!: string;
  @IsString() @MaxLength(80) answer!: string;
}

class PadNameDto {
  @IsString() @MaxLength(48) id!: string;
  @IsString() @MaxLength(80) title!: string;
}

class TurnDto {
  /** 16 kHz mono WAV, base64. */
  @IsOptional() @IsString() @MaxLength(1_500_000) audio?: string;
  @IsOptional() @IsString() @MaxLength(400) text?: string;
  /** Only act when the sentence opens with the assistant's name. */
  @IsOptional() @IsBoolean() wake?: boolean;
  @IsOptional() @IsUUID() chamberId?: string;
  @IsOptional() @IsUUID() patientId?: string;
  @IsOptional() @IsBoolean() editor?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(24) @ValidateNested({ each: true }) @Type(() => PadNameDto) lists?: PadNameDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(32) @ValidateNested({ each: true }) @Type(() => PadNameDto) forms?: PadNameDto[];
  /** "local": the models run on the user's computer, and `computed` carries their answers. */
  @IsOptional() @IsIn(["server", "local"]) engine?: "server" | "local";
  @IsOptional() @IsArray() @ArrayMaxSize(4) @IsObject({ each: true }) computed?: Record<string, unknown>[];
  @IsOptional() @ValidateNested() @Type(() => PressDto) press?: PressDto;
}

class TeachDto {
  @IsOptional() @IsUUID() turn?: string;
  @IsOptional() @IsString() @MaxLength(40) code?: string;
  @IsOptional() @IsBoolean() wrong?: boolean;
  @IsOptional() @IsString() @MaxLength(400) heard?: string;
  @IsOptional() @IsString() @MaxLength(400) meant?: string;
}

class SpeakDto {
  @IsString() @MaxLength(600) text!: string;
}

type Authed = { user: User; headers: { authorization?: string }; socket: { localPort?: number } };

const PERSON = { id: true, name: true, nameBn: true, ageYears: true, phone: true } as const;
const DOWN = "ভয়েস সহকারী এখন চালু নেই। একটু পরে চেষ্টা করুন।";

@Injectable()
class VoiceService {
  private health: { at: number; v: Health | null } = { at: 0, v: null };
  private brandList: { at: number; v: string[] } = { at: 0, v: [] };

  constructor(private readonly prisma: PrismaService, private readonly memory: VoiceMemoryStore, private readonly talks: TalkStore<Talk>) {}

  async server(): Promise<Health | null> {
    if (!engineUrl()) return null;
    if (Date.now() - this.health.at < 10_000) return this.health.v;
    const v = await engine<Health>("/health", undefined, 1500).catch(() => null);
    this.health = { at: Date.now(), v: v?.service === "clinical-os-voice" ? v : null };
    return this.health.v;
  }

  private async brands() {
    if (Date.now() - this.brandList.at > 3_600_000 || !this.brandList.v.length) {
      const rows = await this.prisma.medicine.groupBy({ by: ["brand"], where: { isActive: true } });
      this.brandList = { at: Date.now(), v: rows.map((r) => r.brand) };
    }
    return this.brandList.v;
  }

  talk(req: Authed, local?: unknown[]) {
    const u = req.user;
    const role = voiceRole(u.role);
    if (!role) throw new ForbiddenException();
    return new Conversation({ id: u.id, role, clinicId: u.clinicId, specialty: u.specialty }, {
      memory: this.memory,
      talks: this.talks,
      api: apiAs(req.headers.authorization || "", req.socket.localPort || Number(process.env.API_PORT || 3001)),
      think: local ? localThink(local) : serverThink,
      today: clinicDay(new Date()),
      patients: (): Promise<Person[]> => this.prisma.patient.findMany({ where: patientWhereFor(u), select: PERSON, orderBy: { updatedAt: "desc" }, take: 5000 }),
      patient: (id) => this.prisma.patient.findFirst({ where: { AND: [{ id }, patientWhereFor(u)] }, select: PERSON }),
      brands: () => this.brands(),
    });
  }

  async voice(text: string): Promise<string | undefined> {
    if (!text) return undefined;
    return engine<{ audio: string }>("/speak", { text: text.slice(0, 600) }, 15_000).then((r) => r.audio, () => undefined);
  }
}

@Controller("voice")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.DOCTOR, Role.ASSISTANT)
class VoiceController {
  constructor(
    private readonly voice: VoiceService,
    private readonly memory: VoiceMemoryStore,
    private readonly prisma: PrismaService,
    private readonly limits: RateLimiter,
  ) {}

  private async allowed(user: User) {
    if (process.env.VOICE_ASSISTANT === "0") throw new ServiceUnavailableException("The voice assistant is off");
    assertFeature(await loadEffectiveOrgControls(this.prisma, user), "helper", "The voice assistant is locked by Super Admin or your clinic plan");
  }

  @Get("config")
  async config(@Req() req: Authed) {
    const role = voiceRole(req.user.role);
    const on = process.env.VOICE_ASSISTANT !== "0" && (await loadEffectiveOrgControls(this.prisma, req.user)).helperEnabled !== false;
    if (!role || !on) return { enabled: false };
    const s = await this.voice.server();
    return {
      enabled: true,
      role,
      name: "স্পন্দন",
      server: !!s?.asr,
      // Hands-free listening sends every sentence heard to be checked, so a shared server takes it only when allowed.
      serverWake: !!s?.asr && (process.env.VOICE_SERVER_WAKE ?? ((process.env.NODE_ENV || "").toLowerCase() === "production" ? "0" : "1")) === "1",
      commands: commandsFor(role).map((c) => ({ code: c.code, title: c.title, example: c.examples[0] })),
      hints: role === "doctor"
        ? ["একাউন্ট ট্যাব টা খোলো", "কারা অপেক্ষা করছে", "Advice section এ add করো রাতে নাক ডাকবেন না", "এই রোগীর প্রেসক্রিপশন খোলো"]
        : commandsFor(role).slice(0, 3).map((c) => c.examples[0]),
      credits: CREDITS,
    };
  }

  @Post("warm")
  @HttpCode(200)
  async warm(@Req() req: Authed) {
    await this.allowed(req.user);
    await this.limits.enforce(`voice-warm:${req.user.id}`, 10, 60_000, "Too many requests");
    void engine("/warm", { role: voiceRole(req.user.role) }, 3000).catch(() => undefined);
    return { ok: true };
  }

  @Post("turn")
  @HttpCode(200)
  async turn(@Req() req: Authed, @Body() dto: TurnDto) {
    await this.allowed(req.user);
    const local = dto.engine === "local";
    await this.limits.enforce(`voice:${dto.wake ? "wake" : "turn"}:${req.user.id}`, dto.wake ? 60 : 40, 60_000, "Too many voice requests. Wait a moment.");
    if (!dto.audio && !dto.text && !dto.press) throw new BadRequestException("Say or type something");

    let text = dto.text ?? "";
    let woke = false;
    if (dto.audio && !local) {
      if (dto.wake && (process.env.VOICE_SERVER_WAKE ?? ((process.env.NODE_ENV || "").toLowerCase() === "production" ? "0" : "1")) !== "1") {
        throw new ForbiddenException("Hands-free listening needs the assistant on this computer");
      }
      try {
        ({ text, woke } = await engine<{ text: string; woke: boolean }>("/transcribe", { audio: dto.audio, wake: !!dto.wake }, 20_000));
      } catch (e) {
        if (!(e instanceof EngineDown)) throw e;
        if (dto.wake) return { status: "ignored", heard: "", reply: "", speak: "" };
        return { status: "unknown", heard: "", reply: DOWN, speak: "" };
      }
      if (dto.wake && !woke) return { status: "ignored", heard: "", reply: "", speak: "" };
    }
    let out: Reply;
    if (woke && !text.trim()) out = { status: "ask", heard: "", reply: "জি, বলুন।", speak: "জি, বলুন।", listen: true };
    else {
      try {
        out = await this.voice.talk(req, local ? (dto.computed ?? []) : undefined).handle({ text, chamberId: dto.chamberId, patientId: dto.patientId, editor: dto.editor, lists: dto.lists, forms: dto.forms, press: dto.press });
      } catch (e) {
        if (e instanceof NeedLocal) return { status: "need", need: { op: e.op, body: e.body } };
        throw e;
      }
    }
    // The editor may still refuse, so the client asks for that sentence afterwards.
    const audio = local || out.client ? undefined : await this.voice.voice(out.speak);
    return { ...out, audio };
  }

  @Post("speak")
  @HttpCode(200)
  async speak(@Req() req: Authed, @Body() dto: SpeakDto) {
    await this.allowed(req.user);
    await this.limits.enforce(`voice-speak:${req.user.id}`, 40, 60_000, "Too many voice requests. Wait a moment.");
    return { audio: (await this.voice.voice(speakable(dto.text))) ?? null };
  }

  @Post("teach")
  @HttpCode(200)
  async teach(@Req() req: Authed, @Body() dto: TeachDto) {
    await this.allowed(req.user);
    await this.limits.enforce(`voice-teach:${req.user.id}`, 30, 60_000, "Too many requests");
    return { learned: await this.voice.talk(req).teach(dto) };
  }

  @Get("memory")
  async list(@Req() req: Authed) {
    const titles = new Map(commandsFor(voiceRole(req.user.role)!).map((c) => [c.code, c.title]));
    return (await this.memory.list(req.user.id))
      .filter((m) => m.kind !== "habit")
      .map((m) => ({ id: m.id, kind: m.kind, text: m.key, means: m.kind === "phrase" ? (titles.get(m.value) ?? m.value) : m.kind === "fix" ? m.value : "", uses: m.uses, trusted: strength(m) >= TRUSTED - 0.25 }));
  }

  @Delete("memory")
  async clear(@Req() req: Authed) {
    await this.memory.forget(req.user.id);
    return { ok: true };
  }

  @Delete("memory/:id")
  async forget(@Req() req: Authed, @Param("id") id: string) {
    await this.memory.forget(req.user.id, id);
    return { ok: true };
  }
}

@Module({ controllers: [VoiceController], providers: [VoiceService, VoiceMemoryStore, TalkStore] })
export class VoiceModule {}

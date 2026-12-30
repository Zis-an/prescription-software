import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Prisma, Role, User } from "@prisma/client";
import { unlink } from "node:fs/promises";
import type { Response } from "express";
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, isUUID, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested } from "class-validator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { patientFor } from "../patients/patient-access";
import { RealtimeService } from "../realtime/realtime.service";
import { topic } from "../realtime/signals";
import { Type } from "class-transformer";
import { VISIT_TYPES } from "./queue-rules";
import { VIDEO_FILE, videoDir, videoUpload } from "./screen-video";
import { QUEUE_STATUSES, QueueService } from "./queue.service";

class CreateQueueDto {
  @IsUUID() chamberId!: string;
  @IsUUID() patientId!: string;
  @IsOptional() @IsInt() @Min(0) feeBdt?: number;
  @IsOptional() @IsObject() vitalsJson?: Prisma.InputJsonObject;
  @IsOptional() @IsIn([...VISIT_TYPES]) visitType?: string;
}

class UpdateQueueDto {
  @IsOptional()
  @IsIn([...QUEUE_STATUSES, "called", "in_consult", "completed", "finished"])
  status?: string;
  /** With status "current": into the room without a call, so nothing is read aloud. */
  @IsOptional() @IsBoolean() silent?: boolean;
  @IsOptional() @IsInt() @Min(0) feeBdt?: number;
  @IsOptional() @IsObject() vitalsJson?: Prisma.InputJsonObject;
  @IsOptional() @IsIn([...VISIT_TYPES]) visitType?: string;
}

class CallQueueDto {
  @IsUUID() chamberId!: string;
  @IsOptional() @IsUUID() id?: string;
  @IsOptional() @IsIn([...VISIT_TYPES]) visitType?: string;
  /** Who the caller sees in the room (null = nobody). Leave out to skip the check. */
  @IsOptional() @IsUUID() currentId?: string | null;
}

class MoveQueueDto {
  @IsOptional() @IsUUID() beforeId?: string;
  @IsOptional() @IsUUID() afterId?: string;
  @IsOptional() @IsIn([...VISIT_TYPES]) visitType?: string;
}

class SaveOrderDto {
  @IsUUID() chamberId!: string;
  @IsArray()
  @ArrayMaxSize(500)
  @Matches(/^[qa]:[0-9a-f-]{36}$/i, { each: true })
  items!: string[];
}

class SaveSetupDto {
  @IsUUID() chamberId!: string;
  @IsObject() config!: Record<string, unknown>;
}

class PauseDto {
  @IsUUID() chamberId!: string;
  @IsString() @MaxLength(300) text!: string;
  @IsOptional() @IsString() @MaxLength(300) textBn?: string;
  /** Minutes to pause; null or left out = until resumed. */
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(1) @Max(240) minutes?: number | null;
  @IsOptional() @IsBoolean() speak?: boolean;
}

class SpokenDto {
  @IsInt() @Min(0) @Max(99999) serial!: number;
  @IsString() @MaxLength(120) name!: string;
  @IsString() @MaxLength(120) nameBn!: string;
}

class TestVoiceDto {
  @IsUUID() chamberId!: string;
  /** The setup being edited; left out, the saved one. */
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  @IsObject() @ValidateNested() @Type(() => SpokenDto) now!: SpokenDto;
  @IsOptional() @ValidateNested() @Type(() => SpokenDto) next?: SpokenDto;
  @IsOptional() @IsBoolean() nameOnly?: boolean;
  @IsOptional() @IsIn(["all", "first", "rest"]) part?: "all" | "first" | "rest";
}

class SpokenNameDto {
  @IsString() @MaxLength(120) nameBn!: string;
}

class ChamberDto {
  @IsUUID() chamberId!: string;
}

function chamber(id?: string): string {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    throw new BadRequestException("chamberId query parameter is required");
  }
  return id;
}

type Authed = { user: User };

/** Queue rows without the chart fields assistants may not see. */
async function shown<T extends { patient: object }>(req: Authed, answer: Promise<T | T[]>) {
  const rows = await answer;
  if (req.user.role !== Role.ASSISTANT) return rows;
  const one = (r: T) => ({ ...r, patient: patientFor(req.user, r.patient) });
  return Array.isArray(rows) ? rows.map(one) : one(rows);
}

@Controller("queue")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR, Role.ASSISTANT)
class QueueController {
  constructor(private readonly queue: QueueService) {}

  @Get()
  list(@Req() req: Authed, @Query("chamberId") chamberId?: string) {
    return shown(req, this.queue.list(req.user, chamber(chamberId)));
  }

  @Get("board")
  async board(@Req() req: Authed, @Query("chamberId") chamberId?: string) {
    const board = await this.queue.board(req.user, chamber(chamberId));
    return { ...board, rows: await shown(req, Promise.resolve(board.rows)) };
  }

  @Get("setup")
  setup(@Req() req: Authed, @Query("chamberId") chamberId?: string) {
    return this.queue.getSetup(req.user, chamber(chamberId));
  }

  @Put("setup")
  saveSetup(@Req() req: Authed, @Body() dto: SaveSetupDto) {
    return this.queue.saveSetup(req.user, dto.chamberId, dto.config);
  }

  @Post("setup/new-link")
  newLink(@Req() req: Authed, @Body() dto: ChamberDto) {
    return this.queue.renewScreenKey(req.user, dto.chamberId);
  }

  @Post("setup/:chamberId/videos")
  @UseInterceptors(FileInterceptor("file", videoUpload))
  async addVideo(@Req() req: Authed, @Param("chamberId") chamberId: string, @UploadedFile() file?: { path: string }) {
    if (!file) throw new BadRequestException("Choose a video to upload");
    // Checked here, not by a pipe: the file has arrived by now and must not be left behind.
    try {
      if (!isUUID(chamberId)) throw new BadRequestException("Unknown chamber");
      return await this.queue.addVideo(req.user, chamberId, file.path);
    } finally {
      // Moved away when it was kept.
      await unlink(file.path).catch(() => undefined);
    }
  }

  @Post("voice/test")
  testVoice(@Req() req: Authed, @Body() dto: TestVoiceDto) {
    return this.queue.testVoice(req.user, dto);
  }

  @Get(":id/name")
  spokenName(@Req() req: Authed, @Param("id") id: string, @Query("spell") spell?: string) {
    if (!isUUID(id)) throw new NotFoundException("Queue item not found");
    return this.queue.spokenNameOf(req.user, id, typeof spell === "string" ? spell.trim() : undefined);
  }

  @Put(":id/name")
  saveSpokenName(@Req() req: Authed, @Param("id") id: string, @Body() dto: SpokenNameDto) {
    if (!isUUID(id)) throw new NotFoundException("Queue item not found");
    return this.queue.saveSpokenName(req.user, id, dto.nameBn);
  }

  @Post("pause")
  pause(@Req() req: Authed, @Body() dto: PauseDto) {
    return this.queue.pause(req.user, dto);
  }

  @Post("order")
  async saveOrder(@Req() req: Authed, @Body() dto: SaveOrderDto) {
    const board = await this.queue.saveOrder(req.user, dto.chamberId, dto.items);
    return { ...board, rows: await shown(req, Promise.resolve(board.rows)) };
  }

  @Post("resume")
  resume(@Req() req: Authed, @Body() dto: ChamberDto) {
    return this.queue.resume(req.user, dto.chamberId);
  }

  @Post()
  create(@Req() req: Authed, @Body() dto: CreateQueueDto) {
    return shown(req, this.queue.create(req.user, dto));
  }

  @Post("call")
  call(@Req() req: Authed, @Body() dto: CallQueueDto) {
    return shown(req, this.queue.call(req.user, dto));
  }

  @Post(":id/move")
  move(@Req() req: Authed, @Param("id") id: string, @Body() dto: MoveQueueDto) {
    return shown(req, this.queue.move(req.user, id, dto));
  }

  @Patch(":id")
  update(@Req() req: Authed, @Param("id") id: string, @Body() body: UpdateQueueDto) {
    return shown(req, this.queue.update(req.user, id, body));
  }
}

/** The waiting-room screen. No login: the key in the link is the permission, and it only reads. */
@Controller("queue-screen")
class QueueScreenController {
  constructor(
    private readonly queue: QueueService,
    private readonly realtime: RealtimeService,
  ) {}

  /** No login, like the screen itself, so it only ever says "the queue changed". */
  @Get(":key/events")
  async events(@Param("key") key: string, @Res() res: Response) {
    this.realtime.stream(res, [topic.chamber(await this.queue.openScreenChamber(key))], { only: ["queue"] });
  }

  @Get(":key")
  screen(@Param("key") key: string) {
    return this.queue.screen(key);
  }

  @Get(":key/setup")
  setup(@Param("key") key: string) {
    return this.queue.screenSetup(key);
  }

  /** The current call, the announcement or a greeting, ready to be read aloud. */
  @Get(":key/voice")
  voice(@Param("key") key: string, @Query("what") what?: string, @Query("call") call?: string, @Query("part") part?: string) {
    if (what !== "call" && what !== "pause" && what !== "hello") throw new BadRequestException("what must be call, pause or hello");
    return this.queue.screenVoice(key, what, typeof call === "string" ? call : undefined, part === "first" || part === "rest" ? part : "all");
  }

  /** A video of this screen, in parts as the browser asks. A stored file never changes, so it may be cached. */
  @Get(":key/video/:file")
  async video(@Param("key") key: string, @Param("file") file: string, @Res() res: Response) {
    if (!VIDEO_FILE.test(file)) throw new NotFoundException("Video not found");
    const root = videoDir(await this.queue.openScreenChamber(key));
    res.setHeader("Cache-Control", "private, max-age=604800, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.sendFile(file, { root }, (e) => {
      if (!e || res.headersSent) return;
      res.setHeader("Cache-Control", "no-store");
      res.status(404).json({ statusCode: 404, message: "Video not found" });
    });
  }
}

@Module({ controllers: [QueueController, QueueScreenController], providers: [QueueService], exports: [QueueService] })
export class QueueModule {}

import { BadRequestException, Body, Controller, HttpCode, Module, Post, Req, ServiceUnavailableException, StreamableFile, UseGuards } from "@nestjs/common";
import { Role, User } from "@prisma/client";
import { ArrayMaxSize, IsArray, IsOptional, IsString, MaxLength } from "class-validator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { RateLimiter } from "../common/rate-limit";
import { loadEffectiveOrgControls } from "../org/org.module";
import { PrismaService } from "../prisma/prisma.service";
import { drawPdf } from "./draw";
import { PagesError, pdfName, readImage, readPages } from "./pages";

class PdfDto {
  /** Checked by readPages. */
  @IsArray() pages!: unknown[];
  /** PNG and JPEG data URLs, each sent once and drawn wherever a page asks for it. */
  @IsOptional() @IsArray() @ArrayMaxSize(60) @IsString({ each: true }) images?: string[];
  @IsOptional() @IsString() @MaxLength(200) fileName?: string;
}

@Controller("print")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.DOCTOR)
class PrintController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limiter: RateLimiter,
  ) {}

  /** The printed prescription as a PDF file. Nothing is kept on the server. */
  @Post("pdf")
  @HttpCode(200)
  async make(@Req() req: { user: User }, @Body() dto: PdfDto): Promise<StreamableFile> {
    const controls = await loadEffectiveOrgControls(this.prisma, req.user);
    if (!controls.printEnabled) throw new ServiceUnavailableException("Printing is locked by the administrator");
    await this.limiter.enforce(`pdf:${req.user.id}`, 30, 60_000, "Too many PDFs");
    const name = pdfName(dto.fileName);
    let file: Buffer;
    try {
      const images = (dto.images ?? []).map(readImage);
      file = await drawPdf(readPages(dto.pages, images.length), images, name.replace(/\.pdf$/, ""));
    } catch (e) {
      if (e instanceof PagesError) throw new BadRequestException(e.message);
      throw e;
    }
    return new StreamableFile(file, {
      type: "application/pdf",
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
    });
  }
}

@Module({ controllers: [PrintController], providers: [RateLimiter] })
export class PrintModule {}

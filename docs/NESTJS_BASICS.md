## The five jobs

NestJS here is a set of classes. The word written above a class, such as `@Controller` or `@Module`, tells you that file's job. You only need five of those words to read this API.

| Word above the class | File name in this project | What it does | Laravel equivalent |
|---|---|---|---|
| `@Module` | `*.module.ts` | Lists the pieces of one feature and wires them together | A service provider |
| `@Controller("path")` | `*.controller.ts` | Receives the HTTP request and names the URL | A controller |
| `@Injectable` | `*.service.ts` | Does the work and talks to the database | A service class |
| *(plain class with `@IsString()`)* | `dto/*.dto.ts` | Describes and checks the JSON body | A Form Request |
| `@Injectable` + `canActivate` | `auth/*.guard.ts` | Blocks the request when the token or role is wrong | Middleware |

`constructor(private readonly prisma: PrismaService)` means Nest creates `PrismaService` and hands it to the class. You never write `new PrismaService()`.

## Which file is responsible for what

```
apps/api/src/
  main.ts                  starts the server on port 3001
  app.module.ts            the list of every feature
  prisma/                  the only code allowed to open PostgreSQL
  auth/                    login, token check, role check
  health/                  /health and /ready
  medicines/               search and ranking
  users/                   staff accounts
  chambers/                chambers
  patients/                patients
  prescriptions/           sign, share, verify
  queue/                   visit queue
  audit/                   who changed what
  sync/                    desktop offline push/pull
```

`prisma/schema.prisma` is not NestJS. It is the list of database tables. `seed.ts` fills those tables with demo data.

## Two ways this project writes a feature

**Split into files** (`auth`, `users`, `medicines`). `medicines.module.ts` only points at the other files:

```ts
@Module({
  controllers: [MedicinesController],
  providers: [MedicinesService],
  exports: [MedicinesService],
})
```

`controllers` means "these classes receive HTTP." `providers` means "Nest may create these and inject them." `exports` means "other features may use this service."

**All in one file** (`chambers`, `patients`, `prescriptions`, `queue`, `audit`, `sync`). The controller class lives inside the `*.module.ts` file. `chambers.module.ts` is the whole feature.

## How to read one request

`POST /chambers` with a JSON body lands here (`apps/api/src/chambers/chambers.module.ts`, simplified):

```ts
@Controller("chambers")
@UseGuards(JwtAuthGuard, RolesGuard)
class ChambersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR, Role.ASSISTANT)
  list() { ... }

  @Post()
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  create(@Body() dto: ChamberDto) {
    return this.prisma.chamber.create({ data: dto });
  }
```

Read it top to bottom:

1. `@Controller("chambers")` sets the URL prefix.
2. `@UseGuards(...)` checks the token, then the role, before the method runs.
3. `@Post()` handles `POST /chambers`. `@Get()` handles `GET /chambers`.
4. `@Roles(...)` is the allowed role list for that one route.
5. `@Body() dto: ChamberDto` is the JSON body, already checked by the rules on `ChamberDto` (`@IsString()`, `@IsOptional()`, and so on).
6. `this.prisma.chamber.create` writes one row. The word `chamber` matches the `Chamber` model in `schema.prisma`.

`auth/login` is the same shape, except the controller calls `auth.service.ts`, and the service calls Prisma. Login has no guard, because the user has no token yet.

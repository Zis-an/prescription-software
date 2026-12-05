import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const origins = (process.env.CORS_ORIGINS || "*")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  app.enableCors({
    origin: origins.includes("*") ? true : origins,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    })
  );

  const port = Number(process.env.API_PORT || 3001);
  // Bind IPv4 explicitly — Windows Vite/Electron clients use 127.0.0.1; IPv6-only :: breaks them.
  const host = process.env.API_HOST || "0.0.0.0";
  await app.listen(port, host);
  // eslint-disable-next-line no-console
  console.log(`Clinical OS API listening on ${host}:${port} (${process.env.INSTANCE_ID || "api"})`);
}

bootstrap();

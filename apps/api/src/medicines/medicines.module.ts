import { Module } from "@nestjs/common";
import { DgdaSyncService } from "./dgda-sync.service";
import { MedicinesController } from "./medicines.controller";
import { MedicinesService } from "./medicines.service";

@Module({
  controllers: [MedicinesController],
  providers: [MedicinesService, DgdaSyncService],
  exports: [MedicinesService, DgdaSyncService],
})
export class MedicinesModule {}

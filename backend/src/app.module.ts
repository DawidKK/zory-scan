import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { DbModule } from './db/db.module';
import { DocsController } from './docs/docs.controller';
import { HealthController } from './health.controller';
import { NetworkModule } from './network/network.module';
import { PointsModule } from './points/points.module';
import { ScansModule } from './scans/scans.module';

@Module({
  imports: [DbModule, AuthModule, PointsModule, NetworkModule, ScansModule],
  controllers: [HealthController, DocsController],
})
export class AppModule {}

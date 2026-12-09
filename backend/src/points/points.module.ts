import { Module } from '@nestjs/common';
import { GeocodeService } from './geocode.service';
import { PointsController } from './points.controller';
import { PointsService } from './points.service';
import { StorageModule } from '../storage/storage.module';

@Module({
  controllers: [PointsController],
  imports: [StorageModule],
  providers: [PointsService, GeocodeService],
  exports: [PointsService, GeocodeService],
})
export class PointsModule {}

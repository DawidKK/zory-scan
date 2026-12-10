import { Module } from '@nestjs/common';
import { GeocodeService } from './geocode.service';
import { PointsController } from './points.controller';
import { PointsService } from './points.service';
import { HistoryModule } from '../history/history.module';
import { StorageModule } from '../storage/storage.module';

@Module({
  controllers: [PointsController],
  imports: [StorageModule, HistoryModule],
  providers: [PointsService, GeocodeService],
  exports: [PointsService, GeocodeService],
})
export class PointsModule {}

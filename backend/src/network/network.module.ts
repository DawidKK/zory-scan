import { Module } from '@nestjs/common';
import { PointsModule } from '../points/points.module';
import { StorageModule } from '../storage/storage.module';
import { CabinetsController } from './cabinets.controller';
import { CabinetsService } from './cabinets.service';
import { CircuitsController } from './circuits.controller';

@Module({
  imports: [PointsModule, StorageModule],
  controllers: [CabinetsController, CircuitsController],
  providers: [CabinetsService],
})
export class NetworkModule {}

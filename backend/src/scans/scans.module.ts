import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { ScansController } from './scans.controller';
import { ScansService } from './scans.service';

@Module({
  imports: [StorageModule],
  controllers: [ScansController],
  providers: [ScansService],
})
export class ScansModule {}

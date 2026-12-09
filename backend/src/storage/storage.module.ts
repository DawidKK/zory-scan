import { Module } from '@nestjs/common';
import { PhotosService } from './photos.service';
import { R2Service } from './r2.service';

@Module({
  providers: [R2Service, PhotosService],
  exports: [PhotosService],
})
export class StorageModule {}

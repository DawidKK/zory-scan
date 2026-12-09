import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { SetPhotoDto } from '../storage/photos.dto';
import { BulkUpdatePointsDto, CreatePointDto, UpdatePointDto } from './points.dto';
import { PointsService } from './points.service';

@Controller('points')
@Roles('admin')
export class PointsController {
  constructor(private readonly points: PointsService) {}

  @Get()
  list() {
    return this.points.list();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.points.get(id);
  }

  @Post()
  create(@Body() dto: CreatePointDto) {
    return this.points.create(dto);
  }

  // Przed ':id', inaczej „bulk” trafiłby do ParseUUIDPipe.
  @Patch('bulk')
  bulkUpdate(@Body() dto: BulkUpdatePointsDto) {
    return this.points.bulkUpdate(dto);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePointDto) {
    return this.points.update(id, dto);
  }

  /** Krok 1: link do wysłania zdjęcia prosto do R2. */
  @Post(':id/photo-upload')
  photoUpload(@Param('id', ParseUUIDPipe) id: string) {
    return this.points.photoUpload(id);
  }

  /** Krok 2: po wysłaniu pliku podpinamy go pod słup (poprzednie zdjęcie jest usuwane). */
  @Put(':id/photo')
  setPhoto(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetPhotoDto) {
    return this.points.setPhoto(id, dto.key);
  }

  @Get(':id/photo')
  photo(@Param('id', ParseUUIDPipe) id: string) {
    return this.points.photo(id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.points.remove(id);
  }
}

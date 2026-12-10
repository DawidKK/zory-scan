import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ActorRole, Roles, type Role } from '../auth/roles.decorator';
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

  /** Same zmiany od `since` (ms z `serverTime` poprzedniej odpowiedzi); bez `since` cała lista. Przed ':id'. */
  @Get('changes')
  changes(@Query('since', new DefaultValuePipe(0), ParseIntPipe) since: number) {
    return this.points.changesSince(Math.max(0, since));
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.points.get(id);
  }

  @Get(':id/history')
  history(@Param('id', ParseUUIDPipe) id: string) {
    return this.points.history(id);
  }

  @Post()
  create(@Body() dto: CreatePointDto, @ActorRole() role: Role) {
    return this.points.create(dto, role);
  }

  // Przed ':id', inaczej „bulk” trafiłby do ParseUUIDPipe.
  @Patch('bulk')
  bulkUpdate(@Body() dto: BulkUpdatePointsDto, @ActorRole() role: Role) {
    return this.points.bulkUpdate(dto, role);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePointDto, @ActorRole() role: Role) {
    return this.points.update(id, dto, role);
  }

  /** Krok 1: link do wysłania zdjęcia prosto do R2. */
  @Post(':id/photo-upload')
  photoUpload(@Param('id', ParseUUIDPipe) id: string) {
    return this.points.photoUpload(id);
  }

  /** Krok 2: po wysłaniu pliku podpinamy go pod słup (poprzednie zdjęcie jest usuwane). */
  @Put(':id/photo')
  setPhoto(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetPhotoDto, @ActorRole() role: Role) {
    return this.points.setPhoto(id, dto.key, role);
  }

  @Get(':id/photo')
  photo(@Param('id', ParseUUIDPipe) id: string) {
    return this.points.photo(id);
  }

  @Delete(':id/photo')
  @HttpCode(204)
  deletePhoto(@Param('id', ParseUUIDPipe) id: string, @ActorRole() role: Role) {
    return this.points.deletePhoto(id, role);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string, @ActorRole() role: Role) {
    return this.points.remove(id, role);
  }
}

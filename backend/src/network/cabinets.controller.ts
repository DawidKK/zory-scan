import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ActorRole, Roles, type Role } from '../auth/roles.decorator';
import { SetPhotoDto } from '../storage/photos.dto';
import { CreateCabinetDto, UpdateCabinetDto } from './cabinets.dto';
import { CabinetsService } from './cabinets.service';

@Controller('cabinets')
@Roles('admin')
export class CabinetsController {
  constructor(private readonly cabinets: CabinetsService) {}

  @Get()
  list() {
    return this.cabinets.list();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.cabinets.get(id);
  }

  @Get(':id/history')
  history(@Param('id', ParseUUIDPipe) id: string) {
    return this.cabinets.history(id);
  }

  @Post()
  create(@Body() dto: CreateCabinetDto, @ActorRole() role: Role) {
    return this.cabinets.create(dto, role);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCabinetDto, @ActorRole() role: Role) {
    return this.cabinets.update(id, dto, role);
  }

  /** Zdjęcie szafy: te same kroki co przy słupie (link do R2 → wysyłka plików → podpięcie). */
  @Post(':id/photo-upload')
  photoUpload(@Param('id', ParseUUIDPipe) id: string) {
    return this.cabinets.photoUpload(id);
  }

  @Put(':id/photo')
  setPhoto(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetPhotoDto, @ActorRole() role: Role) {
    return this.cabinets.setPhoto(id, dto.key, role);
  }

  @Get(':id/photo')
  photo(@Param('id', ParseUUIDPipe) id: string) {
    return this.cabinets.photo(id);
  }

  @Delete(':id/photo')
  @HttpCode(204)
  deletePhoto(@Param('id', ParseUUIDPipe) id: string, @ActorRole() role: Role) {
    return this.cabinets.deletePhoto(id, role);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string, @ActorRole() role: Role) {
    return this.cabinets.remove(id, role);
  }
}

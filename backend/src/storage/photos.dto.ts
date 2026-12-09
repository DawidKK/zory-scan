import { IsString, MaxLength } from 'class-validator';

export class SetPhotoDto {
  /** Klucz zwrócony przez POST …/:id/photo-upload, po wysłaniu plików do R2. */
  @IsString()
  @MaxLength(200)
  key!: string;
}

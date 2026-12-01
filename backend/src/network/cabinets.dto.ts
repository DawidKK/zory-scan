import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { OPERATIONS, OWNERSHIPS, type Operation, type Ownership } from '../db/schema';

export class CircuitInputDto {
  /** Brak id = nowy obwód. */
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsInt()
  @Min(1)
  @Max(99)
  number: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  /** undefined = bez zmian, null = wyczyść. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(630)
  fuseA?: number | null;

  /** undefined = bez zmian, null/pusty = wyczyść. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  cableType?: string | null;
}

export class UpdateCircuitDto {
  @IsOptional()
  @IsInt({ message: 'Wartość zabezpieczenia musi być liczbą całkowitą (A)' })
  @Min(1, { message: 'Wartość zabezpieczenia: od 1 do 630 A' })
  @Max(630, { message: 'Wartość zabezpieczenia: od 1 do 630 A' })
  fuseA?: number | null;
}

export class CreateCabinetDto {
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  number: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsLatitude()
  lat: number;

  @IsLongitude()
  lng: number;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @IsOptional()
  @IsIn(OWNERSHIPS)
  ownership?: Ownership | null;

  @IsOptional()
  @IsIn(OPERATIONS)
  operation?: Operation | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  connectionPower?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  clockType?: string;

  /** Pełna lista obwodów szafy (tworzenie / synchronizacja). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => CircuitInputDto)
  circuits?: CircuitInputDto[];
}

export class UpdateCabinetDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  number?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsLatitude()
  lat?: number;

  @IsOptional()
  @IsLongitude()
  lng?: number;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @IsOptional()
  @IsIn(OWNERSHIPS)
  ownership?: Ownership | null;

  @IsOptional()
  @IsIn(OPERATIONS)
  operation?: Operation | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  connectionPower?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  clockType?: string;

  /** Jeśli podane: obwody spoza listy zostaną usunięte (ich słupy staną się nieprzypisane). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => CircuitInputDto)
  circuits?: CircuitInputDto[];
}

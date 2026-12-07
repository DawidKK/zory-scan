import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  FIXTURE_OWNERSHIPS,
  FIXTURE_TYPES,
  PHASES,
  POINT_STATUSES,
  POLE_TYPES,
  type FixtureOwnership,
  type FixtureType,
  type Phase,
  type PointStatus,
  type PoleType,
} from '../db/schema';

export class FixtureInputDto {
  @IsOptional()
  @IsString()
  @MaxLength(5)
  suffix?: string | null;

  @IsOptional()
  @IsIn(PHASES)
  phase?: Phase | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  powerW?: number | null;

  @IsOptional()
  @IsIn(FIXTURE_TYPES)
  type?: FixtureType | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  model?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  mountHeight?: number | null;

  @IsOptional()
  @IsIn(FIXTURE_OWNERSHIPS)
  ownership?: FixtureOwnership | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  colorTempK?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000000)
  lumens?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  manufacturer?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  lensType?: string | null;
}

/**
 * Pola wspólne dla tworzenia i edycji. Dla pól sieci: undefined = bez zmian, null = wyczyść.
 * (@IsOptional przepuszcza zarówno undefined, jak i null.)
 */
class PointFieldsDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  content?: string;

  @IsOptional()
  @IsUUID()
  circuitId?: string | null;

  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  @Matches(/^[0-9A-Za-z]+(\/[0-9A-Za-z]+)*$/, { message: 'Numer słupa: liczby rozdzielone ukośnikiem, np. 8/2/1' })
  number?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  inventoryId?: string | null;

  @IsOptional()
  @IsIn(POINT_STATUSES)
  status?: PointStatus;

  @IsOptional()
  @IsIn(POLE_TYPES)
  poleType?: PoleType | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  poleTypeOther?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  height?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  armLength?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  armHeight?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  armType?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100000)
  cableLength?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  cableType?: string | null;

  /** Jeśli podane: zastępuje wszystkie oprawy słupa. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => FixtureInputDto)
  fixtures?: FixtureInputDto[];
}

export class CreatePointDto extends PointFieldsDto {
  @IsLatitude()
  lat: number;

  @IsLongitude()
  lng: number;
}

export class UpdatePointDto extends PointFieldsDto {
  @IsOptional()
  @IsLatitude()
  lat?: number;

  @IsOptional()
  @IsLongitude()
  lng?: number;
}

/** Parametry opraw do edycji wielu słupów naraz. undefined = bez zmian, null = wyczyść. Faza celowo pominięta. */
export class BulkFixtureDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  powerW?: number | null;

  @IsOptional()
  @IsIn(FIXTURE_TYPES)
  type?: FixtureType | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  model?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  mountHeight?: number | null;

  @IsOptional()
  @IsIn(FIXTURE_OWNERSHIPS)
  ownership?: FixtureOwnership | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  colorTempK?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000000)
  lumens?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  manufacturer?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  lensType?: string | null;
}

/** Wspólna edycja wielu słupów: zmienia tylko podane pola, na wszystkich oprawach zaznaczonych słupów. */
export class BulkUpdatePointsDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Zaznacz co najmniej jeden słup' })
  @ArrayMaxSize(1000)
  @IsUUID('all', { each: true })
  ids: string[];

  @IsOptional()
  @IsIn(POINT_STATUSES)
  status?: PointStatus;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  cableType?: string | null;

  @IsOptional()
  @IsIn(POLE_TYPES)
  poleType?: PoleType | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  poleTypeOther?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  height?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  armLength?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  armHeight?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  armType?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => BulkFixtureDto)
  fixture?: BulkFixtureDto;
}

import { Body, Controller, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { UpdateCircuitDto } from './cabinets.dto';
import { CabinetsService } from './cabinets.service';

@Controller('circuits')
@Roles('admin')
export class CircuitsController {
  constructor(private readonly cabinets: CabinetsService) {}

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCircuitDto) {
    return this.cabinets.updateCircuit(id, dto);
  }
}

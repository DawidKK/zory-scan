import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';

export type Role = 'scanner' | 'admin';
export const ROLES_KEY = 'roles';

/** Admin ma dostęp do wszystkiego, scanner tylko do endpointów oznaczonych 'scanner'. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Rola zalogowanego (ustawia ją AuthGuard); do historii zmian, dopóki nie ma imiennych kont. */
export const ActorRole = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Role => ctx.switchToHttp().getRequest<{ role: Role }>().role,
);

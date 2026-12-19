import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export interface Alcance {
  esAdmin: boolean;
  consejoIds: number[] | null; // null = sin restricción (admin)
  consejoId: number | null;
}

export const SENTINEL_SIN_ACCESO = [-1];

export function esAdmin(rol?: string | null): boolean {
  return String(rol || '').toLowerCase() === 'administrador';
}

/**
 * Alcance por consejo comunal: el admin ve todo; el vocero solo los
 * consejos asignados en `usuarios_consejos`. Es la regla central del sistema.
 */
@Injectable()
export class AlcanceService {
  constructor(private readonly db: DatabaseService) {}

  async findConsejoIdsByUsuario(usuarioId: number): Promise<number[]> {
    const res = await this.db.query(
      `SELECT uc.consejo_id
         FROM usuarios_consejos uc
         INNER JOIN consejos_comunales c ON c.id = uc.consejo_id AND c.activo = TRUE
        WHERE uc.usuario_id = $1 AND uc.activo = TRUE
        ORDER BY uc.consejo_id`,
      [usuarioId],
    );
    return res.rows.map((r) => r.consejo_id);
  }

  async usuarioTieneAcceso(usuarioId: number, consejoId: number): Promise<boolean> {
    const res = await this.db.query(
      `SELECT 1
         FROM usuarios_consejos uc
         INNER JOIN consejos_comunales c ON c.id = uc.consejo_id AND c.activo = TRUE
        WHERE uc.usuario_id = $1 AND uc.consejo_id = $2 AND uc.activo = TRUE LIMIT 1`,
      [usuarioId, consejoId],
    );
    return res.rowCount > 0;
  }

  async resolverAlcance(usuario: { id: number; rol: string }, consejoIdSolicitado?: any): Promise<Alcance> {
    const admin = esAdmin(usuario?.rol);
    let consejoId: number | null = null;

    if (consejoIdSolicitado !== null && consejoIdSolicitado !== undefined && consejoIdSolicitado !== '') {
      const valor = Number(consejoIdSolicitado);
      if (!Number.isInteger(valor) || valor <= 0) {
        throw new HttpException(
          { success: false, code: 'INVALID_COUNCIL_ID', message: 'El consejo solicitado no es válido' },
          HttpStatus.BAD_REQUEST,
        );
      }
      consejoId = valor;
    }

    if (admin) return { esAdmin: true, consejoIds: null, consejoId };

    const asignados = await this.findConsejoIdsByUsuario(usuario.id);
    if (consejoId !== null && !asignados.includes(consejoId)) {
      throw new HttpException(
        { success: false, code: 'COUNCIL_ACCESS_DENIED', message: 'No tienes acceso al consejo solicitado' },
        HttpStatus.FORBIDDEN,
      );
    }
    if (consejoId !== null) return { esAdmin: false, consejoIds: [consejoId], consejoId };

    return {
      esAdmin: false,
      consejoIds: asignados.length > 0 ? asignados : SENTINEL_SIN_ACCESO,
      consejoId: null,
    };
  }

  filtroConsejo(params: any[], alcance: Alcance, plantilla = 'f.consejo_id = ANY(%s::int[])'): string | null {
    if (!alcance || alcance.consejoIds === null) return null;
    const indice = params.length + 1;
    params.push(alcance.consejoIds);
    return plantilla.replace('%s', `$${indice}`);
  }
}

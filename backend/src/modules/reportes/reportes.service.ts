import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';

@Injectable()
export class ReportesService {
  constructor(private readonly db: DatabaseService) {}

  async nombreSistema(): Promise<string> {
    try {
      const res = await this.db.query("SELECT valor FROM configuracion WHERE clave = 'NOMBRE_SISTEMA'");
      return res.rows[0]?.valor || 'El Valle — Gestión Comunal';
    } catch {
      return 'El Valle — Gestión Comunal';
    }
  }

  private async alcanceDe(usuarioId: number, rol: string): Promise<number[] | null> {
    if (String(rol || '').toLowerCase() === 'administrador') return null;
    const acceso = await this.db.query(
      `SELECT uc.consejo_id
         FROM usuarios_consejos uc
         INNER JOIN consejos_comunales c ON c.id = uc.consejo_id AND c.activo = TRUE
        WHERE uc.usuario_id = $1 AND uc.activo = TRUE
        ORDER BY uc.consejo_id`,
      [usuarioId],
    );
    const ids = acceso.rows.map((row) => row.consejo_id);
    return ids.length > 0 ? ids : [-1];
  }

  private async contar(sql: string, params: any[]): Promise<number> {
    const res = await this.db.query(sql, params);
    return res.rows[0].total;
  }

  async getDashboardStats(usuarioId: number, rol: string) {
    const alcance = await this.alcanceDe(usuarioId, rol);

    const scope = (columna: string) =>
      alcance === null
        ? { where: '', params: [] as any[] }
        : { where: `WHERE ${columna} = ANY($1::int[])`, params: [alcance] as any[] };

    const sConsejos = scope('c.id');
    const sFamilias = scope('f.consejo_id');
    const whereConsejosActivos = sConsejos.where ? `${sConsejos.where} AND c.activo = TRUE` : 'WHERE c.activo = TRUE';
    const whereFamiliasActivas = sFamilias.where ? `${sFamilias.where} AND f.activo = TRUE` : 'WHERE f.activo = TRUE';

    const [consejosCount, familiasCount, miembrosCount, formulariosCount] = await Promise.all([
      this.contar(`SELECT COUNT(*)::int AS total FROM consejos_comunales c ${whereConsejosActivos}`, sConsejos.params),
      this.contar(
        `SELECT COUNT(*)::int AS total FROM familias f
           INNER JOIN consejos_comunales c ON c.id = f.consejo_id AND c.activo = TRUE ${whereFamiliasActivas}`,
        sFamilias.params,
      ),
      this.contar(
        `SELECT COUNT(*)::int AS total FROM miembros m
           INNER JOIN familias f ON f.id = m.familia_id
           INNER JOIN consejos_comunales c ON c.id = f.consejo_id AND c.activo = TRUE ${whereFamiliasActivas}`,
        sFamilias.params,
      ),
      this.contar('SELECT COUNT(*)::int AS total FROM formularios WHERE activo = TRUE', []),
    ]);

    const contarMiembros = (condicion: string, extra: any[] = []) => {
      const where = `${whereFamiliasActivas} AND ${condicion}`;
      return this.contar(
        `SELECT COUNT(*)::int AS total FROM miembros m
           INNER JOIN familias f ON f.id = m.familia_id
           INNER JOIN consejos_comunales c ON c.id = f.consejo_id AND c.activo = TRUE ${where}`,
        [...sFamilias.params, ...extra],
      );
    };

    const nextParam = `$${sFamilias.params.length + 1}`;
    const [hombresCount, mujeresCount, adultosMayoresCount, ninosCount, sinFechaNacimientoCount] =
      await Promise.all([
        contarMiembros(`m.sexo = ${nextParam}`, ['M']),
        contarMiembros(`m.sexo = ${nextParam}`, ['F']),
        contarMiembros(
          'm.fecha_nacimiento IS NOT NULL AND EXTRACT(YEAR FROM AGE(m.fecha_nacimiento)) >= 60',
        ),
        contarMiembros(
          'm.fecha_nacimiento IS NOT NULL AND EXTRACT(YEAR FROM AGE(m.fecha_nacimiento)) < 18',
        ),
        contarMiembros('m.fecha_nacimiento IS NULL'),
      ]);

    const familiasPorConsejo = await this.db.query(
      `SELECT c.id, c.nombre, COUNT(f.id)::int AS total
         FROM consejos_comunales c
         LEFT JOIN familias f ON f.consejo_id = c.id AND f.activo = TRUE
         ${whereConsejosActivos}
        GROUP BY c.id, c.nombre
        ORDER BY c.id ASC`,
      sConsejos.params,
    );

    return {
      consejosCount,
      familiasCount,
      miembrosCount,
      formulariosCount,
      hombresCount,
      mujeresCount,
      adultosMayoresCount,
      ninosCount,
      sinFechaNacimientoCount,
      familiasPorConsejo: familiasPorConsejo.rows,
    };
  }
}

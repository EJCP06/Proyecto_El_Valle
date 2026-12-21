import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';
import { PermissionService } from '../../common/auth/permission.service';
import { RedisService } from '../../common/cache/redis.service';
import { SESSION_KEY } from '../../common/auth/auth.constants';
import { AuditService } from '../../common/audit/audit.service';

const ROLES_META: Record<
  string,
  { rol: string; nombre: string; descripcion: string; protegido: boolean }
> = {
  administrador: {
    rol: 'administrador',
    nombre: 'Administrador',
    descripcion: 'Control total del sistema, seguridad, auditoría y respaldos.',
    protegido: true,
  },
  coordinador: {
    rol: 'coordinador',
    nombre: 'Coordinador',
    descripcion: 'Gestión operativa y de usuarios dentro de su consejo comunal asignado.',
    protegido: false,
  },
  vocero: {
    rol: 'vocero',
    nombre: 'Vocero',
    descripcion: 'Trabajo de campo, carga de familias, respuesta de formularios y reportes.',
    protegido: false,
  },
};

const ROLES_ORDEN = ['administrador', 'coordinador', 'vocero'] as const;

@Injectable()
export class PermisologiaService {
  constructor(
    private readonly db: DatabaseService,
    private readonly permisos: PermissionService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  async getCatalogo() {
    const res = await this.db.query(
      `SELECT id, modulo, accion, descripcion
         FROM permisos
        WHERE activo = TRUE
        ORDER BY modulo, id`,
    );
    return { success: true, data: res.rows };
  }

  async getRoles() {
    const [permisosRes, rolesPermisosRes, usuariosCountRes] = await Promise.all([
      this.db.query(
        `SELECT id, modulo, accion, descripcion
           FROM permisos
          WHERE activo = TRUE
          ORDER BY modulo, id`,
      ),
      this.db.query(
        `SELECT rp.rol, rp.permiso_id
           FROM roles_permisos rp
           INNER JOIN permisos p ON p.id = rp.permiso_id AND p.activo = TRUE
          WHERE rp.activo = TRUE`,
      ),
      this.db.query(
        `SELECT rol, COUNT(*)::int AS total
           FROM usuarios
          WHERE activo = TRUE
          GROUP BY rol`,
      ),
    ]);

    const allPermisoIds = permisosRes.rows.map((p: any) => Number(p.id));
    const countMap = new Map<string, number>();
    for (const row of usuariosCountRes.rows) {
      countMap.set(String(row.rol).toLowerCase(), Number(row.total));
    }

    const rolePermMap = new Map<string, number[]>();
    for (const rol of ROLES_ORDEN) {
      rolePermMap.set(rol, []);
    }
    for (const row of rolesPermisosRes.rows) {
      const r = String(row.rol).toLowerCase();
      if (rolePermMap.has(r)) {
        rolePermMap.get(r)!.push(Number(row.permiso_id));
      }
    }

    const roles = ROLES_ORDEN.map((rol) => {
      const meta = ROLES_META[rol];
      const permisoIds = rol === 'administrador' ? allPermisoIds : rolePermMap.get(rol) ?? [];
      return {
        ...meta,
        usuariosCount: countMap.get(rol) ?? 0,
        permisoIds,
        permisosCount: permisoIds.length,
        totalPermisos: allPermisoIds.length,
      };
    });

    return {
      success: true,
      data: {
        roles,
        catalogo: permisosRes.rows,
      },
    };
  }

  async updateRolPermisos(rawRol: string, rawPermisoIds: any[], req: any) {
    const rol = String(rawRol || '').trim().toLowerCase();
    if (!ROLES_META[rol]) {
      throw new HttpException(
        { success: false, message: `Rol inválido: ${rawRol}` },
        HttpStatus.BAD_REQUEST,
      );
    }
    if (ROLES_META[rol].protegido) {
      throw new HttpException(
        {
          success: false,
          message: 'Los permisos del rol Administrador están protegidos y no pueden ser modificados.',
        },
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!Array.isArray(rawPermisoIds)) {
      throw new HttpException(
        { success: false, message: 'permisoIds debe ser un arreglo de números' },
        HttpStatus.BAD_REQUEST,
      );
    }

    const idsSolicitados = [
      ...new Set(rawPermisoIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)),
    ];

    // Cargar catálogo activo para validar IDs y asegurar dependencia `ver` por módulo
    const catalogoRes = await this.db.query(
      `SELECT id, modulo, accion FROM permisos WHERE activo = TRUE`,
    );
    const byId = new Map<number, { id: number; modulo: string; accion: string }>();
    const verByModulo = new Map<string, number>();
    for (const p of catalogoRes.rows) {
      const id = Number(p.id);
      byId.set(id, { id, modulo: p.modulo, accion: p.accion });
      if (p.accion === 'ver') {
        verByModulo.set(p.modulo, id);
      }
    }

    const invalidos = idsSolicitados.filter((id) => !byId.has(id));
    if (invalidos.length > 0) {
      throw new HttpException(
        { success: false, message: `Permisos inválidos: ${invalidos.join(', ')}` },
        HttpStatus.BAD_REQUEST,
      );
    }

    const idsFinalesSet = new Set<number>(idsSolicitados);
    const miembrosByAccion = new Map<string, number>();
    for (const p of catalogoRes.rows) {
      if (p.modulo === 'miembros') {
        miembrosByAccion.set(p.accion, Number(p.id));
      }
    }
    for (const id of idsSolicitados) {
      const perm = byId.get(id)!;
      if (perm.accion !== 'ver') {
        const verId = verByModulo.get(perm.modulo);
        if (verId) idsFinalesSet.add(verId);
      }
      // Sincronizar permisos base de miembros con los de familias
      if (perm.modulo === 'familias' && miembrosByAccion.has(perm.accion)) {
        idsFinalesSet.add(miembrosByAccion.get(perm.accion)!);
      }
    }
    const idsFinales = [...idsFinalesSet].sort((a, b) => a - b);

    const client = await this.db.connect();
    let usuariosAfectados: number[] = [];
    try {
      await client.query('BEGIN');

      await client.query(
        `UPDATE roles_permisos SET activo = FALSE, updated_at = CURRENT_TIMESTAMP WHERE rol = $1`,
        [rol],
      );

      for (const permisoId of idsFinales) {
        await client.query(
          `INSERT INTO roles_permisos (rol, permiso_id, activo, updated_at)
           VALUES ($1, $2, TRUE, CURRENT_TIMESTAMP)
           ON CONFLICT (rol, permiso_id)
           DO UPDATE SET activo = TRUE, updated_at = CURRENT_TIMESTAMP`,
          [rol, permisoId],
        );
      }

      // Sincronizar usuarios_permisos de todos los usuarios con este rol
      const usersRes = await client.query(
        `SELECT id FROM usuarios WHERE rol = $1`,
        [rol],
      );
      usuariosAfectados = usersRes.rows.map((u: any) => Number(u.id));

      if (usuariosAfectados.length > 0) {
        await client.query(
          `UPDATE usuarios_permisos SET activo = FALSE WHERE usuario_id = ANY($1::int[])`,
          [usuariosAfectados],
        );

        if (idsFinales.length > 0) {
          await client.query(
            `INSERT INTO usuarios_permisos (usuario_id, permiso_id, activo)
             SELECT u_id, p_id, TRUE
               FROM unnest($1::int[]) AS u_id
               CROSS JOIN unnest($2::int[]) AS p_id
             ON CONFLICT (usuario_id, permiso_id)
             DO UPDATE SET activo = TRUE`,
            [usuariosAfectados, idsFinales],
          );
        }
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    // Invalidar caché de permisos en Redis y revocar sesiones activas de los usuarios afectados
    await Promise.all(usuariosAfectados.map((uid) => this.permisos.invalidar(uid)));

    if (usuariosAfectados.length > 0) {
      const revRes = await this.db.query(
        `UPDATE sesiones_usuario
            SET revocada = TRUE,
                motivo_revocacion = 'PERMISSIONS_UPDATED'
          WHERE usuario_id = ANY($1::int[])
            AND revocada = FALSE
          RETURNING jti`,
        [usuariosAfectados],
        { invalidarCache: false },
      );
      for (const row of revRes.rows) {
        if (row.jti) await this.redis.del(SESSION_KEY(row.jti));
      }
    }

    await this.audit.registrar({
      accion: 'MODIFICAR',
      entidad: 'PERMISOLOGIA',
      detalle: {
        rol,
        permisosAsignados: idsFinales.length,
        usuariosActualizados: usuariosAfectados.length,
      },
      req,
    });

    return {
      success: true,
      message: `Permisos del rol ${ROLES_META[rol].nombre} actualizados correctamente.`,
      data: {
        rol,
        permisoIds: idsFinales,
        permisosCount: idsFinales.length,
        usuariosActualizados: usuariosAfectados.length,
      },
    };
  }
}

import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';
import { AuditService } from '../../common/audit/audit.service';
import { BackupService } from '../backup/backup.service';

const CLAVES_SEGURIDAD_UPSERT: Record<string, string> = {
  NOTIFICAR_BLOQUEO_RECURRENTE: 'Notificar al administrador en caso de bloqueo recurrente de IP',
  IP_PERMITIDAS: 'Lista blanca de direcciones IP permitidas (separadas por coma)',
};

@Injectable()
export class ConfiguracionService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly backup: BackupService,
  ) {}

  async getAll() {
    const res = await this.db.query('SELECT clave, valor, descripcion FROM configuracion ORDER BY clave ASC');
    return { success: true, data: res.rows };
  }

  async update(clave: string, valor: any, req: any) {
    if (valor === undefined) {
      throw new HttpException({ success: false, message: 'El valor es requerido' }, HttpStatus.BAD_REQUEST);
    }
    let res = await this.db.query(
      `UPDATE configuracion SET valor = $1 WHERE clave = $2
       RETURNING clave, valor, descripcion`,
      [valor, clave],
    );
    if (res.rows.length === 0 && CLAVES_SEGURIDAD_UPSERT[clave]) {
      res = await this.db.query(
        `INSERT INTO configuracion (clave, valor, descripcion)
         VALUES ($1, $2, $3)
         ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor
         RETURNING clave, valor, descripcion`,
        [clave, valor, CLAVES_SEGURIDAD_UPSERT[clave]],
      );
    }
    if (res.rows.length === 0) {
      throw new HttpException(
        { success: false, message: 'Clave de configuración no encontrada' },
        HttpStatus.NOT_FOUND,
      );
    }

    await this.audit.registrar({
      accion: 'MODIFICAR',
      entidad: 'CONFIGURACIÓN',
      detalle: { clave, valor },
      req,
    });

    return { success: true, data: res.rows[0] };
  }

  async getIpIntentos() {
    const res = await this.db.query(
      `SELECT ip, intentos_fallidos, bloqueada_hasta, creado_en, actualizado_en
         FROM ip_intentos
        ORDER BY actualizado_en DESC`,
    );
    return { success: true, data: res.rows };
  }

  async desbloquearIp(ip: string, req: any) {
    await this.db.query('DELETE FROM ip_intentos WHERE ip = $1', [ip]);
    await this.audit.registrar({
      accion: 'DESBLOQUEAR IP',
      entidad: 'CONFIGURACIÓN',
      detalle: { ip },
      req,
    });
    return { success: true, message: 'IP desbloqueada' };
  }

  private etiquetaRol(rol?: string | null): string {
    const r = String(rol || '').toLowerCase();
    if (r === 'administrador' || r === 'admin') return 'Administrador';
    if (r === 'coordinador') return 'Coordinador';
    if (r === 'vocero') return 'Vocero';
    return 'Usuario';
  }

  async getNotificaciones(user: any) {
    const notificaciones: any[] = [];
    const ahora = Date.now();
    const rol = String(user?.rol || '').toLowerCase();
    const esAdminUser = rol === 'administrador' || rol === 'admin';
    const esVoceroUser = rol === 'vocero';
    const userId = Number(user?.id) || 0;

    if (esAdminUser) {
      // 1. Recordatorio mensual de respaldo de base de datos (cada 30 días o si no existe ninguno)
      try {
        const statsBackup = this.backup.estadisticas();
        const ultimo = statsBackup.ultimo_backup;
        const mesActual = new Date().toISOString().slice(0, 7); // YYYY-MM

        if (!ultimo) {
          notificaciones.push({
            id: `backup-mensual-inicial-${mesActual}`,
            titulo: 'Respaldo mensual pendiente',
            mensaje: 'Aún no existe ningún respaldo de la base de datos. Haz clic aquí para crear el respaldo del mes.',
            fecha: new Date().toISOString(),
            tipo: 'backup',
            ruta: '/app/backup',
            activa: true,
          });
        } else {
          const diasTranscurridos = Math.floor(
            (ahora - new Date(ultimo.creado_en).getTime()) / (1000 * 60 * 60 * 24),
          );
          if (diasTranscurridos >= 30) {
            notificaciones.push({
              id: `backup-mensual-${mesActual}`,
              titulo: 'Recordatorio de respaldo mensual',
              mensaje: `Han pasado ${diasTranscurridos} días desde el último respaldo (${ultimo.archivo}). Te recomendamos generar el respaldo de este mes.`,
              fecha: new Date().toISOString(),
              tipo: 'backup',
              ruta: '/app/backup',
              activa: true,
            });
          }
        }
      } catch {
        /* si falla lectura de carpeta backups no bloquea las demás notificaciones */
      }

      // 2. Alertas de bloqueo recurrente de IPs y modo mantenimiento activo
      const cfgRes = await this.db.query(
        `SELECT clave, valor FROM configuracion WHERE clave IN ('NOTIFICAR_BLOQUEO_RECURRENTE', 'MAX_INTENTOS_LOGIN', 'MODO_MANTENIMIENTO')`,
      );
      const modoMantenimiento = (cfgRes.rows.find((r) => r.clave === 'MODO_MANTENIMIENTO')?.valor ?? 'false') === 'true';
      if (modoMantenimiento) {
        notificaciones.push({
          id: `modo-mantenimiento-activo-${new Date().toISOString().slice(0, 10)}`,
          titulo: 'Modo mantenimiento activo',
          mensaje: 'El sistema se encuentra en modo mantenimiento (solo administradores pueden ingresar). Recuerda desactivarlo al terminar.',
          fecha: new Date().toISOString(),
          tipo: 'mantenimiento',
          ruta: '/app/seguridad-red',
          activa: true,
        });
      }

      const notificar = (cfgRes.rows.find((r) => r.clave === 'NOTIFICAR_BLOQUEO_RECURRENTE')?.valor ?? 'true') === 'true';
      if (notificar) {
        const maxIntentos = Math.max(
          1,
          parseInt(cfgRes.rows.find((r) => r.clave === 'MAX_INTENTOS_LOGIN')?.valor ?? '3', 10) || 3,
        );

        const res = await this.db.query(
          `SELECT ip, intentos_fallidos, bloqueada_hasta, actualizado_en
             FROM ip_intentos
            WHERE bloqueada_hasta IS NOT NULL OR intentos_fallidos >= $1
            ORDER BY actualizado_en DESC
            LIMIT 20`,
          [maxIntentos],
          { cache: false },
        );

        for (const r of res.rows) {
          const activa = !!r.bloqueada_hasta && new Date(r.bloqueada_hasta).getTime() > ahora;
          notificaciones.push({
            id: `ip-lock-${r.ip}-${new Date(r.actualizado_en).getTime()}`,
            titulo: activa ? 'Bloqueo activo de IP' : 'Bloqueo recurrente de IP',
            mensaje: `La IP ${r.ip} registró ${r.intentos_fallidos} intentos fallidos de inicio de sesión y fue bloqueada temporalmente.`,
            fecha: r.actualizado_en,
            tipo: 'seguridad',
            ruta: '/app/seguridad-red',
            activa,
          });
        }
      }

      // 2b. Seguridad y cuentas desde auditoría (últimos 14 días, acciones de otros usuarios o fallos OTP)
      try {
        // Usuarios creados, desactivados o reactivados
        const usrAuditRes = await this.db.query(
          `SELECT a.id, a.accion, a.entidad_id, a.created_at,
                  actor.nombre AS actor_nombre, actor.rol AS actor_rol,
                  objetivo.nombre AS objetivo_nombre
             FROM auditoria a
             LEFT JOIN usuarios actor ON actor.id = a.usuario_id
             LEFT JOIN usuarios objetivo ON objetivo.id = a.entidad_id
            WHERE a.entidad = 'USUARIO'
              AND a.accion IN ('REGISTRAR', 'DESACTIVAR', 'REACTIVAR')
              AND a.created_at >= NOW() - INTERVAL '14 days'
              AND (a.usuario_id IS NULL OR a.usuario_id <> $1)
            ORDER BY a.created_at DESC
            LIMIT 10`,
          [userId],
          { cache: false },
        );
        for (const r of usrAuditRes.rows) {
          const actor = r.actor_nombre
            ? `${r.actor_nombre} (${this.etiquetaRol(r.actor_rol)})`
            : 'Un administrador';
          const objetivo = r.objetivo_nombre || `Usuario #${r.entidad_id ?? ''}`;
          const verbo =
            r.accion === 'REGISTRAR' ? 'registró' : r.accion === 'DESACTIVAR' ? 'desactivó' : 'reactivó';
          const titulo =
            r.accion === 'REGISTRAR'
              ? 'Nuevo usuario registrado'
              : r.accion === 'DESACTIVAR'
                ? 'Usuario desactivado'
                : 'Usuario reactivado';
          notificaciones.push({
            id: `audit-usr-${r.id}`,
            titulo,
            mensaje: `${actor} ${verbo} la cuenta de ${objetivo}.`,
            fecha: r.created_at,
            tipo: 'usuarios',
            ruta: '/app/usuarios',
            activa: true,
          });
        }

        // Cambios en permisología o permisos de usuario
        const permAuditRes = await this.db.query(
          `SELECT a.id, a.entidad, a.accion, a.entidad_id, a.created_at,
                  actor.nombre AS actor_nombre, actor.rol AS actor_rol,
                  objetivo.nombre AS objetivo_nombre
             FROM auditoria a
             LEFT JOIN usuarios actor ON actor.id = a.usuario_id
             LEFT JOIN usuarios objetivo ON objetivo.id = a.entidad_id AND a.entidad = 'USUARIO'
            WHERE (
                (a.entidad = 'PERMISOLOGIA' AND a.accion = 'MODIFICAR')
                OR (a.entidad = 'USUARIO' AND a.accion = 'ASIGNAR PERMISOS')
              )
              AND a.created_at >= NOW() - INTERVAL '14 days'
              AND (a.usuario_id IS NULL OR a.usuario_id <> $1)
            ORDER BY a.created_at DESC
            LIMIT 10`,
          [userId],
          { cache: false },
        );
        for (const r of permAuditRes.rows) {
          const actor = r.actor_nombre
            ? `${r.actor_nombre} (${this.etiquetaRol(r.actor_rol)})`
            : 'Un administrador';
          const mensaje =
            r.entidad === 'PERMISOLOGIA'
              ? `${actor} actualizó la matriz de permisos por rol.`
              : `${actor} modificó los permisos de ${r.objetivo_nombre || 'un usuario'}.`;
          notificaciones.push({
            id: `audit-perm-${r.id}`,
            titulo: 'Cambio en permisos del sistema',
            mensaje,
            fecha: r.created_at,
            tipo: 'permisologia',
            ruta: '/app/permisologia',
            activa: true,
          });
        }

        // Intentos fallidos de recuperación / OTP incorrecto
        const otpAuditRes = await this.db.query(
          `SELECT a.id, a.ip, a.created_at, u.nombre AS usuario_nombre
             FROM auditoria a
             LEFT JOIN usuarios u ON u.id = a.entidad_id
            WHERE a.entidad = 'USUARIO'
              AND a.accion = 'CÓDIGO INCORRECTO'
              AND a.created_at >= NOW() - INTERVAL '14 days'
            ORDER BY a.created_at DESC
            LIMIT 10`,
          [],
          { cache: false },
        );
        for (const r of otpAuditRes.rows) {
          const cuenta = r.usuario_nombre || 'una cuenta';
          const ipTxt = r.ip ? ` desde la IP ${r.ip}` : '';
          notificaciones.push({
            id: `audit-otp-${r.id}`,
            titulo: 'Código de recuperación incorrecto',
            mensaje: `Se registró un intento fallido de verificación OTP para ${cuenta}${ipTxt}.`,
            fecha: r.created_at,
            tipo: 'seguridad',
            ruta: '/app/auditoria',
            activa: true,
          });
        }

        // Respaldo restaurado o eliminado por otro administrador
        const bkpAuditRes = await this.db.query(
          `SELECT a.id, a.accion, a.detalle, a.created_at,
                  actor.nombre AS actor_nombre
             FROM auditoria a
             LEFT JOIN usuarios actor ON actor.id = a.usuario_id
            WHERE a.entidad = 'BACKUP'
              AND a.accion IN ('RESTAURAR BACKUP', 'ELIMINAR BACKUP')
              AND a.created_at >= NOW() - INTERVAL '14 days'
              AND (a.usuario_id IS NULL OR a.usuario_id <> $1)
            ORDER BY a.created_at DESC
            LIMIT 10`,
          [userId],
          { cache: false },
        );
        for (const r of bkpAuditRes.rows) {
          const actor = r.actor_nombre || 'Un administrador';
          const esRestore = r.accion === 'RESTAURAR BACKUP';
          notificaciones.push({
            id: `audit-bkp-${r.id}`,
            titulo: esRestore ? 'Base de datos restaurada' : 'Respaldo eliminado',
            mensaje: esRestore
              ? `${actor} ejecutó una restauración de la base de datos.`
              : `${actor} eliminó un archivo de respaldo del servidor.`,
            fecha: r.created_at,
            tipo: 'backup',
            ruta: '/app/backup',
            activa: true,
          });
        }
      } catch {
        /* errores en consultas de auditoría no bloquean otras notificaciones */
      }
    }

    // 3. Notificaciones de formularios asignados (otros roles -> consejos del usuario)
    try {
      const asigParams: any[] = [userId];
      let asigSql = `
        SELECT a.id, a.familia_id, a.miembro_id, a.estado, a.created_at,
               form.titulo AS formulario_titulo, form.alcance AS formulario_alcance,
               f.nombre AS familia_nombre, c.nombre AS consejo_nombre,
               m.nombre AS miembro_nombre, m.apellido AS miembro_apellido,
               u.nombre AS asignador_nombre, u.rol AS asignador_rol
          FROM asignaciones a
          INNER JOIN formularios form ON form.id = a.formulario_id AND form.activo = TRUE
          INNER JOIN familias f ON f.id = a.familia_id AND f.activo = TRUE
          INNER JOIN consejos_comunales c ON c.id = f.consejo_id
          LEFT JOIN miembros m ON m.id = a.miembro_id
          LEFT JOIN usuarios u ON u.id = a.asignado_por
         WHERE a.created_at >= NOW() - INTERVAL '30 days'
           AND (a.asignado_por IS NULL OR a.asignado_por <> $1)`;
      if (esVoceroUser) {
        asigSql += ` AND a.estado <> 'completado'`;
      }
      if (!esAdminUser) {
        asigSql += `
           AND f.consejo_id IN (
             SELECT uc.consejo_id FROM usuarios_consejos uc
              WHERE uc.usuario_id = $1 AND uc.activo = TRUE
           )`;
      }
      asigSql += ` ORDER BY a.created_at DESC LIMIT 20`;

      const asigRes = await this.db.query(asigSql, asigParams, { cache: false });
      for (const r of asigRes.rows) {
        const quien = r.asignador_nombre
          ? `${r.asignador_nombre} (${this.etiquetaRol(r.asignador_rol)})`
          : 'Un administrador';
        const destino = r.miembro_id
          ? `${r.miembro_nombre} ${r.miembro_apellido} — ${r.familia_nombre} (${r.consejo_nombre})`
          : `${r.familia_nombre} (${r.consejo_nombre})`;
        const ruta = esVoceroUser
          ? `/app/familias?responderAsignacion=${r.id}&formulariosFamilia=${r.familia_id}`
          : `/app/familias?formulariosFamilia=${r.familia_id}`;

        notificaciones.push({
          id: `form-asig-${r.id}-${new Date(r.created_at).getTime()}`,
          titulo: 'Nuevo formulario asignado',
          mensaje: `${quien} asignó "${r.formulario_titulo}" a ${destino}.`,
          fecha: r.created_at,
          tipo: 'formulario_asignado',
          ruta,
          activa: r.estado !== 'completado',
        });
      }

      // 4. Notificaciones de formularios completados (para admin y coordinador)
      if (!esVoceroUser) {
        let compSql = `
          SELECT a.id, a.familia_id, a.miembro_id, a.completado_en,
                 form.titulo AS formulario_titulo,
                 f.nombre AS familia_nombre, c.nombre AS consejo_nombre,
                 m.nombre AS miembro_nombre, m.apellido AS miembro_apellido,
                 u.nombre AS completador_nombre, u.rol AS completador_rol
            FROM asignaciones a
            INNER JOIN formularios form ON form.id = a.formulario_id AND form.activo = TRUE
            INNER JOIN familias f ON f.id = a.familia_id AND f.activo = TRUE
            INNER JOIN consejos_comunales c ON c.id = f.consejo_id
            LEFT JOIN miembros m ON m.id = a.miembro_id
            LEFT JOIN usuarios u ON u.id = a.completado_por
           WHERE a.estado = 'completado'
             AND a.completado_en IS NOT NULL
             AND a.completado_en >= NOW() - INTERVAL '30 days'
             AND (a.completado_por IS NULL OR a.completado_por <> $1)`;
        if (!esAdminUser) {
          compSql += `
             AND (
               a.asignado_por = $1
               OR f.consejo_id IN (
                 SELECT uc.consejo_id FROM usuarios_consejos uc
                  WHERE uc.usuario_id = $1 AND uc.activo = TRUE
               )
             )`;
        }
        compSql += ` ORDER BY a.completado_en DESC LIMIT 20`;

        const compRes = await this.db.query(compSql, [userId], { cache: false });
        for (const r of compRes.rows) {
          const quien = r.completador_nombre
            ? `${r.completador_nombre} (${this.etiquetaRol(r.completador_rol)})`
            : 'Un vocero';
          const destino = r.miembro_id
            ? `${r.miembro_nombre} ${r.miembro_apellido} — ${r.familia_nombre} (${r.consejo_nombre})`
            : `${r.familia_nombre} (${r.consejo_nombre})`;

          notificaciones.push({
            id: `form-comp-${r.id}-${new Date(r.completado_en).getTime()}`,
            titulo: 'Formulario completado',
            mensaje: `${quien} completó "${r.formulario_titulo}" para ${destino}.`,
            fecha: r.completado_en,
            tipo: 'formulario_completado',
            ruta: `/app/familias?formulariosFamilia=${r.familia_id}`,
            activa: true,
          });
        }

        // 5. Nuevo formulario publicado (para admin y coordinador)
        const nuevoFormRes = await this.db.query(
          `SELECT a.id AS audit_id, a.created_at,
                  form.id AS formulario_id, form.titulo AS formulario_titulo,
                  actor.nombre AS actor_nombre, actor.rol AS actor_rol
             FROM auditoria a
             INNER JOIN formularios form ON form.id = a.entidad_id AND form.activo = TRUE
             LEFT JOIN usuarios actor ON actor.id = a.usuario_id
            WHERE a.entidad = 'FORMULARIOS'
              AND a.accion IN ('CREAR', 'REACTIVAR')
              AND a.created_at >= NOW() - INTERVAL '14 days'
              AND (a.usuario_id IS NULL OR a.usuario_id <> $1)
            ORDER BY a.created_at DESC
            LIMIT 10`,
          [userId],
          { cache: false },
        );
        for (const r of nuevoFormRes.rows) {
          const actor = r.actor_nombre
            ? `${r.actor_nombre} (${this.etiquetaRol(r.actor_rol)})`
            : 'Un administrador';
          notificaciones.push({
            id: `form-nuevo-${r.audit_id}`,
            titulo: 'Nuevo formulario publicado',
            mensaje: `${actor} publicó el formulario "${r.formulario_titulo}". Ya está disponible para asignar.`,
            fecha: r.created_at,
            tipo: 'formulario_nuevo',
            ruta: '/app/formularios',
            activa: true,
          });
        }
      }

      // 6. Recordatorio de formularios pendientes por más de 7 días (todos los roles según sus consejos)
      let pendSql = `
        SELECT a.id, a.familia_id, a.miembro_id, a.created_at,
               form.titulo AS formulario_titulo,
               f.nombre AS familia_nombre, c.nombre AS consejo_nombre,
               m.nombre AS miembro_nombre, m.apellido AS miembro_apellido
          FROM asignaciones a
          INNER JOIN formularios form ON form.id = a.formulario_id AND form.activo = TRUE
          INNER JOIN familias f ON f.id = a.familia_id AND f.activo = TRUE
          INNER JOIN consejos_comunales c ON c.id = f.consejo_id
          LEFT JOIN miembros m ON m.id = a.miembro_id
         WHERE a.estado <> 'completado'
           AND a.created_at <= NOW() - INTERVAL '7 days'`;
      const pendParams: any[] = [];
      if (!esAdminUser) {
        pendParams.push(userId);
        pendSql += `
           AND f.consejo_id IN (
             SELECT uc.consejo_id FROM usuarios_consejos uc
              WHERE uc.usuario_id = $1 AND uc.activo = TRUE
           )`;
      }
      pendSql += ` ORDER BY a.created_at ASC LIMIT 10`;

      const pendRes = await this.db.query(pendSql, pendParams, { cache: false });
      const semanaClave = new Date().toISOString().slice(0, 10);
      for (const r of pendRes.rows) {
        const dias = Math.max(7, Math.floor((ahora - new Date(r.created_at).getTime()) / (1000 * 60 * 60 * 24)));
        const destino = r.miembro_id
          ? `${r.miembro_nombre} ${r.miembro_apellido} — ${r.familia_nombre}`
          : `${r.familia_nombre} (${r.consejo_nombre})`;
        const ruta = esVoceroUser
          ? `/app/familias?responderAsignacion=${r.id}&formulariosFamilia=${r.familia_id}`
          : `/app/familias?formulariosFamilia=${r.familia_id}`;
        notificaciones.push({
          id: `form-pend-${r.id}-${semanaClave}`,
          titulo: 'Formulario pendiente por responder',
          mensaje: `"${r.formulario_titulo}" para ${destino} lleva ${dias} días sin completarse.`,
          fecha: r.created_at,
          tipo: 'formulario_pendiente',
          ruta,
          activa: true,
        });
      }
    } catch {
      /* si falla consulta de formularios no bloquea las demás notificaciones */
    }

    // 7. Gestión comunitaria: familias registradas por voceros y familias incompletas (sin miembros o sin jefe)
    try {
      // 7a. Nuevas familias registradas por un vocero (para admin y coordinador)
      if (!esVoceroUser) {
        let famNuevaSql = `
          SELECT a.id AS audit_id, a.created_at,
                 f.id AS familia_id, f.nombre AS familia_nombre,
                 c.nombre AS consejo_nombre,
                 u.nombre AS vocero_nombre
            FROM auditoria a
            INNER JOIN usuarios u ON u.id = a.usuario_id AND LOWER(u.rol) = 'vocero'
            INNER JOIN familias f ON f.id = a.entidad_id AND f.activo = TRUE
            INNER JOIN consejos_comunales c ON c.id = f.consejo_id
           WHERE a.entidad = 'FAMILIAS'
             AND a.accion = 'CREAR'
             AND a.created_at >= NOW() - INTERVAL '14 days'`;
        const famNuevaParams: any[] = [];
        if (!esAdminUser) {
          famNuevaParams.push(userId);
          famNuevaSql += `
             AND f.consejo_id IN (
               SELECT uc.consejo_id FROM usuarios_consejos uc
                WHERE uc.usuario_id = $1 AND uc.activo = TRUE
             )`;
        }
        famNuevaSql += ` ORDER BY a.created_at DESC LIMIT 10`;

        const famNuevaRes = await this.db.query(famNuevaSql, famNuevaParams, { cache: false });
        for (const r of famNuevaRes.rows) {
          notificaciones.push({
            id: `fam-nueva-${r.audit_id}`,
            titulo: 'Nueva familia registrada',
            mensaje: `${r.vocero_nombre || 'Un vocero'} (Vocero) registró a ${r.familia_nombre} en ${r.consejo_nombre}.`,
            fecha: r.created_at,
            tipo: 'familia',
            ruta: `/app/familias/${r.familia_id}`,
            activa: true,
          });
        }
      }

      // 7b. Familias sin miembros o sin jefe de familia asignado (todos los roles según sus consejos)
      let famIncSql = `
        SELECT f.id, f.nombre AS familia_nombre, f.created_at,
               c.nombre AS consejo_nombre,
               COUNT(m.id)::int AS total_miembros,
               COUNT(m.id) FILTER (WHERE m.jefe_familia = TRUE)::int AS total_jefes
          FROM familias f
          INNER JOIN consejos_comunales c ON c.id = f.consejo_id AND c.activo = TRUE
          LEFT JOIN miembros m ON m.familia_id = f.id
         WHERE f.activo = TRUE`;
      const famIncParams: any[] = [];
      if (!esAdminUser) {
        famIncParams.push(userId);
        famIncSql += `
           AND f.consejo_id IN (
             SELECT uc.consejo_id FROM usuarios_consejos uc
              WHERE uc.usuario_id = $1 AND uc.activo = TRUE
           )`;
      }
      famIncSql += `
         GROUP BY f.id, c.nombre
        HAVING COUNT(m.id) = 0 OR COUNT(m.id) FILTER (WHERE m.jefe_familia = TRUE) = 0
         ORDER BY f.created_at DESC
         LIMIT 8`;

      const famIncRes = await this.db.query(famIncSql, famIncParams, { cache: false });
      for (const r of famIncRes.rows) {
        const sinMiembros = r.total_miembros === 0;
        notificaciones.push({
          id: `fam-inc-${r.id}-${sinMiembros ? 'sin-miembros' : 'sin-jefe'}`,
          titulo: sinMiembros ? 'Familia sin miembros registrados' : 'Familia sin jefe de familia',
          mensaje: sinMiembros
            ? `${r.familia_nombre} (${r.consejo_nombre}) aún no tiene miembros registrados.`
            : `${r.familia_nombre} (${r.consejo_nombre}) tiene ${r.total_miembros} miembro(s) pero ninguno está marcado como jefe de familia.`,
          fecha: r.created_at,
          tipo: 'familia_alerta',
          ruta: `/app/familias/${r.id}`,
          activa: true,
        });
      }
    } catch {
      /* si falla consulta de familias no bloquea las demás notificaciones */
    }

    // 8. Reportes generados / exportados por otro rol (campana + correo + Telegram)
    try {
      const repAuditRes = await this.db.query(
        `SELECT a.id, a.detalle, a.created_at,
                actor.nombre AS actor_nombre, actor.rol AS actor_rol
           FROM auditoria a
           LEFT JOIN usuarios actor ON actor.id = a.usuario_id
          WHERE a.accion = 'EXPORTAR REPORTE'
            AND a.created_at >= NOW() - INTERVAL '14 days'
            AND (a.usuario_id IS NULL OR a.usuario_id <> $1)
            AND LOWER(COALESCE(actor.rol, '')) <> LOWER($2)
          ORDER BY a.created_at DESC
          LIMIT 10`,
        [userId, rol],
        { cache: false },
      );

      for (const r of repAuditRes.rows) {
        let det: any = {};
        if (r.detalle && typeof r.detalle === 'object') {
          det = r.detalle;
        } else if (typeof r.detalle === 'string') {
          try {
            det = JSON.parse(r.detalle);
          } catch {
            det = {};
          }
        }
        const actor = r.actor_nombre || 'Un usuario';
        const rolActor = r.actor_rol ? ` (${r.actor_rol})` : '';
        const tituloRep = det.titulo || det.consulta || 'Reporte de comunidad';
        const formato = String(det.formato || '').toUpperCase();
        const inst = det.institucion ? ` para ${det.institucion}` : '';
        const filasTxt = typeof det.filas === 'number' ? ` (${det.filas} registro(s))` : '';

        notificaciones.push({
          id: `audit-reporte-${r.id}`,
          titulo: `Nuevo reporte generado${formato ? ' (' + formato + ')' : ''}`,
          mensaje: `${actor}${rolActor} generó el reporte "${tituloRep}"${inst}${filasTxt}.`,
          fecha: r.created_at,
          tipo: 'reporte',
          ruta: '/app/reportes',
          activa: true,
        });
      }
    } catch {
      /* si falla consulta de reportes no bloquea las demás notificaciones */
    }

    notificaciones.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());

    return { success: true, data: notificaciones };
  }
}

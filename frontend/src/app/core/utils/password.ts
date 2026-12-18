/**
 * Valida requisitos mínimos de contraseña (alineado con backend/src/common/validators/password.ts).
 * Devuelve un arreglo de requisitos faltantes (vacío si es válida).
 */
export function validarPassword(pw: string): string[] {
  const errors: string[] = [];
  if (pw.length < 8) errors.push('mínimo 8 caracteres');
  if (!/[A-Z]/.test(pw)) errors.push('una mayúscula');
  if (!/[a-z]/.test(pw)) errors.push('una minúscula');
  if (!/\d/.test(pw)) errors.push('un número');
  if (!/[!@#$%^&*(),.?":{}|<>_\-+=\[\]\\\/~`]/.test(pw)) errors.push('un carácter especial');
  return errors;
}
